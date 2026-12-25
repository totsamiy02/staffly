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

  await check('daily: viewing another point’s request preserves the workspace and document creation scope', async () => {
    const { org, people } = fixture
    const base = origin + '/app/organizations/' + org.id
    const other = await prisma.organizationLocation.findFirstOrThrow({
      where: { organizationId: org.id, id: { not: org.locationId } },
    })
    await prisma.locationMember.create({ data: { organizationId: org.id, locationId: other.id, memberId: people[0].id } })
    const type = await prisma.requestType.findFirstOrThrow({ where: { organizationId: org.id, systemCode: 'OTHER' } })
    const request = await prisma.organizationRequest.create({ data: {
      organizationId: org.id, locationId: other.id, createdByMemberId: people[0].id, requestTypeId: type.id,
      typeNameSnapshot: type.name, systemCodeSnapshot: 'OTHER', status: 'PENDING', comment: 'Заявка из другой точки',
      dueAt: new Date(Date.now() - 86_400_000),
    } })
    await page.goto(base + '/requests?tab=incoming&pointId=all&location=' + org.locationId)
    await expect(page.locator('.request-list-area')).toContainText('Все точки')
    const row = page.locator('.request-row').filter({ has: page.getByTitle(other.name, { exact: true }) })
    await row.locator('.staffly-action-surface__open').click()
    const detail = page.getByRole('dialog', { name: 'Заявка', exact: true })
    await expect(detail).toContainText(request.comment)
    await expect(detail).toContainText(other.name)
    await expect(detail.getByRole('button', { name: 'Рассмотреть заявку', exact: true })).toBeVisible()
    await expect.poll(() => new URL(page.url()).searchParams.get('location')).toBe(org.locationId)
    await detail.getByRole('button', { name: 'Закрыть', exact: true }).click()
    await expect(detail).toBeHidden()
    await expect.poll(() => new URL(page.url()).searchParams.get('location')).toBe(org.locationId)

    const workingPoint = page.locator('.workspace-sidebar .location-switcher :is(.location-choice[aria-pressed=true], .location-switcher__trigger)')
    const workingPointName = /^Центральное подразделение/
    await page.goto(base + `?location=${org.locationId}&dashboardPoint=${other.id}`)
    const dashboardLink = page.locator(`.attention-row__action[href*="request=${request.id}"]`)
    await dashboardLink.click()
    await expect(detail).toContainText(request.comment)
    await page.goBack()
    await expect(dashboardLink).toBeVisible()
    await expect(workingPoint).toHaveAttribute('title', workingPointName)

    const notice = await prisma.accountNotification.create({ data: {
      userId: fixture.owner.id, organizationId: org.id, requestId: request.id,
      type: 'REQUEST_CREATED', title: 'Заявка другой точки к рассмотрению', message: other.name,
    } })
    await page.goto(origin + '/app')
    await page.getByRole('button', { name: /^Уведомления/ }).click()
    await page.getByRole('link', { name: notice.title, exact: true }).click()
    await expect(detail).toContainText(request.comment)
    await detail.getByRole('button', { name: 'Закрыть', exact: true }).click()
    await expect(detail).toBeHidden()
    await expect(workingPoint).toHaveAttribute('title', workingPointName)

    const employee = await browser.newContext(contextOptions)
    try {
      await addBrowserSession(employee, origin, people[1].userId)
      const tab = await employee.newPage()
      const endpoint = `/api/organizations/${org.id}/requests/${request.id}`
      const result = tab.waitForResponse(response => new URL(response.url()).pathname === endpoint)
      await tab.goto(base + '/requests?tab=mine&request=' + request.id + '&location=' + org.locationId)
      assert.equal((await result).status(), 404)
      await expect(tab.getByRole('dialog', { name: 'Заявка', exact: true })).toContainText('Не удалось открыть заявку')
      await expect(tab.getByText(request.comment, { exact: true })).toHaveCount(0)
    } finally { await employee.close() }

    const parent = await prisma.documentFolder.create({ data: {
      organizationId: org.id, locationId: other.id, name: 'Папка с ограниченным доступом', visibility: 'ADMINS',
    } })
    for (const { query, expectedPoint, count } of [
      { query: `pointId=all&location=${other.id}`, expectedPoint: other.name, count: 2 },
      { query: `pointId=${org.locationId}&location=${other.id}`, expectedPoint: 'Центральное подразделение', count: people.length + 1 },
      { query: `pointId=all&location=${org.locationId}&folder=${parent.id}`, expectedPoint: other.name, count: 1 },
    ]) {
      await page.goto(base + '/documents?' + query)
      if (query.includes('folder=')) await expect(page.locator('.document-breadcrumbs')).toContainText(parent.name)
      for (const [label, pointLabel, previewLabel] of [
        ['Создать папку', 'Точка папки', 'Доступ к папке'],
        ['Загрузить документ', 'Точка документа', 'Доступ к документу'],
      ]) {
        await page.getByRole('button', { name: label, exact: true }).click()
        const dialog = page.getByRole('dialog', { name: label, exact: true })
        await expect(dialog.getByRole('combobox', { name: pointLabel, exact: true })).toContainText(expectedPoint)
        const preview = dialog.locator('.document-audience-preview summary')
        await expect(preview).toContainText(previewLabel)
        await expect(preview).toContainText(`С доступом: ${count}`)
        await dialog.getByRole('button', { name: 'Отмена', exact: true }).click()
        await expect(dialog).toBeHidden()
      }
    }
  })

  await check('daily: invitation methods use the selected point and show each active code once', async () => {
    const { org } = fixture
    const main = await prisma.organizationLocation.update({ where: { id: org.locationId }, data: { color: 'cyan' } })
    const other = await prisma.organizationLocation.findFirstOrThrow({ where: { organizationId: org.id, id: { not: main.id } } })
    await prisma.organizationLocation.update({ where: { id: other.id }, data: { color: '#8052ab' } })
    await page.goto(`${origin}/app/organizations/${org.id}/employees?location=${main.id}`)
    await page.getByRole('button', { name: 'Пригласить сотрудника', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Пригласить сотрудника', exact: true })
    const points = dialog.getByRole('group', { name: 'Точка приглашения', exact: true })
    const mainRadio = points.getByRole('radio', { name: main.name, exact: true })
    const otherRadio = points.getByRole('radio', { name: other.name, exact: true })
    await expect(mainRadio).toBeChecked()
    await expect(points.locator('label[data-tone="cyan"]').getByRole('radio')).toBeChecked()
    await expect(points.locator('label[data-tone="#8052ab"]').getByRole('radio')).toHaveAccessibleName(other.name)
    await expect(points.locator('select')).toHaveCount(0)
    await expect(dialog.getByRole('checkbox')).toHaveCount(0)
    await expect(dialog.getByRole('link', { name: 'Обработка данных сотрудников' })).toHaveAttribute('href', '/privacy-policy#employees')
    await dialog.screenshot({ path: path.join(output, `${name}-${viewport}-invite-email.png`) })

    await mainRadio.press('ArrowDown')
    await expect(otherRadio).toBeChecked()
    const email = `invite-${randomUUID()}@example.test`
    await dialog.getByRole('textbox', { name: 'Электронная почта', exact: true }).fill(email)
    const endpoint = `/api/organizations/${org.id}/invitations`
    const [sent] = await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === endpoint + '/email' && response.request().method() === 'POST'),
      dialog.getByRole('button', { name: 'Отправить приглашение', exact: true }).click(),
    ])
    assert.equal(sent.status(), 201)
    assert.equal(new URL(sent.url()).searchParams.get('locationId'), other.id)
    const emailed = await prisma.organizationInvite.findFirstOrThrow({ where: { organizationId: org.id, invitedEmail: email } })
    assert.equal(emailed.locationId, other.id)

    const emailTab = dialog.getByRole('tab', { name: 'По почте', exact: true })
    await emailTab.press('ArrowRight')
    await expect(dialog.getByRole('tab', { name: 'По коду', exact: true })).toBeFocused()
    const [created] = await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === endpoint + '/code' && response.request().method() === 'POST'),
      dialog.getByRole('button', { name: 'Создать код', exact: true }).click(),
    ])
    assert.equal(created.status(), 201)
    const { code, invitationId } = await created.json()
    assert.equal(new URL(created.url()).searchParams.get('locationId'), other.id)
    const shownCode = dialog.getByText(code, { exact: true })
    await expect(shownCode).toHaveCount(1)
    await expect(shownCode).toBeVisible()
    assert(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1))
    await expect(dialog.getByText('Другие приглашения')).toBeVisible()
    await dialog.screenshot({ path: path.join(output, `${name}-${viewport}-invite-code.png`) })
    if (name === 'chrome') {
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
      await dialog.getByRole('button', { name: 'Скопировать код', exact: true }).click()
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), code)
    }

    await otherRadio.press('ArrowUp')
    await expect(mainRadio).toBeChecked()
    await expect(shownCode).toHaveCount(0)
    await expect(dialog.getByRole('button', { name: 'Создать код', exact: true })).toBeEnabled()
    await mainRadio.press('ArrowDown')
    await expect(shownCode).toBeVisible()
    const [revoked] = await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === endpoint + '/' + invitationId && response.request().method() === 'DELETE'),
      dialog.getByRole('button', { name: 'Отозвать код', exact: true }).click(),
    ])
    assert.equal(revoked.status(), 204)
    assert.equal(new URL(revoked.url()).searchParams.get('locationId'), other.id)
    assert.ok((await prisma.organizationInvite.findUniqueOrThrow({ where: { id: invitationId } })).revokedAt)
    await expect(shownCode).toHaveCount(0)
    await expect(dialog.getByRole('button', { name: 'Создать код', exact: true })).toBeEnabled()
    await dialog.getByRole('button', { name: 'Закрыть', exact: true }).click()
    await expect.poll(() => new URL(page.url()).searchParams.get('location')).toBe(main.id)
  })

  await check('daily: request creation stays in the heading with or without requests', async () => {
    const { org, member } = fixture
    const route = `${origin}/app/organizations/${org.id}/requests?location=${org.locationId}`
    await page.goto(route + '&tab=mine')
    await expect(page.getByRole('heading', { name: 'У вас пока нет заявок', exact: true })).toBeVisible()
    const create = page.getByRole('button', { name: 'Создать заявку', exact: true })
    const heading = page.locator('.requests-workspace > .workspace-page-heading')
    await expect(create).toHaveCount(1)
    await expect(heading.getByRole('button', { name: 'Создать заявку', exact: true })).toBeVisible()
    if (viewport === 'desktop') {
      const bounds = await create.boundingBox()
      const title = await heading.getByRole('heading', { name: 'Заявки', exact: true }).boundingBox()
      assert(bounds.x > title.x + title.width && bounds.y <= title.y + title.height)
    }
    await page.screenshot({ path: path.join(output, `${name}-${viewport}-requests-empty.png`) })
    await create.click()
    const chooser = page.locator('.request-type-choice-dialog')
    await expect(chooser).toBeVisible()
    await chooser.getByRole('button', { name: 'Закрыть', exact: true }).click()
    await expect(chooser).toBeHidden()

    const type = await prisma.requestType.findFirstOrThrow({ where: { organizationId: org.id, systemCode: 'OTHER' } })
    await prisma.organizationRequest.create({ data: {
      organizationId: org.id, locationId: org.locationId, createdByMemberId: member.id,
      requestTypeId: type.id, typeNameSnapshot: type.name, systemCodeSnapshot: 'OTHER', status: 'PENDING',
    } })
    await page.reload()
    await expect(page.locator('.request-row')).toHaveCount(1)
    await expect(heading.getByRole('button', { name: 'Создать заявку', exact: true })).toBeVisible()
    await expect(create).toHaveCount(1)
  })

  await check('daily: cancelled shift history fits both widths and keeps the reason visible', async () => {
    const { org, member, people } = fixture
    const reasons = ['Отменили по просьбе сотрудника', 'Перенесли обслуживание оборудования на другой день']
    const cancellations = ['2031-02-11T08:03:00.000Z', '2031-02-12T08:03:00.000Z']
    await prisma.workShift.createMany({ data: reasons.map((cancellationReason, index) => ({
      organizationId: org.id,
      locationId: org.locationId,
      memberId: people[index].id,
      createdByMemberId: member.id,
      cancelledByMemberId: member.id,
      scheduledStartAt: new Date('2031-02-14T06:00:00Z'),
      scheduledEndAt: new Date('2031-02-14T14:00:00Z'),
      status: 'CANCELLED',
      cancelledAt: new Date(cancellations[index]),
      cancellationReason,
    })) })
    await page.goto(`${origin}/app/organizations/${org.id}/schedule/history?location=${org.locationId}`)
    const rows = page.locator('.schedule-history-list > .staffly-action-surface')
    await expect(rows.locator('.schedule-history-reason')).toHaveText([...reasons].reverse())
    await expect(page.locator('.schedule-history-count')).toContainText('Отменённых смен: 2')
    for (const [index, row] of (await rows.all()).entries()) {
      await expect(row.locator('.schedule-history-reason')).toBeVisible()
      await expect(row.locator('time')).toBeVisible()
      await expect(row.locator('time')).toHaveAttribute('datetime', cancellations[1 - index])
    }
    const layout = await rows.first().evaluate(row => {
      const bounds = row.getBoundingClientRect()
      const reason = row.querySelector('.schedule-history-reason').getBoundingClientRect()
      const cancelled = row.querySelector('.schedule-history-cancelled').getBoundingClientRect()
      return {
        overflow: row.scrollWidth > row.clientWidth + 1,
        rightPadding: bounds.right - cancelled.right,
        sameRow: cancelled.top < reason.bottom && reason.top < cancelled.bottom,
      }
    })
    assert.equal(layout.overflow, false)
    if (viewport === 'desktop') {
      assert.equal(layout.sameRow, true)
      assert(layout.rightPadding <= 18)
    } else {
      assert.equal(layout.sameRow, false)
    }
    await page.screenshot({ path: path.join(output, `${name}-${viewport}-shift-history.png`) })
    await page.getByRole('combobox', { name: 'Порядок отмены', exact: true }).click()
    await page.getByRole('option', { name: 'Сначала старые отмены', exact: true }).click()
    await expect(rows.locator('.schedule-history-reason')).toHaveText(reasons)
    await rows.first().getByRole('button', { name: /^Открыть отменённую смену/ }).click()
    const details = page.getByRole('dialog', { name: /^История смены/ })
    await expect(details).toBeVisible()
    await details.getByRole('button', { name: 'Закрыть расписание дня', exact: true }).click()
    await expect(details).toBeHidden()
  })

  await check('daily: event calendar describes the selected day and clears the filter', async () => {
    const { org, event } = fixture
    const localDate = date => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(date)
    const label = date => new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'long', year: 'numeric' }).format(date)
    const today = new Date()
    const eventDate = new Date(+today - 86_400_000)
    const emptyDate = new Date(+eventDate - 86_400_000)
    await prisma.organizationEvent.update({ where: { id: event.id }, data: { startAt: eventDate } })
    const params = new URLSearchParams({ location: org.locationId, month: localDate(eventDate).slice(0, 7), tab: 'past' })
    await page.goto(origin + `/app/organizations/${org.id}/events?${params}`)
    const calendar = page.locator('.events-calendar')
    const selected = calendar.getByRole('button', { name: label(eventDate) + ', есть события', exact: true })
    const filter = page.locator('.events-day-filter')
    await selected.click()
    await expect(selected).toHaveAttribute('aria-pressed', 'true')
    await expect(filter).toContainText('Событий: 1')
    await expect(filter).toContainText(event.title)
    await filter.getByRole('button', { name: /Все даты/ }).click()
    await expect(selected).toHaveAttribute('aria-pressed', 'false')
    await expect(filter).toHaveCount(0)
    await calendar.getByRole('button', { name: label(emptyDate), exact: true }).click()
    await expect(filter).toContainText('Событий: 0')
    await expect(page.getByText('По выбранным условиям событий нет', { exact: true })).toBeVisible()
    await calendar.getByRole('button', { name: 'Следующий месяц', exact: true }).click()
    await expect(filter).toHaveCount(0)
    await page.getByRole('button', { name: 'Предстоящие', exact: true }).click()
    await expect(calendar).toContainText('Выберите день, чтобы посмотреть события.')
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
