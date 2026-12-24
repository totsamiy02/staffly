import assert from 'node:assert/strict'
import { holdRequests } from './hold-requests.mjs'

async function checkParallelRead(page, target, module, endpoint, check) {
  const script = url => url.pathname.endsWith('/' + module + '.tsx')
  const release = await holdRequests(page, script)
  let shell
  try {
    const [, request] = await Promise.all([
      page.waitForRequest(request => script(new URL(request.url()))),
      page.waitForRequest(request => new URL(request.url()).pathname === endpoint),
      page.goto(target, { waitUntil: 'commit' }),
    ])
    check(module + '-read-during-import', request.method() === 'GET')
    if (module === 'organization-layout') {
      shell = await page.locator('.staffly-page-skeleton__layout.has-sidebar > .staffly-skeleton').boundingBox()
      assert(shell, 'Expected visible workspace skeleton while the shell import is pending')
    }
    return request
  } finally {
    await release()
    if (shell) {
      const content = await page.locator('.workspace-content').boundingBox()
      const aligned = content && ['x', 'y', 'width'].every(key => Math.abs(shell[key] - content[key]) < 4)
      if (!aligned) console.error('Workspace skeleton mismatch', { shell, content }, await page.evaluate(() =>
        [...document.querySelectorAll('.app-topbar,.workspace-sidebar,.workspace-sidebar > *')].map(node => [node.className, node.offsetHeight, getComputedStyle(node).marginBottom])))
      check('workspace-shell-loading-layout', Boolean(aligned))
    }
  }
}

export async function checkLoading({ screenshotPrefix, page, workspace, organizationId, locationId, origin, theme, check }) {
  // Hold the entry module to observe startup before React can mount.
  const startApp = await holdRequests(page, '**/src/main.tsx')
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

  const loadImage = await holdRequests(page, '**/guide/examples/profile-save.webp')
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
  // Profile navigation intentionally remembers a different location. The
  // fixture's pending requests and document belong to its first location.
  const listUrl = route => {
    const url = new URL(root + '/' + route)
    url.searchParams.set('location', locationId)
    if (url.pathname.endsWith('/requests')) url.searchParams.set('pointId', locationId)
    return url.href
  }
  const lists = [
    ['members', 'employees', 'members', 'участников', '.member-row'],
    ['requests', 'requests?tab=incoming', 'requests/incoming', 'заявки', '.request-row'],
    ['documents', 'documents', 'documents', 'документы', '.document-row--columns'],
  ]
  for (const [name, route, endpoint, label, selector] of lists) {
    const resume = await holdRequests(workspace, url =>
      url.pathname === '/api/organizations/' + organizationId + '/' + endpoint && url.searchParams.has('page'))
    const status = workspace.getByRole('status', { name: 'Загружаем ' + label + '…', exact: true })
    const row = workspace.locator('.async-panel ' + selector).first()
    let pending, incoming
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
          height: bounds.height,
          top: bounds.top - node.closest('.async-panel').getBoundingClientRect().top,
          columns: cells.map(cell => Math.round(cell.getBoundingClientRect().left - bounds.left)),
          fits: bounds.left >= -1 && bounds.right <= innerWidth + 1 && node.scrollWidth <= node.clientWidth + 1,
        }
      }, offset)
    }
    try {
      if (name === 'members') {
        await checkParallelRead(workspace, listUrl('requests?tab=mine'), 'organization-layout',
          '/api/organizations/' + organizationId, check)
        await workspace.getByRole('heading', { name: 'Заявки', exact: true }).waitFor()
        const more = workspace.locator('.workspace-mobile-more summary')
        if (await more.isVisible()) await more.click()
        await workspace.getByRole('link', { name: 'Сотрудники', exact: true }).click()
      } else if (name === 'requests') {
        incoming = await checkParallelRead(workspace, listUrl(route), 'requests-page',
          '/api/organizations/' + organizationId + '/' + endpoint, check)
      } else {
        await workspace.goto(listUrl(route))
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
    if (incoming) {
      const response = await incoming.response()
      assert(response?.ok(), 'Expected a successful incoming requests response')
      const { requests } = await response.json()
      check('incoming-requests-for-fixture-location', requests.length > 0 &&
        requests.every(item => item.locationId === locationId && item.status === 'PENDING'))
    }
    await status.waitFor({ state: 'detached' })
    if (name === 'members') await workspace.getByRole('table', { name: 'Сотрудники организации', exact: true }).waitFor()
    const ready = await capture('ready')
    if (name === 'requests') {
      check('incoming-name-fits-profile-button', await row.locator('.request-row__name').evaluate(name => {
        const button = name.closest('button')
        return button && button.clientWidth > 0 && button.scrollWidth <= button.clientWidth + 1 &&
          (name.scrollWidth <= name.clientWidth + 1 || getComputedStyle(name).textOverflow === 'ellipsis')
      }))
      const lookups = ['all-members', 'request-types', 'access/roles'].map(path =>
        '/api/organizations/' + organizationId + '/' + path)
      const loaded = await workspace.evaluate(() => performance.getEntriesByType('resource').map(e => new URL(e.name).pathname))
      check('requests-directory-deferred', !loaded.includes(lookups[0]))
      check('requests-filter-lookups-deferred', lookups.every(path => !loaded.includes(path)))
      const filters = workspace.getByRole('button', { name: 'Фильтры', exact: true })
      check('requests-active-point-filter-count', await filters.getAttribute('aria-description') === 'Активных фильтров: 1')
      const responses = await Promise.all([
        ...lookups.map(path => workspace.waitForResponse(response => new URL(response.url()).pathname === path)),
        filters.click(),
      ])
      const picker = workspace.locator('.request-filters-dialog .employee-picker')
      await picker.locator('select option:not([value=""])').first().waitFor({ state: 'attached' })
      await picker.getByRole('combobox').click()
      await workspace.getByRole('option').filter({ has: workspace.locator('.staffly-select__person') }).first().waitFor()
      check('requests-directory-on-filter-open', responses.slice(0, lookups.length).every(response => response.ok()))
      await workspace.keyboard.press('Escape')
      await workspace.keyboard.press('Escape')
    }
    if (name === 'documents') {
      const folders = workspace.locator('.document-folder-group--system .document-system-folder__name')
      check('system-folder-title-space', await folders.evaluateAll(nodes =>
        nodes.length >= 2 && nodes.every(node => node.getBoundingClientRect().width >= 110)))
    }
    const aligned = pending.columns.length >= 3 &&
      pending.columns.slice(0, 3).every((x, i) => Math.abs(x - ready.columns[i]) < 4)
    const stable = Math.abs(pending.width - ready.width) < 3 && Math.abs(pending.top - ready.top) < 8
    const heightMatches = name !== 'requests' || Math.abs(pending.height - ready.height) < 8
    const passed = pending.fits && ready.fits && aligned && stable && heightMatches
    if (!passed) console.error('Loading layout mismatch', { name, pending, ready })
    check(name + '-loading-layout', passed)
  }
}
