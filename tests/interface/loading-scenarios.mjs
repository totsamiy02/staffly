import assert from 'node:assert/strict'

async function holdRequest(page, pattern) {
  let release
  const pause = new Promise(resolve => { release = resolve })
  const pending = []
  const hold = route => {
    const resume = pause.then(() => route.continue())
    pending.push(resume)
    return resume
  }
  await page.route(pattern, hold)
  return async () => {
    release()
    await Promise.all(pending)
    await page.unroute(pattern, hold)
  }
}

export async function checkLoading({ screenshotPrefix, page, workspace, organizationId, origin, theme, check }) {
  // Hold the entry module to observe startup before React can mount.
  const startApp = await holdRequest(page, '**/src/main.tsx')
  try {
    await page.goto(origin + '/auth', { waitUntil: 'commit' })
    const boot = page.locator('.staffly-boot')
    await boot.waitFor()
    await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--staffly-canvas').trim() !== '')
    const firstPaint = await boot.evaluate(node => ({
      canvas: getComputedStyle(document.documentElement).backgroundColor,
      shape: getComputedStyle(node.firstElementChild).backgroundImage,
    }))
    check('themed-startup-skeleton', firstPaint.canvas === (theme === 'dark' ? 'rgb(21, 21, 24)' : 'rgb(245, 244, 247)') && firstPaint.shape.includes('linear-gradient'))
  } finally {
    await startApp()
  }
  await page.getByRole('button', { name: 'Войти', exact: true }).waitFor()
  assert.equal(await page.locator('.app-loading').count(), 0)

  const loadImage = await holdRequest(page, '**/guide/examples/profile-save.webp')
  const image = page.locator('img[src="/guide/examples/profile-save.webp"]').first()
  const preview = page.locator('.staffly-progressive-preview__blur').first()
  let initialSize
  try {
    await page.goto(origin + '/guide/profile', { waitUntil: 'domcontentloaded' })
    await image.scrollIntoViewIfNeeded()
    await preview.waitFor()
    initialSize = await image.boundingBox()
    check('blurred-preview-before-full-image', initialSize?.height > 0 && await preview.evaluate(node => getComputedStyle(node).backgroundImage.includes('profile-save-preview.webp')))
  } finally {
    await loadImage()
  }
  await page.waitForFunction(() => document.querySelector('img[src="/guide/examples/profile-save.webp"]')?.naturalWidth > 0)
  await preview.waitFor({ state: 'detached' })
  const finalSize = await image.boundingBox()
  check('sharp-image-keeps-preview-size', finalSize && Math.abs(initialSize.height - finalSize.height) <= 1)

  const root = origin + '/app/organizations/' + organizationId
  const lists = [
    ['members', 'employees', 'members', 'участников', '.member-row'],
    ['requests', 'requests?tab=incoming', 'requests/incoming', 'заявки', '.request-row'],
    ['documents', 'documents', 'documents', 'документы', '.document-row--columns'],
  ]
  for (const [name, route, endpoint, label, selector] of lists) {
    const resume = await holdRequest(workspace, url =>
      url.pathname === '/api/organizations/' + organizationId + '/' + endpoint && url.searchParams.has('page'))
    const status = workspace.getByRole('status', { name: 'Загружаем ' + label + '…', exact: true })
    const row = workspace.locator('.async-panel ' + selector).first()
    let pending
    const capture = async phase => {
      await row.waitFor()
      await workspace.evaluate(() => document.fonts.ready)
      // Keep the same scroll offset when a long list replaces the short placeholder.
      const offset = await row.evaluate((node, previous) => {
        const panel = node.closest('.async-panel')
        const top = panel.getBoundingClientRect().top + window.scrollY
        window.scrollTo({ top: previous ?? Math.max(0, top - 100), behavior: 'instant' })
        return window.scrollY
      }, pending?.offset)
      await workspace.screenshot({ path: screenshotPrefix + '-' + name + '-' + phase + '.png', animations: 'disabled' })
      return row.evaluate((node, offset) => {
        const bounds = node.getBoundingClientRect()
        const cells = Array.from(node.children).filter(cell => cell.getClientRects().length)
        return {
          offset,
          width: bounds.width,
          top: bounds.top - node.closest('.async-panel').getBoundingClientRect().top,
          columns: cells.map(cell => Math.round(cell.getBoundingClientRect().left - bounds.left)),
          fits: bounds.left >= -1 && bounds.right <= innerWidth + 1 && node.scrollWidth <= node.clientWidth + 1,
        }
      }, offset)
    }
    try {
      if (name === 'members') {
        await workspace.goto(root + '/requests?tab=mine')
        await workspace.getByRole('heading', { name: 'Заявки', exact: true }).waitFor()
        const more = workspace.locator('.workspace-mobile-more summary')
        if (await more.isVisible()) await more.click()
        await workspace.getByRole('link', { name: 'Сотрудники', exact: true }).click()
      } else {
        await workspace.goto(root + '/' + route)
      }
      await status.waitFor()
      check(name === 'members' ? 'themed-skeleton-on-workspace-navigation' : name + '-themed-skeleton', await status.evaluate(node => {
        const expected = document.documentElement.dataset.theme === 'dark' ? 'rgb(21, 21, 24)' : 'rgb(246, 246, 246)'
        return getComputedStyle(document.documentElement).backgroundColor === expected && !!node.querySelector('.staffly-skeleton-shape')
      }))
      pending = await capture('loading')
    } finally {
      await resume()
    }
    await status.waitFor({ state: 'detached' })
    if (name === 'members') await workspace.getByRole('table', { name: 'Сотрудники организации', exact: true }).waitFor()
    const ready = await capture('ready')
    if (name === 'documents') {
      const folders = workspace.locator('.document-folder-group--system .document-system-folder__name')
      check('system-folder-title-space', await folders.evaluateAll(nodes =>
        nodes.length >= 2 && nodes.every(node => node.getBoundingClientRect().width >= 110)))
    }
    const aligned = pending.columns.length >= 3 &&
      pending.columns.slice(0, 3).every((x, i) => Math.abs(x - ready.columns[i]) < 4)
    const stable = Math.abs(pending.width - ready.width) < 3 && Math.abs(pending.top - ready.top) < 8
    const passed = pending.fits && ready.fits && aligned && stable
    if (!passed) console.error('Loading layout mismatch', { name, pending, ready })
    check(name + '-loading-layout', passed)
  }
}
