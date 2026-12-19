import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { assertResponseStatus } from '../support/response-status.mjs'
import { addBrowserSession } from './fixtures.ts'
import { holdRequests } from './hold-requests.mjs'

const exact = name => ({ name, exact: true })
const dayAfter = days => new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10)
const requestTypes = [
  ['OTHER', 'Другое'], ['VACATION', 'Отпуск'], ['DAY_OFF', 'Отгул'],
  ['SICK', 'Сообщить об отсутствии'], ['ABSENCE', 'Освобождение от работы'],
  ['SHIFT_PROPOSAL', 'Предложить смену'], ['SHIFT_CHANGE', 'Изменение смены'],
  ['STAFFING', 'Нужен сотрудник на подмену'],
]

export async function checkRequestSubmissions({ page, origin, fixture, prisma, check, expect, result, output, name, viewport }) {
  const { org, member } = fixture
  const locationId = org.locationId
  const endpoint = `/api/organizations/${org.id}/requests`
  await check('request-submit: archive filters keep actions visible and scroll only the fields', async () => {
    await page.goto(origin + '/app/organizations/' + org.id + '/requests?tab=history')
    await page.getByRole('button', { name: /^Фильтры/ }).click()
    const dialog = page.getByRole('dialog', exact('Фильтры'))
    const body = dialog.locator('.document-dialog__body')
    const done = dialog.getByRole('button', exact('Готово'))
    await expect(dialog.getByRole('combobox', exact('Статус'))).toBeVisible()
    await expect(done).toBeInViewport()
    const initial = page.viewportSize()
    const capture = async suffix => {
      const file = name + '-' + viewport + '-request-filters' + suffix + '.png'
      await page.screenshot({path: path.join(output, file), animations: 'disabled'})
      result.screenshots.push(file)
    }
    await capture('')
    for (const field of [
      dialog.getByRole('combobox', exact('Статус')),
      dialog.getByRole('combobox', exact('Сотрудник')),
      dialog.getByRole('button', exact('Период с')),
    ]) {
      await field.click()
      await expect(field).toHaveAttribute('aria-expanded', 'true')
      await field.click()
      await expect(field).toHaveAttribute('aria-expanded', 'false')
    }
    try {
      await page.setViewportSize({width: initial.width, height: 440})
      await expect.poll(() => body.evaluate(node => node.scrollHeight - node.clientHeight)).toBeGreaterThan(0)
      await body.evaluate(node => { node.scrollTop = node.scrollHeight })
      await expect.poll(() => body.evaluate(node => node.scrollTop)).toBeGreaterThan(0)
      await expect(done).toBeInViewport()
      await expect(dialog.getByRole('button', exact('Закрыть'))).toBeInViewport()
      assert(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1))
      await capture('-short')
    } finally {
      await page.setViewportSize(initial)
    }
    await done.click()
    await expect(dialog).toBeHidden()
  })
  const shiftDate = dayAfter(3)
  const futureShift = await prisma.workShift.create({ data: {
    organizationId: org.id, locationId, memberId: member.id, createdByMemberId: member.id,
    scheduledStartAt: new Date(`${shiftDate}T06:00:00Z`), scheduledEndAt: new Date(`${shiftDate}T14:00:00Z`),
  } })
  const date = async (control, date) => {
    await control.click()
    const calendar = page.getByRole('dialog', exact('Выбор даты'))
    const day = calendar.locator(`[data-date="${date}"]`)
    const next = calendar.getByRole('button', exact('Следующий месяц'))
    await expect(calendar).toBeVisible()
    for (let month = 0; month < 2 && !(await day.count()); month++) await next.click()
    await day.click()
  }
  const form = page.locator('.request-form-dialog')
  const dateButton = stem => form.getByRole('button', { name: new RegExp('^' + stem) })
  const changeTime = async (section, value) => {
    await form.getByRole('group', exact(section)).getByRole('textbox', { name: /^Время/ }).fill(value)
  }

  for (const [index, [code, label]] of requestTypes.entries()) {
    await check(`request-submit: ${label}`, async () => {
      await page.goto(`${origin}/app/organizations/${org.id}/requests?tab=mine&location=${locationId}`)
      await page.getByRole('button', exact('Создать заявку')).first().click()
      await page.locator('.request-type-choice-list button').filter({ has: page.getByText(label, { exact: true }) }).click()
      await expect(form).toBeVisible()
      const start = dayAfter(6 + index)
      const end = dayAfter(7 + index)
      if (['VACATION', 'SICK', 'ABSENCE'].includes(code)) {
        await date(dateButton('Первый день'), start)
        await date(dateButton('Последний день'), end)
      }
      if (code === 'DAY_OFF') await date(dateButton('Дата отгула'), start)
      if (code === 'SHIFT_CHANGE') {
        await form.getByRole('combobox', exact('Текущая смена')).click()
        const asDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(shiftDate))
        await page.getByRole('option', exact(`${asDate} · 09:00–17:00`)).click()
        await changeTime('Предлагаемое окончание', '18:30')
      }
      if (['SHIFT_PROPOSAL', 'STAFFING'].includes(code)) {
        for (const section of ['Предлагаемое начало', 'Предлагаемое окончание']) {
          await date(form.getByRole('group', exact(section)).getByRole('button', { name: /^Дата/ }), start)
        }
        await changeTime('Предлагаемое начало', '09:00')
        await changeTime('Предлагаемое окончание', '17:00')
      }
      if (code === 'STAFFING') await form.getByRole('textbox', exact('Кто нужен на смену')).fill('Сотрудник выдачи')
      const comment = 'Браузерная проверка: ' + label
      await form.getByRole('textbox', { name: /^Комментарий/ }).fill(comment)

      const submit = form.getByRole('button', exact(code === 'SICK' ? label : 'Отправить заявку'))
      const send = async () => {
        if (code !== 'OTHER') return submit.click()
        const matches = url => url.pathname === endpoint
        let attempts = 0
        const release = await holdRequests(page, matches, request => {
          if (request.method() !== 'POST') return false
          attempts++
          return true
        })
        try {
          await submit.click()
          await expect.poll(() => attempts).toBe(1)
          const saving = form.getByRole('button', exact('Сохраняем…'))
          await expect(saving).toBeDisabled()
          await expect(form.getByRole('textbox', { name: /^Комментарий/ })).toHaveValue(comment)
          await saving.click({ force: true })
        } finally {
          await release()
        }
        assert.equal(attempts, 1)
      }
      const [response] = await Promise.all([
        page.waitForResponse(item => item.request().method() === 'POST' && new URL(item.url()).pathname === endpoint),
        send(),
      ])
      await assertResponseStatus(response, 201)
      const { request } = await response.json()
      await expect(form).toBeHidden({ timeout: 15000 })
      const saved = await prisma.organizationRequest.findUniqueOrThrow({ where: { id: request.id } })
      assert.equal(saved.organizationId, org.id)
      assert.equal(saved.locationId, locationId)
      assert.equal(saved.createdByMemberId, member.id)
      assert.equal(saved.systemCodeSnapshot, code)
      assert.equal(saved.status, code === 'SICK' ? 'REGISTERED' : 'PENDING')
      assert.equal(saved.comment, comment)
      if (code === 'SHIFT_CHANGE') {
        assert.equal(saved.relatedShiftId, futureShift.id)
        assert.equal(saved.proposedEndAt.toISOString(), `${shiftDate}T15:30:00.000Z`)
      }
      if (code === 'STAFFING') assert.equal(saved.staffingPositionName, 'Сотрудник выдачи')
      assert.equal((await prisma.workShift.findUniqueOrThrow({ where: { id: futureShift.id } })).scheduledEndAt.toISOString(), `${shiftDate}T14:00:00.000Z`)
    })
  }
  await check('request-submit: all eight submissions are present after a reload', async () => {
    await page.reload()
    await expect(page.getByRole('heading', exact('Заявки'))).toBeVisible()
    const saved = await prisma.organizationRequest.findMany({ where: { organizationId: org.id, createdByMemberId: member.id, comment: { startsWith: 'Браузерная проверка: ' } } })
    assert.deepEqual(saved.map(item => item.systemCodeSnapshot).sort(), requestTypes.map(item => item[0]).sort())
    const file = `${name}-${viewport}-request-submissions.png`
    await page.screenshot({ path: path.join(output, file), animations: 'disabled' })
    result.screenshots.push(file)
  })

  await check('request-submit: an employee from another point responds and approval creates one shift', async () => {
    const staffing = await prisma.organizationRequest.findFirstOrThrow({ where: { organizationId: org.id, systemCodeSnapshot: 'STAFFING', status: 'PENDING' } })
    const otherPoint = await prisma.organizationLocation.findFirstOrThrow({ where: { organizationId: org.id, id: { not: locationId } } })
    await prisma.organizationLocation.update({ where: { id: otherPoint.id }, data: { timezone: 'Asia/Yekaterinburg' } })
    const user = await prisma.user.create({ data: {
      email: `${randomUUID()}@example.test`, firstName: 'Вадим', lastName: 'Пробный',
      emailVerifiedAt: new Date(), passwordHash: fixture.owner.passwordHash,
    } })
    const employee = await prisma.organizationMember.create({ data: { organizationId: org.id, userId: user.id } })
    await prisma.locationMember.create({ data: { organizationId: org.id, locationId: otherPoint.id, memberId: employee.id } })
    const browser = page.context().browser()
    const workerContext = await browser.newContext({ viewport: page.viewportSize(), reducedMotion: 'reduce', locale: 'ru-RU' })
    const route = `${origin}/app/organizations/${org.id}/requests`
    const offer = `${route}?tab=staffing&location=${locationId}&request=${staffing.id}`
    try {
      await workerContext.addInitScript(() => localStorage.setItem('staffly-cookie-consent', 'necessary'))
      await addBrowserSession(workerContext, origin, user.id)
      const workerPage = await workerContext.newPage()
      workerPage.on('pageerror', error => result.errors.push({ browser: name, viewport, scenario: 'staffing-response', message: error.message }))
      await page.goto(offer)
      await expect(page.locator('.request-detail-dialog')).toContainText('Откликов пока нет')
      await expect(page.getByRole('button', exact('Могу выйти на подмену'))).toHaveCount(0)
      await workerPage.goto(`${route}?tab=staffing&location=${otherPoint.id}`)
      const scrollToList = () => workerPage.locator('.request-list-toolbar').evaluate(element => element.scrollIntoView({ block: 'center' }))
      const row = workerPage.locator('.request-row').filter({ hasText: 'Нужен сотрудник на подмену' })
      try { await expect(row).toBeVisible({ timeout: 8000 }) }
      catch (error) {
        const file = `${name}-${viewport}-staffing-hidden-from-other-point.png`
        await scrollToList()
        await workerPage.screenshot({ path: path.join(output, file), animations: 'disabled' })
        result.screenshots.push(file)
        throw error
      }
      const file = `${name}-${viewport}-staffing-visible-from-other-point.png`
      await scrollToList()
      await workerPage.screenshot({ path: path.join(output, file), animations: 'disabled' })
      result.screenshots.push(file)
      await expect(row.locator('.request-row__period strong')).toContainText('09:00 — 17:00')
      await expect(workerPage.locator('.request-list-toolbar')).toContainText('1 заявка')
      const filterPoint = async value => {
        await workerPage.getByRole('button', { name: /^Фильтры/ }).click()
        const filters = workerPage.getByRole('dialog', exact('Фильтры'))
        await filters.getByRole('combobox', exact('Точка')).click()
        await workerPage.getByRole('option', exact(value)).click()
        await filters.getByRole('button', exact('Закрыть')).click()
      }
      await filterPoint(otherPoint.name)
      await expect(row).toHaveCount(0)
      const ownPointFile = `${name}-${viewport}-staffing-only-own-point.png`
      await scrollToList()
      await workerPage.screenshot({ path: path.join(output, ownPointFile), animations: 'disabled' })
      result.screenshots.push(ownPointFile)
      await filterPoint('Все точки')
      await row.locator('.staffly-action-surface__open').click()
      const drawer = workerPage.locator('.request-detail-dialog')
      await drawer.getByRole('textbox', { name: /^Комментарий к отклику/ }).fill('Готов выйти на смену в другой точке.')
      const action = drawer.getByRole('button', exact('Могу выйти на подмену'))
      const [response] = await Promise.all([
        workerPage.waitForResponse(item => item.request().method() === 'POST' && new URL(item.url()).pathname === `${endpoint}/${staffing.id}/respond`),
        action.click(),
      ])
      await assertResponseStatus(response, 201)
      await expect(drawer.getByRole('link', exact('Мой отклик'))).toBeVisible()
      await expect(action).toHaveCount(0)
      const { request } = await response.json()
      const shifts = () => prisma.workShift.findMany({ where: { organizationId: org.id, locationId, memberId: employee.id, scheduledStartAt: staffing.proposedStartAt } })
      assert.equal((await shifts()).length, 0)

      await page.bringToFront()
      await page.goto(offer)
      await page.getByRole('link', { name: /Пробный Вадим/ }).click()
      await page.getByRole('button', exact('Рассмотреть заявку')).click()
      const review = page.getByRole('dialog', exact('Рассмотреть заявку'))
      await expect(review).toContainText('09:00 — 17:00')
      await review.getByRole('radio', exact('Одобрить')).check()
      await review.getByRole('button', exact('Сохранить решение')).click()
      await expect(review).toBeHidden({ timeout: 15000 })
      assert.equal((await prisma.organizationRequest.findUniqueOrThrow({ where: { id: request.id } })).status, 'APPROVED')
      assert.equal((await prisma.organizationRequest.findUniqueOrThrow({ where: { id: staffing.id } })).status, 'APPROVED')
      const assigned = await shifts()
      assert.equal(assigned.length, 1)
      assert.equal(+assigned[0].scheduledEndAt, +staffing.proposedEndAt)
      await page.goto(`${route}?tab=history&location=${locationId}`)
      const responseRow = page.locator('.request-row').filter({ hasText: 'Отклик на подмену' })
      await expect(responseRow.locator('.request-row__period strong')).toContainText('09:00 — 17:00')
    } finally {
      await workerContext.close()
    }
  })
}
