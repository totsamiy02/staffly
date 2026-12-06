import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { assertResponseStatus } from '../support/response-status.mjs'
import { addBrowserSession } from './fixtures.ts'

const exact = name => ({ name, exact: true })
const button = (scope, name) => scope.getByRole('button', exact(name))

export async function checkEventAudiences({ browser, page, origin, fixture, points, prisma, check, expect, result, output, name, viewport }) {
  const { org, people } = fixture
  const [mainPoint, otherPoint] = points
  const base = `${origin}/app/organizations/${org.id}/events`
  const endpoint = `/api/organizations/${org.id}/events`
  const { addDays, zonedDateAndTime } = await import('../../src/app/schedule/date-utils.ts')
  const form = page.getByRole('dialog', exact('Новое событие'))
  const publish = button(form, 'Опубликовать событие')
  const opening = async title => {
    await page.goto(`${base}?location=${mainPoint.id}`)
    await button(page, 'Создать событие').first().click()
    await form.getByRole('textbox', { name: /^Название/ }).fill(title)
  }
  const chooseAudience = async name => {
    await form.getByRole('combobox', exact('Выбор получателей')).click()
    await page.getByRole('option', exact(name)).click()
  }
  const submit = async () => {
    const [response] = await Promise.all([
      page.waitForResponse(item => item.request().method() === 'POST' && new URL(item.url()).pathname === endpoint),
      publish.click(),
    ])
    await assertResponseStatus(response, 201)
    const { event } = await response.json()
    return prisma.organizationEvent.findUniqueOrThrow({ where: { id: event.id }, include: { locations: true, recipients: true } })
  }
  const record = async label => {
    const file = `${name}-${viewport}-event-audience-${label}.png`
    await page.screenshot({ path: path.join(output, file), animations: 'disabled' })
    result.screenshots.push(file)
  }

  await check('event-audience: shared important event with end time, meeting link and role audience', async () => {
    const admin = people[7]
    await prisma.locationMember.update({ where: { locationId_memberId: { locationId: mainPoint.id, memberId: admin.id } }, data: { role: 'ADMIN' } })
    const title = 'Общий инструктаж руководителей'
    await opening(title)
    const fields = [
      ['Описание и повестка', 'Обсудить расписание и инструктаж.'],
      ['Тип события', 'Обучение'], ['Место', 'Пространство команды'], ['Ссылка на встречу', 'https://meeting.example.test/training'],
    ]
    for (const [label, value] of fields) await form.getByRole('textbox', exact(label)).fill(value)
    const date = addDays(zonedDateAndTime(new Date().toISOString(), mainPoint.timezone).date, 3)
    await form.getByRole('button', { name: /^Дата начала/ }).click()
    const calendar = page.getByRole('dialog', exact('Выбор даты'))
    await expect(calendar).toBeVisible()
    const day = calendar.locator(`[data-date="${date}"]`)
    if (!(await day.count())) await button(calendar, 'Следующий месяц').click()
    await day.click()
    await form.getByRole('textbox', { name: /^Время начала/ }).fill('15:00')
    await form.getByRole('checkbox', exact('Указать окончание')).check()
    await form.getByRole('textbox', { name: /^Время окончания/ }).fill('16:30')
    await form.getByRole('checkbox', { name: /^Важное событие/ }).check()
    await button(form, 'Вся организация').click()
    await chooseAudience('По роли в точке')
    await publish.click()
    await expect(form.getByRole('alert')).toHaveText('Выберите роль получателей.')
    await form.getByRole('checkbox', exact('Администратор')).check()
    const saved = await submit()
    assert.equal(saved.shared, true)
    assert.equal(saved.important, true)
    assert.equal(saved.audienceMode, 'ROLES')
    assert.equal(saved.locations.length, 0)
    assert(saved.recipients.some(item => item.memberId === admin.id))
    assert(!saved.recipients.some(item => item.memberId === people[8].id))
    assert.equal((saved.endAt - saved.startAt) / 60000, 90)
    const detail = page.getByRole('dialog', exact(title))
    await expect(detail.getByRole('link', exact('Открыть ссылку на встречу'))).toHaveAttribute('href', 'https://meeting.example.test/training')
    await detail.locator('summary').filter({ hasText: 'История события' }).click()
    await expect(detail.getByText('Создано', { exact: true })).toBeVisible()
    await record('shared-role')
  })

  await check('event-audience: changing points clears recipients and only the selected employee sees the published event', async () => {
    const makeMember = async firstName => {
      const user = await prisma.user.create({ data: {
        email: `${randomUUID()}@example.test`, firstName, lastName: 'Учебный', emailVerifiedAt: new Date(), passwordHash: fixture.owner.passwordHash,
      } })
      const member = await prisma.organizationMember.create({ data: { organizationId: org.id, userId: user.id } })
      await prisma.locationMember.create({ data: { organizationId: org.id, locationId: otherPoint.id, memberId: member.id } })
      return member
    }
    const included = await makeMember('Виктор')
    const excluded = await makeMember('Роман')
    const title = 'Встреча только с выбранным участником'
    await opening(title)
    await chooseAudience('Конкретные сотрудники')
    await form.getByRole('textbox', exact('Поиск получателей')).fill('Тестовый 08')
    const initial = form.getByRole('checkbox', { name: /Выбрать: Тестовый 08/ })
    await initial.check()
    await form.getByRole('checkbox', exact(otherPoint.name)).check()
    await form.getByRole('checkbox', exact(mainPoint.name)).uncheck()
    await publish.click()
    await expect(form.getByRole('alert')).toHaveText('Выберите сотрудников.')
    await form.getByRole('textbox', exact('Поиск получателей')).fill('Виктор')
    await form.getByRole('checkbox', { name: /Выбрать: .*Виктор/ }).check()
    const saved = await submit()
    assert.equal(saved.audienceMode, 'SELECTED')
    assert.deepEqual(saved.locations.map(item => item.locationId), [otherPoint.id])
    assert.deepEqual(saved.recipients.map(item => item.memberId), [included.id])
    for (const [member, visible] of [[included, true], [excluded, false]]) {
      const context = await browser.newContext({ viewport: page.viewportSize(), reducedMotion: 'reduce', locale: 'ru-RU' })
      try {
        await context.addInitScript(() => localStorage.setItem('staffly-cookie-consent', 'necessary'))
        await addBrowserSession(context, origin, member.userId)
        const viewer = await context.newPage()
        viewer.on('pageerror', error => result.errors.push({ browser: name, viewport, scenario: 'event-audience', message: error.message }))
        await viewer.goto(`${base}?location=${otherPoint.id}`)
        const savedEvent = viewer.locator('.event-row').filter({ hasText: title })
        if (visible) {
          await expect(savedEvent).toBeVisible()
          await savedEvent.click()
          await expect(viewer.getByRole('dialog', exact(title))).toBeVisible()
        } else {
          await expect(viewer.getByRole('heading', exact('События'))).toBeVisible()
          const [response] = await Promise.all([
            viewer.waitForResponse(item => item.request().method() === 'GET' && new URL(item.url()).pathname === `${endpoint}/${saved.id}`),
            viewer.goto(`${base}?location=${otherPoint.id}&event=${saved.id}`),
          ])
          assert.equal(response.status(), 404)
          await expect(savedEvent).toHaveCount(0)
          await expect(viewer.getByRole('dialog', exact(title))).toHaveCount(0)
        }
      } finally { await context.close() }
    }
  })
}
