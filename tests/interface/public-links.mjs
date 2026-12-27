import { pageMetadata, sitemapPaths } from '../../src/shared/site/metadata.ts'

// Resolve links against the production router as Vite serves index.html even
// for unknown addresses. Never follow external or state-changing URLs.
export async function inspectPublicLinks(page, origin, settle) {
  const paths = sitemapPaths()
  const failures = []
  const links = new Map()
  const anchors = new Map()
  const response = reply => {
    const url = new URL(reply.url())
    // A public visit has no refresh cookie and starts as a guest.
    if (url.pathname === '/api/auth/refresh' && reply.status() === 401) return
    if (url.origin === origin && reply.status() >= 400) {
      failures.push({ path: new URL(page.url()).pathname, resource: url.pathname, status: reply.status() })
    }
  }
  page.on('response', response)
  try {
    for (const path of paths) {
      await page.goto(origin + path, { waitUntil: 'domcontentloaded' })
      await settle(page)
      const state = await page.evaluate(() => ({
        title: document.querySelector('main h1, h1')?.textContent?.trim(),
        ids: Array.from(document.querySelectorAll('[id]'), node => node.id),
        hrefs: Array.from(document.links, link => link.href),
        overflow: document.documentElement.scrollWidth > innerWidth + 2,
      }))
      anchors.set(path, new Set(state.ids))
      if (state.overflow || !state.title || pageMetadata(path).status !== 200) {
        failures.push({ path, title: state.title, overflow: state.overflow })
      }
      for (const href of state.hrefs) {
        const url = new URL(href)
        if (url.origin !== origin || url.pathname.startsWith('/api/')) continue
        links.set(url.pathname + url.hash, path)
      }
    }
  } finally {
    page.off('response', response)
  }
  for (const [target, source] of links) {
    const { pathname, hash } = new URL(target, origin)
    if (pathname.startsWith('/pdfjs/') || pathname.startsWith('/src/assets/') || pathname.startsWith('/assets/')) {
      const file = await page.request.get(origin + pathname)
      if (!file.ok() || file.headers()['content-type']?.includes('text/html') || !(await file.body()).length) {
        failures.push({ source, target, status: file.status(), invalidAsset: true })
      }
      await file.dispose()
    } else if (pageMetadata(pathname).status === 404) failures.push({ source, target, status: 404 })
    else if (hash && anchors.has(pathname) && !anchors.get(pathname).has(decodeURIComponent(hash.slice(1)))) {
      failures.push({ source, target, missingAnchor: true })
    }
  }
  return { paths: paths.length, links: links.size, failures }
}
