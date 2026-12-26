import { clickWorkspaceLink } from './workspace-navigation.mjs'
import { collectLoading, observeLoading } from './loading-trace.mjs'
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { randomUUID, createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createServer as netServer } from 'node:net'
import { createServer, preview } from 'vite'
import react from '@vitejs/plugin-react'
import { interfaceRoutes } from './routes.mjs'
import { modalScenarios } from './modal-scenarios.mjs'
import { comparisonRoutes, visualRegression } from './visual-regression.mjs'
import { publicScenarios } from './public-scenarios.mjs'
import { requireMatchingSelection, testSelection } from '../support/test-selection.mjs'

async function freePort() { const server = netServer(); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port; await new Promise(resolve => server.close(resolve)); return port }

async function pageGeometry(page) {
  return page.evaluate(() => {
    const visible = element => { const r = element.getBoundingClientRect(), s = getComputedStyle(element); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && Number(s.opacity) !== 0 && !element.closest('[aria-hidden=true],[inert]') }
    const describe = element => ({ tag: element.tagName.toLowerCase(), classes: element.getAttribute('class')?.slice(0, 150), text: (element.getAttribute('aria-label') || element.textContent || '').trim().slice(0, 80), rect: JSON.parse(JSON.stringify(element.getBoundingClientRect())) })
    const width = document.documentElement.clientWidth
    const overflow = [...document.querySelectorAll('body *')].filter(element => {
      if (!visible(element)) return false
      const rect = element.getBoundingClientRect()
      if (rect.right <= width + 2 && rect.left >= -2) return false
      for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) if (['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(parent).overflowX)) return false
      return true
    }).slice(0, 12).map(describe)
    const fields = [...document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]),textarea,select,button[role=combobox]')].filter(visible).map(element => ({ ...describe(element), fontSize: getComputedStyle(element).fontSize, minHeight: getComputedStyle(element).minHeight })).filter(field => field.rect.height < 24 || field.rect.width < 40)
    const oversizedControlIcons = [...document.querySelectorAll(':is(button, summary, [role=button]) svg[aria-hidden=true]')]
      .filter(icon => {
        const { width, height } = icon.getBoundingClientRect()
        return (width > 64 || height > 64) && getComputedStyle(icon).visibility === 'visible'
          && visible(icon.closest('button, summary, [role=button]'))
      })
      .map(icon => ({ ...describe(icon), control: describe(icon.closest('button, summary, [role=button]')).text }))
    const theme = document.querySelector('.auth-theme-control')?.getBoundingClientRect(), form = document.querySelector('.auth__panel')?.getBoundingClientRect()
    const themeOverlapsForm = !!(theme && form && theme.right > form.left && theme.left < form.right && theme.bottom > form.top && theme.top < form.bottom)
    return { viewport: { width: innerWidth, height: innerHeight }, scrollWidth: document.documentElement.scrollWidth, overflow, smallFields: fields, oversizedControlIcons, themeOverlapsForm, mainCount: document.querySelectorAll('main').length, h1Count: document.querySelectorAll('h1').length }
  })
}

async function settle(page) {
  await page.waitForFunction(() => document.querySelector('main, [role=main]') && !document.querySelector('.app-loading,.route-loading'), { timeout: 20000 })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(180)
}

