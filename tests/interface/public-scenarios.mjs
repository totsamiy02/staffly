import assert from 'node:assert/strict'

export async function publicScenarios({ page, origin, browser, preset, results, capture }) {
  const check = (name, passed) => { results.checks.push({ browser, preset, name, passed }); assert(passed, name) }
  const posts = []
  const record = request => { if (request.method() === 'POST' && /\/api\/auth\/(login|register|forgot-password)$/.test(request.url())) posts.push(request.url()) }
  page.on('request', record)
  try {
    await page.goto(origin + '/auth')
    const email = page.getByRole('textbox', { name: 'Электронная почта', exact: true })
    const password = page.getByLabel('Пароль', { exact: true })
    await page.getByRole('button', { name: 'Войти', exact: true }).focus(); await page.keyboard.press('Enter')
    await page.locator('input[name=email][aria-invalid=true]').waitFor()
    check('login-error-focus', await email.evaluate(e => e === document.activeElement && !!e.getAttribute('aria-describedby')))
    await capture('login-validation', page)
    await email.fill('incorrect-email'); await password.fill('test-only')
    await page.getByRole('button', { name: 'Войти', exact: true }).focus(); await page.keyboard.press('Enter')
    check('invalid-login-is-local', posts.length === 0 && await email.evaluate(e => e === document.activeElement))
    await page.getByRole('button', { name: 'Показать пароль', exact: true }).focus(); await page.keyboard.press('Enter')
    check('password-toggle-keyboard', await password.getAttribute('type') === 'text')
    await page.getByRole('button', { name: 'Скрыть пароль', exact: true }).focus(); await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Забыли пароль?', exact: true }).focus(); await page.keyboard.press('Enter')
    await page.getByRole('heading', { name: 'Восстановление доступа', exact: true }).waitFor()
    check('route-focuses-main', await page.locator('main').evaluate(e => e === document.activeElement))
    await page.getByRole('textbox', { name: 'Электронная почта', exact: true }).fill('invalid-email')
    await page.getByRole('button', { name: 'Отправить код', exact: true }).focus(); await page.keyboard.press('Enter')
    check('native-email-validation', posts.length === 0 && await page.locator('input[type=email]').evaluate(e => !e.validity.valid && e === document.activeElement))

    await page.goto(origin + '/auth?mode=register')
    const dataConsent = page.getByRole('checkbox', { name: /согласие на обработку данных/ })
    const termsConsent = page.getByRole('checkbox', { name: /Принимаю условия/ })
    const getCode = page.getByRole('button', { name: 'Получить код', exact: true })
    await page.waitForFunction(() => !document.querySelector('.auth__submit')?.disabled && document.querySelectorAll('.auth__consents input').length === 2)
    check('registration-consents-start-unchecked', !await dataConsent.isChecked() && !await termsConsent.isChecked())
    await email.fill('interface-check@example.test')
    await getCode.focus(); await page.keyboard.press('Enter')
    await page.getByRole('alert').filter({ hasText: 'Подтвердите согласие на обработку данных.' }).waitFor()
    check('registration-missing-consent-is-local', posts.length === 0 && await dataConsent.evaluate(element =>
      element === document.activeElement && element.getAttribute('aria-invalid') === 'true' &&
      element.getAttribute('aria-describedby').split(' ').some(id => document.getElementById(id)?.getAttribute('role') === 'alert')))

    await page.evaluate(() => localStorage.setItem('staffly.interface-cookie-check', 'true'))
    await page.goto(origin + '/#interface-cookies')
    const banner = page.getByRole('region', { name: 'Cookie и настройки', exact: true })
    await banner.waitFor()
    check('cookie-banner-centered', await banner.evaluate(element => {
      const box = element.getBoundingClientRect()
      const content = document.body.getBoundingClientRect()
      return Math.abs((box.left - content.left) - (content.right - box.right)) < 2 && box.bottom <= innerHeight
    }))
    await page.locator('footer').getByRole('link', { name: 'Справочник', exact: true }).focus()
    // macOS WebKit includes links in the tab order with Option+Tab.
    await page.keyboard.press(browser === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab')
    await page.waitForFunction(() => {
      const link = document.querySelector('.footer__bottom a')
      if (!link || link !== document.activeElement) return false
      const box = link.getBoundingClientRect()
      return link.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
    })
    check('cookie-banner-leaves-focused-footer-visible', true)
    await page.evaluate(() => window.scrollTo(0, 0))
    const opener = banner.getByRole('button', { name: 'Настроить cookie', exact: true })
    await opener.focus(); await page.keyboard.press('Enter')
    const cookie = page.getByRole('dialog', { name: 'Настройки cookie', exact: true })
    await cookie.waitFor()
    const cancel = cookie.getByRole('button', { name: 'Отмена', exact: true })
    const save = cookie.getByRole('button', { name: 'Сохранить', exact: true })
    const [bar, left, right] = await Promise.all([cookie.locator('.modal__actions').boundingBox(), cancel.boundingBox(), save.boundingBox()])
    check('cookie-dialog-actions-aligned', bar && left && right &&
      Math.abs(left.y - right.y) < 2 && Math.abs(left.width - right.width) < 2 &&
      Math.abs(left.x - bar.x) < 2 && Math.abs(right.x + right.width - bar.x - bar.width) < 2)
    for (const key of ['Tab', 'Shift+Tab']) for (let n = 0; n < 10; n++) { await page.keyboard.press(key); assert(await cookie.evaluate(e => e.contains(document.activeElement)), 'Cookie dialog lost keyboard focus') }
    await capture('cookie-dialog', page)
    await page.keyboard.press('Escape')
    await cookie.waitFor({ state: 'hidden' })
    check('cookie-dialog-restores-focus', await opener.evaluate(element => element === document.activeElement))
    await page.keyboard.press('Enter')
    await cancel.focus(); await page.keyboard.press('Enter')
    await cookie.waitFor({ state: 'hidden' })
    check('cookie-dialog-cancel-leaves-choice-open', await banner.isVisible() && await page.evaluate(() => localStorage.getItem('staffly-cookie-consent') === null))
    await banner.getByRole('link', { name: 'Политика cookie', exact: true }).focus(); await page.keyboard.press('Enter')
    await page.locator('main.legal-document').waitFor()
    check('policy-readable-before-consent', await page.getByRole('dialog').count() === 0 && await banner.count() === 0 && await page.evaluate(() => localStorage.getItem('staffly-cookie-consent') === null))
    await page.goto(origin + '/')
    await banner.waitFor()
    await opener.focus(); await page.keyboard.press('Enter')
    await save.focus(); await page.keyboard.press('Enter')
    await banner.waitFor({ state: 'hidden' })
    check('cookie-choice-releases-page', await page.evaluate(() => {
      const choice = JSON.parse(localStorage.getItem('staffly-cookie-consent') ?? '{}')
      return choice.necessary && !choice.analytics && !choice.advertising && !document.getElementById('root').inert
    }))
    const storedChoice = await page.evaluate(() => localStorage.getItem('staffly-cookie-consent'))
    const footerOpener = page.locator('footer').getByRole('button', { name: 'Настройки cookie', exact: true })
    await footerOpener.click()
    await cookie.getByRole('heading', { name: 'Настройки cookie', exact: true }).click()
    await capture('cookie-dialog-footer', page)
    await page.locator('.modal').click({ position: { x: 5, y: 5 } })
    await cookie.waitFor({ state: 'hidden' })
    check('footer-cookie-backdrop-dismisses-without-saving', await footerOpener.evaluate((button, choice) =>
      button === document.activeElement && !document.getElementById('root').inert && localStorage.getItem('staffly-cookie-consent') === choice, storedChoice))
    await page.locator('main:not(.route-loading):not(.app-loading)').waitFor()
    const broken = await page.locator('footer a').evaluateAll(links => links.filter(link => { const url = new URL(link.href); return url.origin === location.origin && url.pathname === '/' && url.hash && !document.getElementById(decodeURIComponent(url.hash.slice(1))) }).map(link => link.getAttribute('href')))
    check('footer-home-anchors', broken.length === 0)
    check('footer-links-use-plain-text', await page.locator('.footer__column :is(a, button), .footer__bottom a').evaluateAll(links => links.length > 0 && links.every(link =>
      Number(getComputedStyle(link).fontWeight) === 400 && ['none', 'normal'].includes(getComputedStyle(link, '::after').content),
    )))
    await inPageNavigation({ page, check })
    await publicNavigation({ page, origin, check, capture })
  } finally { page.off('request', record); await page.evaluate(() => localStorage.removeItem('staffly.interface-cookie-check')).catch(() => {}) }
}

async function inPageNavigation({ page, check }) {
  const link = page.getByRole('link', { name: 'Посмотреть возможности', exact: true })
  try {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    await link.focus()
    const sample = await link.evaluate(async link => {
      const section = document.getElementById('benefits')
      const start = scrollY
      const end = start + section.getBoundingClientRect().top - (parseFloat(getComputedStyle(section).scrollMarginTop) || 0)
      const positions = []
      const startTime = performance.now()
      link.click()
      while (performance.now() - startTime < 1300) {
        positions.push(await new Promise(resolve => requestAnimationFrame(() => resolve(scrollY))))
        if (Math.abs(scrollY - end) < 3) break
      }
      return { positions, start, end, focused: document.activeElement === section, hash: location.hash }
    })
    check('home-anchor-animates-and-preserves-target', sample.hash === '#benefits' && sample.focused &&
      sample.positions.filter(position => position > sample.start + 4 && position < sample.end - 4).length > 2 &&
      Math.abs(sample.positions.at(-1) - sample.end) < 3)
    await page.goBack()
    await link.waitFor()
    check('home-anchor-keeps-browser-history', await page.evaluate(() => location.hash === ''))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    await link.focus()
    check('home-anchor-respects-reduced-motion', await link.evaluate(link => {
      const target = document.getElementById('benefits')
      const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0
      link.click()
      return Math.abs(target.getBoundingClientRect().top - margin) < 3 && document.activeElement === target
    }))
    await page.goBack()
    await page.waitForLoadState('networkidle')
  } finally { await page.emulateMedia({ reducedMotion: 'reduce' }) }
}

async function publicNavigation({ page, origin, check, capture }) {
  let revision = 1
  const bodies = { home: '## О сервисе\n\nОпубликованная главная.', contacts: 'Связь с владельцем: [справочник](/guide).', 'legal:privacy': '## Новые условия\n\nПолитика опубликована.', 'legal:offer': '## Новые условия\n\nОферта опубликована.', 'guide:profile': '## Новая инструкция\n\n[Контакты](/contacts)', 'guide:navigation-check': '## Начало {#start}\n\n[Главная](/#benefits)' }
  const item = key => ({ key, kind: key.split(':')[0], title: `Публикация ${key} · ${revision}`, body: bodies[key], metadata: { category: 'account', audience: 'everyone', summary: `Описание ${key} · ${revision}` }, revision, effective_at: '2026-11-10T00:00:00Z', published_at: '2026-11-10T00:00:00Z' })
  const mock = async route => {
    const path = new URL(route.request().url()).pathname
    const key = decodeURIComponent(path.slice('/api/public/content/'.length))
    await route.fulfill({ json: path === '/api/public/content' ? { items: Object.keys(bodies).filter(k => k.startsWith('guide:')).map(item) } : bodies[key] ? item(key) : null })
  }
  await page.route('**/api/public/content**', mock)
  const headerAppearance = async () => {
    const header = page.locator('.site-header')
    await header.getByRole('link', { name: 'Регистрация', exact: true }).waitFor()
    return header.evaluate(element => {
      const inner = element.querySelector('.site-header__inner')
      const logo = element.querySelector('.site-header__brand img')
      const controls = element.querySelector('.site-header__actions')
      return [getComputedStyle(element).backgroundColor, inner.clientHeight, inner.clientWidth, logo.clientWidth, getComputedStyle(controls).gap]
    })
  }
  try {
    await page.goto(origin + '/#benefits')
    await page.waitForLoadState('networkidle')
    await page.reload()
    await page.getByRole('heading', { name: 'Публикация home · 1', exact: true }).waitFor()
    const homeHeader = await headerAppearance()
    for (const id of ['about', 'benefits', 'pricing']) await page.locator('#' + id).waitFor({ state: 'attached' })
    check('published-home-keeps-footer-anchors', true)
    await page.locator('footer').getByRole('link', { name: 'Контакты и реквизиты', exact: true }).click()
    await page.getByRole('heading', { name: 'Публикация contacts · 1', exact: true }).waitFor()
    await page.waitForFunction(() => document.title === 'Публикация contacts · 1 — Staffly')
    check('published-contacts-metadata', await page.locator('meta[name="description"]').getAttribute('content') === 'Описание contacts · 1')
    await capture('published-contacts', page)
    for (const [path, ids] of [['/privacy-policy', ['cookies', 'contacts']], ['/offer', ['payment', 'details']]]) {
      for (const id of ids) {
        await page.goto(origin + path + '#' + id)
        await page.getByText('Новые условия', { exact: true }).waitFor()
        await page.locator('#' + id).waitFor({ state: 'attached' })
      }
    }
    check('published-documents-keep-legacy-anchors', true)
    await page.goto(origin + '/guide/profile')
    await page.getByRole('heading', { name: 'Публикация guide:profile · 1', exact: true }).waitFor()
    assert.deepEqual(await headerAppearance(), homeHeader, 'The guide header uses the same public styling as the home page')
    check('shared-public-guide-header', true)
    await page.getByRole('link', { name: 'Контакты', exact: true }).click()
    await page.getByRole('heading', { name: 'Публикация contacts · 1', exact: true }).waitFor()
    check('published-article-links-to-contacts', new URL(page.url()).pathname === '/contacts')
    await page.goto(origin + '/guide/navigation-check#start')
    await page.locator('#start').waitFor()
    await page.waitForFunction(() => document.title === 'Публикация guide:navigation-check · 1 — Staffly')
    revision = 2
    await page.reload()
    await page.getByRole('heading', { name: 'Публикация guide:navigation-check · 2', exact: true }).waitFor()
    await page.waitForFunction(() => document.title === 'Публикация guide:navigation-check · 2 — Staffly')
    check('publication-update-keeps-direct-url-and-metadata', await page.locator('#start').count() === 1 && (await page.locator('link[rel="canonical"]').getAttribute('href')).endsWith('/guide/navigation-check'))
    await page.getByRole('link', { name: 'Главная', exact: true }).click()
    await page.getByRole('heading', { name: 'Публикация home · 2', exact: true }).waitFor()
    await page.locator('#benefits').waitFor({ state: 'attached' })
    await page.locator('footer').getByRole('link', { name: 'Справочник', exact: true }).click()
    await page.getByRole('link', { name: /Начало работы/ }).first().click()
    await page.getByRole('heading', { name: 'Публикация guide:navigation-check · 2', exact: true }).waitFor()
    check('public-navigation-after-publication-update', true)
  } finally { await page.unroute('**/api/public/content**', mock) }
}
