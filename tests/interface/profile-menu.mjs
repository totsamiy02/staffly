import { selectSection } from './section-navigation.mjs'
import assert from 'node:assert/strict'
import path from 'node:path'
import { expect } from 'playwright/test'
import { holdRequests } from './hold-requests.mjs'

// Start on the public page in a fresh context, before any workspace CSS loads.
// Then compare the same account controls across independently loaded routes.
export async function profileMenuScenarios({page,origin,fixture,browser,preset,results,output}) {
  const routes=[['home','/'],['guide','/guide'],['organizations','/app'],['settings','/app/settings'],['workspace',`/app/organizations/${fixture.org.id}`],['home-after-app','/']]
  let initial
  for(const [name,route]of routes){
    if(name==='home-after-app'){
      await page.getByRole('link',{name:'На главную Staffly',exact:true}).click()
      await expect(page).toHaveURL(origin+'/')
      await expect(page.locator('header.header')).toBeVisible()
      await expect(page.locator('.app-topbar')).toHaveCount(0)
    }
    else await page.goto(origin+route)
    await page.waitForFunction(()=>document.querySelector('main')&&!document.querySelector('.route-loading,.app-loading'))
    const trigger=page.getByRole('button',{name:'Открыть профиль',exact:true})
    await expect(trigger).toBeVisible({timeout:20000})
    await trigger.focus();await page.keyboard.press('Enter')
    const menu=page.getByRole('region',{name:'Профиль пользователя',exact:true})
    await expect(menu).toBeVisible()
    await expect(menu.getByText('ID пользователя',{exact:true})).toHaveCount(0)
    await expect(menu.locator('a[href="/privacy-policy"]')).toHaveCount(0)
    await expect(trigger.locator('.role-badge')).toHaveCount(0)
    await expect(menu.locator('.role-badge')).toHaveCount(0)
    await page.evaluate(()=>document.fonts.ready)
    const appearance=await page.locator('.profile-menu').evaluate(root=>{
      const parts={trigger:'.topbar-profile-trigger',avatar:'.topbar-profile-trigger .media-avatar',menu:'.topbar-popover--profile',preview:'.profile-preview__avatar',title:'.profile-preview strong',email:'.profile-preview>div>span',settings:'a[href="/app/settings"]',logout:'.profile-preview__logout'}
      const properties=['display','color','backgroundColor','fontFamily','fontSize','fontWeight','lineHeight','padding','border','borderRadius','boxShadow']
      const result=Object.fromEntries(Object.entries(parts).map(([key,selector])=>{
        const node=root.querySelector(selector),style=getComputedStyle(node)
        const values=Object.fromEntries(properties.map(property=>[property,style[property]]))
        if(['avatar','preview','menu'].includes(key))values.width=style.width
        if(['avatar','preview'].includes(key))values.height=style.height
        return[key,values]
      }))
      const glyph=getComputedStyle(root.querySelector('.profile-preview .member-profile-avatar__image')??root.querySelector('.profile-preview__avatar'))
      result.previewGlyph=Object.fromEntries(['color','fontFamily','fontSize','fontWeight','lineHeight'].map(property=>[property,glyph[property]]))
      return result
    })
    if(!initial)initial=appearance
    else assert.deepEqual(appearance,initial,`${browser}/${preset}/${name}: account menu styling must not depend on route or loaded workspace CSS`)
    const bounds=await menu.boundingBox(),viewport=page.viewportSize()
    assert(bounds&&bounds.x>=0&&bounds.x+bounds.width<=viewport.width+1,`${name}: account menu stays within viewport`)
    if(name==='workspace')await expect(menu.getByText('Мой профиль в организации',{exact:true})).toBeVisible()
    else await expect(menu.getByText('Мой профиль в организации',{exact:true})).toHaveCount(0)
    const file=`${browser}-${preset}-profile-menu-${name}.png`
    await menu.screenshot({path:path.join(output,file)});results.screenshots.push(file)
    await page.keyboard.press('Escape');await expect(menu).not.toBeVisible()
    await trigger.click();await expect(menu).toBeVisible();await page.mouse.click(5,200);await expect(menu).not.toBeVisible()
    if (name === 'workspace') {
      const sidebar = page.getByRole('complementary', { name: 'Навигация организации' })
      const organization = sidebar.getByRole('button', { name: 'Об организации: ' + fixture.org.name, exact: true })
      const badge = organization.locator('.workspace-organization-card__meta')
      const plan = badge.getByText('Бизнес · пробный', { exact: true })
      const role = badge.getByText('Владелец', { exact: true })
      await expect(role).toBeVisible()
      await expect(organization).toHaveAccessibleDescription(/Бизнес · пробный Владелец/)
      await expect(badge).toHaveCSS('background-image', /linear-gradient/)
      for (const label of [plan, role]) await expect(label).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
      const [badgeBounds, cardBounds] = await Promise.all([badge.boundingBox(), organization.boundingBox()])
      assert(badgeBounds && cardBounds && badgeBounds.width >= cardBounds.width - 24 && badgeBounds.width <= cardBounds.width
        && Math.abs(badgeBounds.x + badgeBounds.width / 2 - cardBounds.x - cardBounds.width / 2) < 1,
      'The combined badge spans the inner width and is centered in the organization card')
      const [planBounds, roleBounds] = await Promise.all([plan.boundingBox(), role.boundingBox()])
      assert(planBounds && roleBounds && roleBounds.x > planBounds.x + planBounds.width
        && Math.abs(planBounds.y + planBounds.height / 2 - roleBounds.y - roleBounds.height / 2) < 2,
      'The organization role appears to the right of the plan in the same row')

      const collapse = sidebar.getByRole('button', { name: 'Свернуть меню', exact: true })
      if (viewport.width > 1100) {
        const root = page.locator('html')
        const theme = await root.getAttribute('data-theme')
        const toggle = page.locator('.theme-toggle:visible').first()
        await toggle.click()
        await expect(root).toHaveAttribute('data-theme', theme === 'dark' ? 'light' : 'dark')
        await expect(root).not.toHaveClass(/theme-reveal/)
        await toggle.click()
        await expect(root).toHaveAttribute('data-theme', theme)
        await expect(root).not.toHaveClass(/theme-reveal/)
        const reduced = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
        await page.emulateMedia({ reducedMotion: 'no-preference' })
        await collapse.click()
        await page.locator('.workspace-content').evaluate(async main => {
          const width = main.offsetWidth
          await Promise.all(main.getAnimations().filter(a => a.id === 'sidebar-slide').map(a => a.finished))
          if (main.offsetWidth !== width) throw new Error('Sidebar animation resized workspace content')
        })
        await expect(role).toBeHidden()
        await expect(badge.locator('.plan-icon')).toBeVisible()
        const avatarBox = await organization.locator('.workspace-sidebar__organization-avatar').boundingBox()
        const compactBox = await organization.boundingBox()
        assert(avatarBox && compactBox && compactBox.height <= 84 &&
          Math.abs(avatarBox.x + avatarBox.width / 2 - compactBox.x - compactBox.width / 2) < 1,
        'Compact organization card centers the avatar without empty rows')
        await sidebar.screenshot({path: path.join(output, browser + '-' + preset + '-compact-sidebar.png')})
        await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' })
        await sidebar.getByRole('button', { name: 'Развернуть меню', exact: true }).click()
        await expect(role).toBeVisible()
      }

      if (viewport.width <= 760) {
        const mobileNav = sidebar.getByRole('navigation', { name: 'Разделы организации' })
        await expect(mobileNav.getByRole('link', { name: 'Расписание', exact: true })).toBeVisible()
        await expect(mobileNav.getByRole('link', { name: 'События', exact: true })).toBeHidden()
        await mobileNav.getByLabel('Ещё', { exact: true }).click()
      }
      await sidebar.getByRole('link', { name: 'События', exact: true }).click()
      const switcher = sidebar.locator('.location-switcher')
      const currentPoint = viewport.width <= 760
        ? switcher.locator('.location-switcher__label strong')
        : page.locator('.workspace-location-banner strong')
      await expect(currentPoint).toBeVisible()
      const switcherTrigger = switcher.locator('.location-switcher__trigger')
      if (await switcherTrigger.isVisible()) {
        await switcherTrigger.click()
        if (viewport.width <= 760) await expect(switcher.getByRole('searchbox')).toHaveCount(0)
      }
      const secondPoint = fixture.org.locations.find(point => point.name === 'Вторая точка')
      const nextOrganization = url => url.pathname === '/api/organizations/' + fixture.org.id
        && url.searchParams.get('locationId') === secondPoint.id
      const releasePoint = await holdRequests(page, nextOrganization)
      try {
        await switcher.getByRole('button', { name: /Вторая точка/ }).click()
        await expect(page).toHaveURL(url => url.searchParams.get('location') === secondPoint.id)
        await trigger.click()
        await expect(menu).toBeVisible()
      } finally {
        await releasePoint()
      }
      await expect(page.locator('.workspace-content .workspace-location-banner strong')).toHaveText(secondPoint.name)
      await expect(currentPoint).toHaveText(secondPoint.name)
      await expect(role).toBeVisible()
      await expect(menu).toBeVisible()
      await menu.getByRole('link', { name: /Настройки профиля/ }).click()
      await expect(page.getByRole('heading', { name: 'Профиль', level: 2, exact: true })).toBeVisible()
      await expect(page.locator('.profile-editor .role-badge')).toHaveCount(0)
      await page.getByRole('link', { name: 'Вернуться в организацию', exact: true }).click()
      await expect(page).toHaveURL(url => url.searchParams.get('location') === secondPoint.id)
      await expect(currentPoint).toHaveText(secondPoint.name)
      await expect(role).toBeVisible()
    }
    if (name === 'settings') {
      const tabs = page.getByRole('navigation', { name: 'Разделы настроек' })
      const heading = page.locator('.account-settings-section-heading')
      for (const section of ['Профиль', 'Безопасность', 'Уведомления', 'Мои данные']) {
        const tab = tabs.getByRole('button', { name: section, exact: true })
        await selectSection(page, 'Разделы настроек', section)
        await expect(tab).toHaveAttribute('aria-pressed', 'true')
        await expect(heading.getByRole('heading', { name: section, level: 2, exact: true })).toBeVisible()
      }
      const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Отправить обращение', exact: true }) })
      const kind = form.getByRole('combobox', { name: 'Что нужно сделать', exact: true })
      const comment = form.getByRole('textbox', { name: 'Комментарий', exact: true })
      await expect(comment).toHaveAccessibleDescription('Паспортные и медицинские данные указывать не нужно.')
      assert.equal(await comment.evaluate(element => getComputedStyle(element).borderRadius), await kind.evaluate(element => getComputedStyle(element).borderRadius))
      await kind.focus(); await page.keyboard.press('Enter')
      await page.getByRole('option', { name: 'Исправить данные', exact: true }).click()
      await comment.fill(`Проверка формы ${browser} ${preset}`)
      await form.getByRole('button', { name: 'Отправить обращение', exact: true }).click()
      await expect(page.getByRole('status').filter({ hasText: 'Обращение принято.' })).toBeVisible()
      const history = page.locator('.account-data-lifecycle__card').filter({ has: page.getByRole('heading', { name: 'Мои обращения', exact: true }) })
      await expect(history.getByText('Исправить данные', { exact: true }).first()).toBeVisible()
      const card = page.locator('.account-data-lifecycle__card').filter({ has: page.getByRole('heading', { name: 'Как хранятся данные', exact: true }) })
      const policy = card.getByRole('link', { name: 'Политика обработки данных', exact: true })
      await expect(policy).toHaveAttribute('href', '/privacy-policy')
      await expect(policy).toHaveCSS('font-weight', '600')
      await expect(policy).toHaveCSS('text-decoration-line', 'none')
      assert(['none', 'normal'].includes(await policy.evaluate(link => getComputedStyle(link, '::after').content)))
      const dataFile = `${browser}-${preset}-account-data-policy.png`
      await card.screenshot({ path: path.join(output, dataFile) })
      results.screenshots.push(dataFile)
      // The bundled policy is visible before its public reads complete.
      // Verify the live responses before the next scenario leaves the document.
      const policyEndpoints = ['/api/public/content/legal%3Aprivacy', '/api/public/legal-operator', '/api/public/service-notice']
      await Promise.all([
        ...policyEndpoints.map(async endpoint => {
          const request = await page.waitForEvent('requestfinished', request => request.method() === 'GET' && request.url() === origin + endpoint)
          const response = await request.response()
          assert(response?.ok(), `Expected a successful GET ${endpoint}`)
        }),
        policy.click(),
      ])
      await expect(page).toHaveURL(origin + '/privacy-policy')
      await expect(page.locator('main.legal-document')).toBeVisible()
    }
    results.checks.push({browser,preset,name:'shared-profile-menu-'+name,passed:true})
  }
}