export async function runInterface({ prisma, env, root, temporary, output, options, startApi }) {
  const selectedRoutes = testSelection(options.routes, 'routes')
  const selectedViewports = testSelection(options.viewports, 'viewports')
  const selectedBrowsers = testSelection(options.browsers ?? 'chrome,firefox,webkit', 'browsers')
  const availablePresets = [['desktop', 1440, 1000, 1], ['tablet', 768, 900, 1], ['mobile', 320, 740, 1], ['zoom-200', 720, 500, 2]]
  if (selectedViewports) availablePresets.push(
    ['phone-small', 320, 568, 1], ['phone-standard', 375, 667, 1], ['phone', 390, 844, 1],
    ['tablet-portrait', 768, 1024, 1], ['tablet-compact', 1024, 600, 1], ['tablet-wide', 1024, 768, 1],
    ['wide', 2560, 1440, 1], ['monitor', 1920, 1080, 1], ['laptop', 1280, 720, 1], ['desktop-wide', 1440, 900, 1], ['desktop-compact', 1440, 600, 1],
  )
  requireMatchingSelection(selectedViewports, name => availablePresets.some(([preset]) => preset === name), 'viewports')
  requireMatchingSelection(selectedBrowsers, name => ['chrome', 'firefox', 'webkit'].includes(name), 'browsers')
  const presets = availablePresets.filter(([name]) => !selectedViewports || selectedViewports.includes(name))
  const theme = options.theme ?? 'light'
  assert(['light', 'dark'].includes(theme), 'Unknown interface theme')
  process.env.PLAYWRIGHT_BROWSERS_PATH ??= path.join(root, 'artifacts/browser-binaries')
  const { chromium, firefox, webkit } = await import('playwright')
  const { default: AxeBuilder } = await import('@axe-core/playwright')
  const { interfaceFixtures } = await import('./fixtures.ts')
  const fixture = await interfaceFixtures()
  const comparing = Boolean(process.env.VISUAL_REFERENCE_DIR)
  if (comparing) {
    // Default location colours depend on the randomly generated location IDs.
    await prisma.organizationLocation.updateMany({ where: { organizationId: fixture.org.id }, data: { color: 'teal' } })
    await prisma.organizationLocation.update({ where: { id: fixture.org.locationId }, data: { color: 'cyan' } })
    // Keep pixel comparison on the populated list. Daily-use tests cover the
    // empty state and require its new header action explicitly.
    const type = await prisma.requestType.findFirstOrThrow({ where: { organizationId: fixture.org.id, systemCode: 'OTHER' } })
    await prisma.organizationRequest.create({ data: {
      organizationId: fixture.org.id, locationId: fixture.org.locationId, createdByMemberId: fixture.member.id,
      requestTypeId: type.id, typeNameSnapshot: type.name, systemCodeSnapshot: 'OTHER', status: 'PENDING',
      createdAt: new Date('2026-12-01T10:00:00Z'),
    } })
  }
  const availableRoutes = interfaceRoutes(fixture)
  assert.equal(new Set(availableRoutes.map(([name]) => name)).size, availableRoutes.length,
    'Interface route names must be unique to avoid overwriting screenshots')
  requireMatchingSelection(selectedRoutes, part => availableRoutes.some(([name]) => name.includes(part)), 'routes')
  const routes = availableRoutes.filter(([name]) => comparing ? comparisonRoutes.includes(name) : !selectedRoutes || selectedRoutes.some(part => name.includes(part)))
  assert(routes.length && presets.length, 'No interface routes or viewports selected')
  const port = await freePort(), origin = `http://127.0.0.1:${port}`
  env.APP_ORIGIN = origin
  const api = await startApi(), apiPort = Number(new URL(api).port)
  const { devApiProxy } = await import('../../scripts/dev-api-proxy.ts')
  const production = options.dist === 'true'
  if (options.memory === 'true') {
    assert(selectedBrowsers.includes('chrome') && presets.some(([name]) => name === 'desktop'),
      'Memory measurement requires Chrome and the desktop viewport')
  }
  const server = production ? await preview({
    configFile: false, root, logLevel: 'error',
    preview: { host: '127.0.0.1', port, strictPort: true, proxy: { '/api': api, '/health': api } },
  }) : await createServer({ configFile: false, root: process.env.VISUAL_APP_ROOT || root, cacheDir: path.join(temporary, 'vite-cache'), plugins: [react(), devApiProxy(apiPort)], server: { host: '127.0.0.1', port, strictPort: true, watch: { ignored: ['**/artifacts/**', '**/storage/**', '**/docs/**', '**/src/server/**', '**/src/generated/**'] } }, logLevel: 'error' })
  if (!production) await server.listen()
  await writeFile(path.join(output, 'fixture.json'), JSON.stringify({ origin, organizationId: fixture.org.id, email: fixture.owner.email }), { mode: 0o600 })
  console.log(`Isolated interface server: ${origin}`)
  const firefoxHome = path.join(temporary, 'firefox-app-data'); await mkdir(firefoxHome, { recursive: true, mode: 0o700 })
  const browsers = { chrome: () => chromium.launch({ executablePath: options.chrome ?? process.env.CHROME_PATH ?? (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined), headless: true }), firefox: () => firefox.launch({ headless: true, env: { ...process.env, CFFIXED_USER_HOME: firefoxHome } }), webkit: () => webkit.launch({ headless: true }) }
  const results = { formatVersion: 1, methodology: 'Real isolated API/PostgreSQL, synthetic long names, Chrome/Firefox/WebKit. zoom-200 uses equivalent CSS viewport (1440/2) and pixel ratio 2; native Safari zoom requires a separate check. axe WCAG 2/2.1/2.2 A/AA and best practices, geometry, real keyboard input, screenshots.', theme, browsers: {}, checks: [], visual: [], pages: [], errors: [], screenshots: [] }
  const save = () => writeFile(path.join(output, 'interface-progress.json'), JSON.stringify(results, null, 2))
  try {
    for (const name of selectedBrowsers) {
      let browser
      try { browser = await browsers[name]() } catch (error) { results.errors.push({ browser: name, error: error.message }); await save(); continue }
      results.browsers[name] = browser.version()
      console.log(`Interface browser: ${name} ${browser.version()}`)
      try {
        for (const [preset, width, height, deviceScaleFactor] of presets) {
          const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor, locale: 'ru-RU', timezoneId: 'Europe/Moscow', reducedMotion: 'reduce' })
          const anon = await browser.newContext({ viewport: { width, height }, deviceScaleFactor, locale: 'ru-RU', timezoneId: 'Europe/Moscow', reducedMotion: 'reduce' })
          for (const value of [context, anon]) await value.addInitScript(theme => {
            localStorage.setItem('staffly.theme', theme)
            if (location.hash === '#interface-cookies') localStorage.removeItem('staffly-cookie-consent')
            else if (!localStorage.getItem('staffly.interface-cookie-check')) localStorage.setItem('staffly-cookie-consent', JSON.stringify({
              version: 2, necessary: true, analytics: false, advertising: false, expiresAt: Date.now() + 86400000,
            }))
            if (['/verify-email', '/reset-password'].includes(location.pathname)) history.replaceState({ ...history.state, usr: { email: 'interface-pending@example.test' } }, '')
          }, theme)
          if (options.trace === 'true') {
            for (const value of [context, anon]) await value.addInitScript(observeLoading)
          }
          const raw = randomUUID() + randomUUID()
          await prisma.authSession.create({ data: { userId: fixture.owner.id, refreshTokenHash: createHash('sha256').update(raw).digest('hex'), idleExpiresAt: new Date(Date.now() + 4 * 3600000), absoluteExpiresAt: new Date(Date.now() + 4 * 3600000) } })
          await context.addCookies([{ name: 'staffly_refresh', value: raw, domain: '127.0.0.1', path: '/api/auth', httpOnly: true, sameSite: 'Lax' }])
          const ownerPage = await context.newPage(), anonPage = await anon.newPage()
          for (const page of [ownerPage, anonPage]) {
            // Record categories only. Console text and URLs can include private data.
            page.on('console', message => {
              if (message.type() !== 'error') return
              const kind = /Failed to load resource|access control checks|NetworkError/.test(message.text()) ? 'network' : 'application'
              const counts = results.consoleErrors ??= {}
              const key = [name, preset, new URL(page.url()).pathname.replace(/[0-9a-f-]{36}/gi, ':id'), kind].join(' ')
              counts[key] = (counts[key] ?? 0) + 1
            })
            page.on('pageerror', error => results.errors.push({ browser: name, preset, route: new URL(page.url()).pathname, error: error.message }))
            page.on('response', response => { if (response.status() >= 500 && response.url().includes('/api/')) results.errors.push({ browser: name, preset, route: new URL(page.url()).pathname, status: response.status(), api: new URL(response.url()).pathname }) })
          }
          try {
            if (options.memory === 'true' && name === 'chrome' && preset === 'desktop') {
              const { memoryCycle } = await import('./memory-cycle.mjs')
              results.memory = await memoryCycle(ownerPage, origin + '/app/organizations/' + fixture.org.id, settle, Number(options['memory-cycles'] ?? 30))
              await save()
            }
            if (options.crawl === 'true') {
              const { inspectPublicLinks } = await import('./public-links.mjs')
              const scan = await inspectPublicLinks(anonPage, origin, settle)
              results.checks.push({ browser: name, preset, name: 'public-links', ...scan, passed: !scan.failures.length })
              await save()
            }
            if(options['profile-menu']==='true'){
              try { const {profileMenuScenarios}=await import('./profile-menu.mjs');await profileMenuScenarios({page:ownerPage,origin,fixture,browser:name,preset,results,output}) }
              catch(error){results.errors.push({browser:name,preset,scenario:'shared-profile-menu',error:error.message});await ownerPage.screenshot({path:path.join(output,`${name}-${preset}-profile-menu-failure.png`)})}
            }
            for (const [routeName, route, authenticated] of routes) {
              const page = authenticated ? ownerPage : anonPage
              const entry = { browser: name, preset, name: routeName, route: route.replaceAll(fixture.org.id, ':organization').replaceAll(fixture.draft.id, ':draft'), violations: [] }
              try {
                await page.goto(origin + route, { waitUntil: 'domcontentloaded' }); await settle(page)
                if (routeName.startsWith('legacy-')) {
                  await page.waitForURL(origin + '/app')
                  await page.getByRole('heading', { name: 'Ваши организации', exact: true }).waitFor()
                }
                if (routeName === 'timesheet') {
                  await page.getByRole('heading', { name: 'Табель рабочего времени', exact: true }).first().waitFor()
                  assert.equal(new URL(page.url()).pathname, route)
                }
                assert.equal(await page.locator('html').getAttribute('data-theme'), theme, 'The requested theme did not initialize')
                if (comparing) {
                  if (routeName === 'documents') {
                    await page.locator('.document-row').filter({ hasText: fixture.document.displayName }).waitFor()
                    await page.locator('.document-list').getByText('0 файлов · 0 КБ', { exact: true }).waitFor()
                  }
                  if (routeName === 'requests-mine') await page.locator('.request-row').first().waitFor()
                  const comparison = await visualRegression({ page, root: process.env.VISUAL_REFERENCE_DIR, output, browser: name, version: browser.version(), preset, name: routeName, theme, update: options['update-visual'] === 'true' })
                  assert(comparison, 'Missing comparison for '+routeName)
                  results.visual.push(comparison)
                  await save()
                  continue
                }
                entry.geometry = await pageGeometry(page)
                if (options.trace === 'true') entry.loading = await collectLoading(page)
                if (options.responsive === 'true') {
                  entry.widths = []
                  try {
                    for (const size of [320, 360, 390, 430, 600, 720, 760, 761, 768, 800, 801, 1024, 1100, 1101, 1280, 1440, 1920, 2560]) {
                      await page.setViewportSize({ width: size, height })
                      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
                      const geometry = await pageGeometry(page)
                      const issues = await page.evaluate(() => {
                        const problems = []
                        const controls = 'button, a.app-secondary, a.app-primary, [role=tab]'
                        for (const button of document.querySelectorAll(controls)) {
                          const box = button.getBoundingClientRect()
                          if (!box.width || !box.height || button.closest('[aria-hidden=true],[inert]')) continue
                          const label = button.className || button.tagName
                          if (button.scrollWidth > button.clientWidth + 2) problems.push(['clipped', label])
                          const next = button.nextElementSibling
                          if (!next?.matches(controls)) continue
                          const other = next.getBoundingClientRect()
                          if (Math.min(box.right, other.right) - Math.max(box.left, other.left) > 2 &&
                              Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top) > 2) {
                            problems.push(['overlap', label, next.className])
                          }
                        }
                        return problems
                      })
                      entry.widths.push({ width: size, scrollWidth: geometry.scrollWidth, overflow: geometry.overflow, smallFields: geometry.smallFields, issues })
                      if (issues.length || geometry.scrollWidth > size + 2 || geometry.smallFields.length || geometry.themeOverlapsForm) {
                        results.errors.push({ browser: name, preset, scenario: routeName, width: size, error: 'Responsive layout regression' })
                        await page.screenshot({ path: path.join(output, name + '-' + preset + '-' + routeName + '-' + size + '.png') })
                      }
                    }
                  } finally {
                    await page.setViewportSize({ width, height })
                    await settle(page)
                  }
                }
                const sectionLabel = routeName.startsWith('requests-') ? 'Разделы заявок'
                  : routeName.startsWith('settings-') ? 'Разделы настроек'
                  : routeName === 'schedule' ? 'Разделы расписания' : null
                if (sectionLabel) {
                  const tabs = page.getByRole('navigation', { name: sectionLabel, exact: true })
                  const moreButton = tabs.locator('[data-nav-more]:visible')
                  if (await moreButton.count()) {
                    const expected = await tabs.evaluate(nav => [...nav.querySelectorAll(':scope > :is(button,a):not([data-nav-more])')]
                      .filter(tab => nav.hasAttribute('data-single') || tab.hasAttribute('data-overflow'))
                      .map(tab => tab.textContent || tab.ariaLabel))
                    await moreButton.press('Enter')
                    const menu = tabs.locator('.staffly-tab-options:visible')
                    await menu.locator('button').first().waitFor({ timeout: 3000 })
                    const actual = await menu.locator('button').allTextContents()
                    await page.keyboard.press('Escape')
                    await menu.waitFor({ state: 'hidden', timeout: 3000 })
                    const restored = await moreButton.evaluate(node => document.activeElement === node)
                    results.checks.push({ browser: name, preset, name: routeName + '-tabs-menu', passed: restored && JSON.stringify(actual) === JSON.stringify(expected) })
                  }
                  const separated = await tabs.evaluate(nav => {
                    const controls = [...nav.querySelectorAll(':scope > button, :scope > a')]
                    const buttons = controls.filter(item => !item.hidden && !item.hasAttribute('data-overflow'))
                    const hidden = controls.filter(item => item.hasAttribute('data-overflow'))
                    const more = buttons.find(item => item.hasAttribute('data-nav-more'))
                    if (Boolean(hidden.length) !== Boolean(more)) return false
                    if (hidden.some(item => item.matches('.active,[aria-selected=true],[aria-pressed=true],[aria-current=page]'))) return false
                    if (buttons.some(item => item.offsetTop !== buttons[0].offsetTop)) return false
                    const boxes = buttons.map(button => button.getBoundingClientRect())
                    return buttons.length > 1 && buttons.every((button, index) => {
                      const box = boxes[index]
                      return box.width > 0 && box.height > 0 && button.scrollWidth <= button.clientWidth + 1
                        && box.left >= 0 && box.right <= document.documentElement.clientWidth + 1
                        && boxes.slice(index + 1).every(other => box.right < other.left || other.right < box.left
                          || box.bottom < other.top || other.bottom < box.top)
                    })
                  })
                  results.checks.push({ browser: name, preset, name: routeName + '-tabs-separated', passed: separated })
                }
                if (routeName === 'employees' && width <= 760) {
                  const point = page.locator('.workspace-sidebar .location-switcher--workspace [title]')
                  const pointTextFits = await point.evaluate(element => {
                    const name = element.querySelector('strong')
                    const box = element.getBoundingClientRect()
                    return name && name.textContent === element.title && name.clientWidth > 0
                      && box.left >= 0 && box.right <= document.documentElement.clientWidth
                      && (name.scrollWidth <= name.clientWidth + 1 || getComputedStyle(name).textOverflow === 'ellipsis')
                  })
                  results.checks.push({ browser: name, preset, name: 'workspace-location-text-fits', passed: pointTextFits })
                }
                await page.waitForFunction(() => !document.querySelector('[aria-modal=true] .staffly-skeleton'))
                await page.waitForTimeout(220)
                const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()
                entry.violations = audit.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map(n => ({ target: n.target, summary: n.failureSummary, html: n.html })) }))
                if (options.visual !== 'false') { const comparison = await visualRegression({ page, root, output, browser: name, version: browser.version(), preset, name: routeName, theme, update: options['update-visual'] === 'true' }); if (comparison) results.visual.push(comparison) }
                await page.keyboard.press('Tab')
                entry.focus = await page.evaluate(() => { const e = document.activeElement; return { tag: e?.tagName, name: e?.getAttribute('aria-label') || e?.textContent?.trim().slice(0, 60), positiveTabIndexes: document.querySelectorAll('[tabindex]:not([tabindex="0"]):not([tabindex="-1"])').length } })
                const shot = `${name}-${preset}-${routeName}.png`
                const tall = await page.evaluate(() => document.documentElement.scrollHeight * devicePixelRatio > 28000)
                await page.screenshot({ path: path.join(output, shot), fullPage: !tall, animations: 'disabled' }); results.screenshots.push(shot)
                if (tall) { entry.tiledScreenshot = true; for (const [part, fraction] of [['middle', .5], ['bottom', 1]]) { await page.evaluate(f => window.scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * f), fraction); const tile = `${name}-${preset}-${routeName}-${part}.png`; await page.screenshot({ path: path.join(output, tile), animations: 'disabled' }); results.screenshots.push(tile) } await page.evaluate(() => window.scrollTo(0, 0)) }
                if (routeName === 'dashboard') {
                  const calendar = page.locator('.dashboard-calendar')
                  const today = calendar.locator('[aria-current="date"][aria-pressed="true"]')
                  await today.waitFor()
                  await calendar.getByRole('button', { name: 'Следующий месяц' }).click()
                  await calendar.getByRole('button', { name: 'Предыдущий месяц' }).click()
                  await today.waitFor()
                  // The fixture creates nine shifts on the 12th of the UTC month.
                  const shift = await prisma.workShift.findFirstOrThrow({ where: { organizationId: fixture.org.id } })
                  const month = shift.scheduledStartAt.toISOString().slice(0, 7)
                  const localMonth = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(new Date()).slice(0, 7)
                  if (localMonth !== month) await calendar.getByRole('button', { name: 'Предыдущий месяц' }).click()
                  await calendar.locator('.dashboard-calendar__grid button:not(.is-outside)').filter({ hasText: /^12$/ }).click()
                  const pager = calendar.getByRole('navigation', { name: 'Смены за день' })
                  await pager.waitFor()
                  const rows = calendar.locator('.dashboard-shift')
                  assert.equal(await rows.count(), 5)
                  await pager.getByText('Далее').click()
                  assert.equal(await rows.count(), 4)
                  await pager.getByText('Назад').click()
                  assert.equal(await rows.count(), 5)
                  results.checks.push({ browser: name, preset, name: 'dashboard-calendar-paging', passed: true })
                }
                if (routeName === 'controls') await keyboardControls(page, results, name, preset)
              } catch (error) { entry.error = error.message; await page.screenshot({ path: path.join(output, `${name}-${preset}-${routeName}-failure.png`), fullPage: true }).catch(() => {}) }
              results.pages.push(entry)
              if (options.quiet !== 'true') console.log(JSON.stringify({ browser: name, preset, route: routeName, violations: entry.violations.map(v => v.id), overflow: entry.geometry?.scrollWidth > width + 2, error: entry.error?.slice(0, 200) }))
              await save()
            }
            if (comparing) continue
            if (routes.some(([route]) => route === 'documents') && routes.some(([route]) => route === 'settings-locations')) {
              const nameOfCheck = 'workspace-documents-settings-navigation'
              try {
                await verifyWorkspaceNavigation(ownerPage, origin, fixture.org.id)
                results.checks.push({ browser: name, preset, name: nameOfCheck, passed: true })
              } catch (error) {
                results.errors.push({ browser: name, preset, scenario: nameOfCheck, error: error.message })
                await ownerPage.screenshot({ path: path.join(output, name + '-' + preset + '-workspace-navigation-failure.png') })
              }
            }
            const captureState = async (caseName, page, error, { loading = false } = {}) => {
              if (loading) await page.locator('[aria-modal=true] .staffly-skeleton').first().waitFor()
              else await page.waitForFunction(() => !document.querySelector('[aria-modal=true] .staffly-skeleton'))
              await page.waitForTimeout(220)
              const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()
              const entry = { browser: name, preset, name: caseName, route: 'dialog', error, geometry: await pageGeometry(page), violations: audit.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.map(n => ({ target: n.target, summary: n.failureSummary, html: n.html })) })) }
              results.pages.push(entry); await page.screenshot({ path: path.join(output, `${name}-${preset}-${caseName}.png`), animations: 'disabled' }); await save()
              if (options.quiet !== 'true') console.log(JSON.stringify({ browser: name, preset, dialog: caseName, violations: entry.violations.map(v => v.id), error }))
            }
            if (options.loading === 'true') {
              try {
                const { checkLoading } = await import('./loading-scenarios.mjs')
                await checkLoading({ screenshotPrefix: path.join(output, name + '-' + preset), page: anonPage, workspace: ownerPage, organizationId: fixture.org.id, locationId: fixture.org.locationId, origin, theme, check: (scenario, passed) => {
                  results.checks.push({ browser: name, preset, name: scenario, passed })
                  assert(passed, scenario)
                } })
              } catch (error) {
                results.errors.push({ browser: name, preset, scenario: 'loading', error: error.message })
                console.error(name, preset, 'loading', error.message)
                await anonPage.screenshot({ path: path.join(output, name + '-' + preset + '-loading-failure.png') })
                await ownerPage.screenshot({ path: path.join(output, name + '-' + preset + '-workspace-loading-failure.png') })
              }
            }
            if (routes.some(([route]) => route === 'auth' || route === 'home')) { try { await publicScenarios({ page: anonPage, origin, browser: name, preset, results, capture: captureState }) } catch (error) { results.errors.push({ browser: name, preset, scenario: 'public-keyboard', error: error.message }) } }
            if (options.modals === 'true') await modalScenarios({ page: ownerPage, origin, fixture, capture: captureState })
          } finally { await context.close(); await anon.close() }
        }
      } finally { await browser.close() }
    }
    if (comparing) assert.equal(results.visual.length, comparisonRoutes.length * presets.length * selectedBrowsers.length, 'Incomplete screenshot set')
    results.passed = results.errors.length === 0 && results.checks.every(check => check.passed) && results.visual.every(check => check.passed) && results.pages.every(p => !p.error && !p.violations.length && p.geometry.scrollWidth <= p.geometry.viewport.width + 2 && !p.geometry.smallFields.length && !p.geometry.oversizedControlIcons.length && !p.geometry.themeOverlapsForm && !p.focus?.positiveTabIndexes)
    console.log(JSON.stringify({ interface: results.passed ? 'PASS' : 'FAIL', states: results.pages.length, keyboardChecks: results.checks.length, visualComparisons: results.visual.length, errors: results.errors.length }))
    await save()
    if (options.hold === 'true') { const finish = path.join(output, 'finish-native-check'); console.log(`Keeping isolated server ${origin}; create ${finish} to finish.`); await new Promise(resolve => { const poll = setInterval(async () => { try { await readFile(finish); clearInterval(poll); resolve() } catch {} }, 300) }) }
    if (options.audit !== 'true') assert(results.passed, 'Interface regressions found; inspect interface-progress.json')
    return results
  } finally {
    await server.close()
    if (process.platform === 'darwin') {
      // macOS creates a deny-delete ACL on Library in this synthetic CF home.
      // Remove it only inside our own disposable app-data tree before runner cleanup.
      const child = spawn('/bin/chmod', ['-R', '-P', '-N', firefoxHome], { stdio: 'ignore' })
      await new Promise(resolve => child.once('exit', resolve))
    }
  }
}

