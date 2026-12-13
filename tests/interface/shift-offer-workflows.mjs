import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { assertResponseStatus } from '../support/response-status.mjs'
import { addBrowserSession } from './fixtures.ts'

const exact = name => ({ name, exact: true })
const button = (scope, name) => scope.getByRole('button', exact(name))

export async function checkShiftOfferWorkflows({ browser, page: owner, origin, fixture, prisma, check, expect, result, output, name, viewport }) {
  const { org, member } = fixture
  const locationId = org.locationId
  const base = `${origin}/app/organizations/${org.id}/requests?tab=offers&location=${locationId}`
  const api = `/api/organizations/${org.id}/schedule/offers`
  const sessions = []
  const { addDays, displayDate, zonedDateAndTime } = await import('../../src/app/schedule/date-utils.ts')
  const today = zonedDateAndTime(new Date().toISOString(), 'Europe/Moscow').date
  const record = async (page, label) => {
    const file = `${name}-${viewport}-shift-offers-${label}.png`
    await page.screenshot({ path: path.join(output, file), animations: 'disabled' })
    result.screenshots.push(file)
  }
  const employee = async (firstName, lastName) => {
    const user = await prisma.user.create({ data: {
      email: `${randomUUID()}@example.test`, firstName, lastName, emailVerifiedAt: new Date(), passwordHash: fixture.owner.passwordHash,
    } })
    const person = await prisma.organizationMember.create({ data: { organizationId: org.id, userId: user.id } })
    await prisma.locationMember.create({ data: { organizationId: org.id, locationId, memberId: person.id } })
    const context = await browser.newContext({ viewport: owner.viewportSize(), reducedMotion: 'reduce', locale: 'ru-RU' })
    sessions.push(context)
    await context.addInitScript(() => localStorage.setItem('staffly-cookie-consent', 'necessary'))
    await addBrowserSession(context, origin, user.id)
    const page = await context.newPage()
    page.on('pageerror', error => result.errors.push({ browser: name, viewport, scenario: 'shift-offers', message: error.message }))
    return { ...person, page, label: `${lastName} ${firstName}` }
  }
  const shift = (person, date) => prisma.workShift.create({ data: {
    organizationId: org.id, locationId, memberId: person.id, createdByMemberId: member.id,
    scheduledStartAt: new Date(`${date}T06:00:00Z`), scheduledEndAt: new Date(`${date}T14:00:00Z`),
  } })
  const who = async item => (await prisma.workShift.findUniqueOrThrow({ where: { id: item.id } })).memberId
  const openForm = async (page, date) => {
    await page.goto(base)
    await button(page, 'Предложить смену').click()
    const choose = page.getByRole('dialog', exact('Какую смену предложить?'))
    await choose.getByRole('button', { name: new RegExp('^' + displayDate(date).replaceAll('.', '\\.') + ' ') }).click()
    return page.getByRole('dialog', exact('Передать или обменять'))
  }
  const post = async (page, trigger, endpoint = api, status = 200) => {
    const [response] = await Promise.all([
      page.waitForResponse(item => item.request().method() === 'POST' && new URL(item.url()).pathname === endpoint),
      trigger.click(),
    ])
    await assertResponseStatus(response, status)
    return (await response.json()).offer
  }
  const act = async (page, id, label) => {
    await page.goto(base + '&offer=' + id)
    return post(page, button(page.locator('.shift-offer-card--detail'), label), `${api}/${id}/action`)
  }
  const chooseColleague = async (page, form, colleague) => {
    await form.getByRole('combobox', exact('Коллега')).click()
    await page.getByRole('option', { name: new RegExp(colleague.label) }).click()
  }

  await prisma.organization.update({ where: { id: org.id }, data: { shiftTransferMode: 'AUTO', shiftSwapMode: 'APPROVAL' } })
  const sender = await employee('Павел', 'Пробный')
  const colleague = await employee('Ирина', 'Дежурная')
  try {
    await check('shift-offers: guard transfer fields and verify public cancellation, rejection and automatic acceptance', async () => {
      const date = addDays(today, 14)
      const source = await shift(sender, date)
      const form = await openForm(sender.page, date)
      const comment = form.getByRole('textbox', { name: /^Комментарий/ })
      await comment.fill('Прошу подхватить смену.')
      await button(form, 'Назад').click()
      const guard = sender.page.getByRole('dialog', exact('Есть несохранённые изменения'))
      try { await expect(guard).toBeVisible() }
      catch (error) { await record(sender.page, 'transfer-lost-edits'); throw error }
      await record(sender.page, 'transfer-guard')
      await button(guard, 'Продолжить редактирование').click()
      await expect(comment).toHaveValue('Прошу подхватить смену.')
      const publicOffer = await post(sender.page, button(form, 'Предложить смену'), api, 201)
      assert.equal(publicOffer.recipient, null)
      await expect(form).toBeHidden()
      assert.equal((await act(sender.page, publicOffer.id, 'Отменить предложение')).status, 'CANCELLED')
      assert.equal(await who(source), sender.id)

      for (const [action, status] of [['Отказаться', 'REJECTED'], ['Забрать смену', 'COMPLETED']]) {
        const addressed = await openForm(sender.page, date)
        await button(addressed, 'Коллеге').click()
        await chooseColleague(sender.page, addressed, colleague)
        const offer = await post(sender.page, button(addressed, 'Предложить смену'), api, 201)
        assert.equal(offer.recipient.id, colleague.id)
        assert.equal(await who(source), sender.id)
        assert.equal((await act(colleague.page, offer.id, action)).status, status)
      }
      assert.equal(await who(source), colleague.id)
      const completed = colleague.page.locator('.shift-offer-card--detail')
      await expect(completed.getByRole('link', exact('Открыть смену'))).toBeVisible()
      assert(await completed.evaluate(card => card.scrollWidth <= card.clientWidth + 1))
      await record(colleague.page, 'transfer-completed')
    })

    await check('shift-offers: swap two future shifts only after the owner approves', async () => {
      const firstDate = addDays(today, 15), secondDate = addDays(today, 16)
      const [source, target] = await Promise.all([shift(sender, firstDate), shift(colleague, secondDate)])
      const form = await openForm(sender.page, firstDate)
      await button(form, 'Обменяться').click()
      await chooseColleague(sender.page, form, colleague)
      await form.getByRole('combobox', exact('Смена коллеги')).click()
      await sender.page.getByRole('option', { name: new RegExp('^' + displayDate(secondDate).replaceAll('.', '\\.') + ' ·') }).click()
      const offer = await post(sender.page, button(form, 'Предложить обмен'), api, 201)
      assert.equal(offer.status, 'PENDING')
      assert.equal(offer.target.id, target.id)
      assert.equal((await act(colleague.page, offer.id, 'Принять обмен')).status, 'AWAITING_APPROVAL')
      assert.equal(await who(source), sender.id)
      assert.equal(await who(target), colleague.id)
      assert.equal((await act(owner, offer.id, 'Подтвердить')).status, 'COMPLETED')
      assert.equal(await who(source), colleague.id)
      assert.equal(await who(target), sender.id)
      await expect(owner.getByRole('link', exact('Открыть смену'))).toBeVisible()
      await record(owner, 'swap-completed')
    })
  } finally {
    await Promise.all(sessions.map(context => context.close()))
  }
}
