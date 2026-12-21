import { hash } from 'argon2'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import path from 'node:path'

export async function checkDailyUse({ browser, contextOptions, page, origin, fixture, prisma, check, expect, result, name, viewport, output, addBrowserSession }) {
  await check('daily: new account, compact keyboard viewport and draft recovery', async () => {
    const user = await prisma.user.create({ data: {
      passwordHash: await hash(randomUUID()), email: randomUUID() + '@example.test', firstName: 'Новый', lastName: 'Сотрудник', emailVerifiedAt: new Date(),
    } })
    const fresh = await browser.newContext(contextOptions)
    try {
      await fresh.addInitScript(() => localStorage.setItem('staffly-cookie-consent', 'necessary'))
      await addBrowserSession(fresh, origin, user.id)
      const tab = await fresh.newPage()
      await tab.goto(origin + '/app')
      await expect(tab.locator('.organizations-empty')).toBeVisible()
      await expect(tab.locator('.organization-card')).toHaveCount(0)
      await tab.locator('.organizations-page__heading a[href="/app/organizations/new"]').click()
      const title = tab.getByPlaceholder('Название', { exact: true })
      const draft = 'Мастерская ' + randomUUID()
      await title.fill(draft)
      const { width, height } = tab.viewportSize()
      if (width <= 480) await tab.setViewportSize({ width, height: 370 })
      const industry = tab.getByPlaceholder('Например, общественное питание')
      await industry.click()
      await industry.fill('Кафе')
      await expect(industry).toBeInViewport()
      assert(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await tab.setViewportSize({ width, height })
      await expect.poll(() => tab.evaluate(value => JSON.stringify(sessionStorage).includes(value), draft)).toBe(true)
      await tab.reload()
      await tab.getByRole('button', { name: 'Восстановить', exact: true }).click()
      await expect(title).toHaveValue(draft)
      await expect(industry).toHaveValue('Кафе')
      const file = name + '-' + viewport + '-draft.png'
      await tab.screenshot({path: path.join(output, file)})
      result.screenshots.push(file)

      // An explicitly revoked session must not expose the restored draft on a shared device.
      await prisma.authSession.updateMany({ where: { userId: user.id }, data: { revokedAt: new Date() } })
      await tab.reload()
      await expect(tab.getByRole('button', { name: 'Войти', exact: true })).toBeVisible()
      await expect(title).toHaveCount(0)
      assert.equal(await tab.evaluate(value => JSON.stringify(sessionStorage).includes(value), draft), false)
    } catch (error) {
      await fresh.pages()[0]?.screenshot({path: path.join(output, viewport + '-fresh-failure.png')})
      throw error
    } finally { await fresh.close() }
  })

  if (page.viewportSize().width >= 1101) await check('daily: first sidebar collapse and frame timings', async () => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    try {
      const samples = []
      for (let i = 0; i < 6; i++) {
        const button = page.getByRole('button', { name: i % 2 ? 'Развернуть меню' : 'Свернуть меню', exact: true })
        const sample = await button.evaluate(async trigger => {
          const start = performance.now()
          trigger.click()
          const times = []
          const widths = new Set()
          do {
            await new Promise(resolve => requestAnimationFrame(resolve))
            times.push(performance.now())
            widths.add(document.querySelector('.workspace-content').offsetWidth)
          } while (times.at(-1) - start < 300)
          return { firstFrameMs: Math.round(times[0]-start), frames: times.length,
            maxGapMs: Math.round(Math.max(...times.slice(1).map((t,j) => t-times[j]), 0)), widths: [...widths] }
        })
        samples.push(sample)
        assert.equal(sample.widths.length, 1)
      }
      result.sidebarFrames = samples
    } finally { await page.emulateMedia({ reducedMotion: 'reduce' }) }
  })

  await check('daily: two tabs reconcile unread counts after a bulk read', async () => {
    const organizationId = fixture.org.id
    const userId = fixture.owner.id
    const title = 'Изменение ' + randomUUID()
    const notice = await prisma.accountNotification.create({ data: {
      organizationId, userId, type: 'ROLE_CHANGED', title, message: 'Изменена роль',
    } })
    const other = await prisma.accountNotification.create({ data: {
      organizationId, userId, type: 'REQUEST_CREATED', title: 'Отдельная заявка', message: 'Новая заявка',
    } })
    const sibling = await page.context().newPage()
    const bell = tab => tab.locator('button.topbar-icon-button[aria-label^="Уведомления"]')
    try {
      await sibling.goto(page.url())
      await page.reload()
      for (const tab of [page, sibling]) await expect(bell(tab)).toHaveAttribute('aria-label', /требуют внимания/)
      await page.bringToFront()
      await bell(page).click()
      const preview = page.locator('.topbar-popover--notifications')
      await expect(preview.getByText(title, { exact: true })).toHaveCount(1)
      await preview.getByRole('button', {name:'Все уведомления'}).click()
      const history = page.locator('.notification-panel')
      await history.locator('.staffly-select').first().locator('button').first().click()
      await page.getByRole('option', {name:'Доступ', exact:true}).click()
      await expect(history.getByText(title, {exact:true})).toHaveCount(1)
      await expect(history.getByText(other.title, {exact:true})).toHaveCount(0)
      const [response] = await Promise.all([
        page.waitForResponse(r => r.url().endsWith('/notifications/read-all') && r.request().method() === 'POST'),
        history.getByRole('button', {name:'Прочитать все'}).click(),
      ])
      assert.equal(response.status(), 204)
      assert.equal(response.request().postDataJSON().locationId, fixture.org.locationId)
      assert.ok((await prisma.accountNotification.findUniqueOrThrow({where:{id:notice.id}})).readAt)
      assert.equal(response.request().postDataJSON().category, 'ROLE')
      assert.equal((await prisma.accountNotification.findUniqueOrThrow({where:{id:other.id}})).readAt, null)
      await history.getByRole('button', {name:'Закрыть уведомления'}).click()
      await expect(history).toHaveCount(0)
      await expect(bell(page)).toHaveAttribute('aria-label', /требуют внимания/)
      await bell(page).click()
      await preview.getByRole('button', {name:'Прочитать все'}).click()
      await expect(bell(page)).toHaveAttribute('aria-label', 'Уведомления')
      await sibling.bringToFront()
      await expect(bell(sibling)).toHaveAttribute('aria-label', 'Уведомления', {timeout: 10000})
    } finally { await sibling.close() }
  })
}