async function verifyWorkspaceNavigation(page, origin, organizationId) {
  const root = `/app/organizations/${organizationId}`
  await page.goto(origin + root + '/settings?section=locations', { waitUntil: 'domcontentloaded' })
  const settings = page.getByRole('heading', { name: 'Точки организации', exact: true })
  await settings.waitFor({ timeout: 10000 })
  for (const [label, path, heading] of [
    [/^Документы(?:\s|$)/, 'documents', page.getByRole('heading', { name: 'Документы', exact: true })],
    ['Настройки', 'settings', settings],
  ]) {
    await clickWorkspaceLink(page, label)
    await page.waitForURL(url => url.pathname === `${root}/${path}`, { timeout: 10000 })
    await heading.waitFor({ timeout: 10000 })
  }
}

async function keyboardControls(page, results, browser, preset) {
  const checks = []
  await page.getByRole('button', { name: 'Открыть окно', exact: true }).focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Проверка фокуса', exact: true })
  await dialog.waitFor()
  checks.push(['dialog-initial-focus', await dialog.evaluate(e => e.contains(document.activeElement))])
  for (const key of ['Tab', 'Shift+Tab']) for (let index = 0; index < 30; index++) { await page.keyboard.press(key); assert(await dialog.evaluate(e => e.contains(document.activeElement)), `${key} escaped modal: ${await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 300))}`) }
  const select = dialog.getByRole('combobox', { name: 'Обычный список', exact: true })
  await select.focus(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('End'); await page.keyboard.press('Enter')
  checks.push(['select-keyboard-selection', (await select.textContent()).includes('Оченьдлинное')])
  const searchable = dialog.getByRole('combobox', { name: 'Поиск в списке', exact: true })
  await searchable.focus(); await page.keyboard.press('Enter')
  const search = page.locator('.staffly-select__options input')
  await search.fill('нет такого значения'); await page.getByText('Ничего не найдено', { exact: true }).waitFor()
  await search.fill('Другое'); await page.keyboard.press('Enter')
  checks.push(['search-select-keyboard', (await searchable.textContent()).includes('Другое') && await searchable.evaluate(e => e === document.activeElement)])
  const date = dialog.getByRole('button', { name: /Дата/ }).first()
  await date.focus(); await page.keyboard.press('Enter'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Escape')
  checks.push(['date-escape-restores-focus', await date.evaluate(e => e === document.activeElement)])
  const month = dialog.getByRole('button', { name: /^Период:/ })
  await month.focus(); await page.keyboard.press('Enter')
  const monthDialog = page.getByRole('dialog', { name: 'Выбор месяца и года', exact: true })
  await monthDialog.waitFor(); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Escape')
  checks.push(['month-escape-restores-focus', await month.evaluate(e => e === document.activeElement)])
  const help = dialog.getByRole('button', { name: 'Помощь по полю', exact: true })
  await help.focus(); await page.getByRole('tooltip').waitFor(); await page.keyboard.press('Escape')
  checks.push(['help-escape-keeps-parent-dialog', await dialog.isVisible() && await help.evaluate(e => e === document.activeElement)])
  const nestedTrigger = dialog.getByRole('button', { name: 'Открыть вложенное окно', exact: true })
  await nestedTrigger.focus(); await page.keyboard.press('Enter')
  const nested = page.getByRole('dialog', { name: 'Вложенное окно', exact: true })
  await nested.waitFor()
  for (let index = 0; index < 8; index++) { await page.keyboard.press('Tab'); assert(await nested.evaluate(e => e.contains(document.activeElement)), 'Tab escaped nested dialog') }
  await page.keyboard.press('Escape'); await nested.waitFor({ state: 'hidden' })
  checks.push(['nested-dialog-return-focus', await nestedTrigger.evaluate(e => e === document.activeElement && !e.closest('[inert]'))])
  await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'hidden' })
  checks.push(['dialog-return-focus', await page.getByRole('button', { name: 'Открыть окно', exact: true }).evaluate(e => e === document.activeElement)])
  for (const [name, passed] of checks) { results.checks.push({ browser, preset, name, passed }); assert(passed, name) }
}
