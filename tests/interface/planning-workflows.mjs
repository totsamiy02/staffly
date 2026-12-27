import { checkScheduleLayout } from './schedule-layout.mjs'
import { clickWorkspaceLink } from './workspace-navigation.mjs'
import assert from 'node:assert/strict'
import path from 'node:path'
import { assertResponseStatus } from '../support/response-status.mjs'

const exact = name => ({ name, exact: true })
const button = (scope, name) => scope.getByRole('button', exact(name))
const field = (scope, name) => scope.getByRole('textbox', exact(name))

export async function checkPlanningWorkflows({ page, origin, fixture, points, prisma, check, expect, result, output, name, viewport }) {
  const { org, member, people } = fixture
  const [mainPoint, otherPoint] = points
  const base = `${origin}/app/organizations/${org.id}/schedule`
  const { addDays, displayDate, zonedDateAndTime } = await import('../../src/app/schedule/date-utils.ts')
  const today = zonedDateAndTime(new Date().toISOString(), mainPoint.timezone).date
  const save = button(page, 'Сохранить выбранные даты')
  const leave = page.getByRole('dialog', exact('Есть несохранённые изменения'))
  const record = async label => {
    const file = `${name}-${viewport}-planning-${label}.png`
    await page.screenshot({ path: path.join(output, file), animations: 'disabled' })
    result.screenshots.push(file)
  }
  const confirmDemand = async trigger => {
    await trigger.click()
    const review = page.locator('.demand-save-review')
    await expect(review).toBeVisible()
    const [response] = await Promise.all([
      page.waitForResponse(item => item.request().method() === 'PUT' && new URL(item.url()).pathname === `/api/organizations/${org.id}/schedule/demand/dates`),
      button(review, 'Подтвердить').click(),
    ])
    await assertResponseStatus(response, 200)
    await expect(review).toBeHidden()
  }
  const currentDemand = () => prisma.demandException.findFirst({ where: { locationId: mainPoint.id, date: new Date(today) } })
  await prisma.organization.update({ where: { id: org.id }, data: { coverageEnabled: true, discussionEnabled: true } })
  const position = await prisma.organizationPosition.create({ data: { organizationId: org.id, name: 'Оператор упаковки' } })

  await check('planning: selected-day shifts paginate and scroll with mouse and keyboard', async () => {
    const day = today.slice(0, 7) + '-16'
    const staff = people
    const { zonedDateTimeToUtc } = await import('../../src/server/schedule/timezone.ts')
    await prisma.workShift.createMany({ data: staff.map(person => ({
      organizationId: org.id, locationId: mainPoint.id, memberId: person.id, createdByMemberId: member.id,
      scheduledStartAt: zonedDateTimeToUtc(day, '09:00', mainPoint.timezone), scheduledEndAt: zonedDateTimeToUtc(day, '17:00', mainPoint.timezone),
    })) })
    await page.getByRole('link', exact('Расписание')).click()
    await page.locator('.schedule-day:not(.schedule-day--outside)').filter({
      has: page.locator('.schedule-day__number', { hasText: new RegExp('^' + Number(day.slice(-2)) + '$') }),
    }).locator('.staffly-action-surface__open').press('Enter')
    const preview = page.getByRole('complementary', exact('Смены выбранного дня'))
    const scroll = preview.getByRole('region', exact('Список смен и отсутствий'))
    const cards = scroll.locator('.schedule-preview-shift')
    const pager = preview.getByRole('navigation', exact('Смены выбранного дня'))
    const next = button(pager, 'Далее'), back = button(pager, 'Назад')
    const names = cards.locator('.schedule-preview-person strong')
    const seen = []
    const pages = Math.ceil(staff.length / 5)
    await expect(back).toBeDisabled()
    for (let index = 0; index < pages; index++) {
      await expect(pager).toContainText(`${index + 1} / ${pages}`)
      await expect(cards).toHaveCount(Math.min(5, staff.length - index * 5))
      seen.push(...await names.allTextContents())
      if (index + 1 < pages) {
        if (index % 2) await next.press('Enter')
        else await next.click()
      }
    }
    await expect(next).toBeDisabled()
    assert.equal(new Set(seen).size, staff.length)
    for (let index = 1; index < pages; index++) await back.click()
    await expect(names).toHaveText(seen.slice(0, 5))
    const viewport = page.viewportSize()
    await page.setViewportSize({ width: 320, height: 480 })
    await expect(cards.first()).toBeVisible()
    assert(await scroll.evaluate(element => element.scrollHeight > element.clientHeight), 'The fixture must overflow the day preview')
    await cards.first().hover({ position: { x: 12, y: 12 } })
    await page.mouse.wheel(0, 340)
    await expect.poll(() => scroll.evaluate(element => element.scrollTop)).toBeGreaterThan(0)
    await scroll.focus()
    await page.keyboard.press('End')
    await expect(cards.last()).toBeInViewport()
    await record('day-preview-scrolled')
    await page.setViewportSize(viewport)
  })

  await check('planning: demand protects unsaved edits during navigation and saves overnight staffing', async () => {
    await page.goto(`${base}/demand?location=${mainPoint.id}`)
    await expect(button(page, 'Потребность')).toHaveAttribute('aria-current', 'page')
    await expect(page.locator('.workspace-sidebar a[aria-current="page"]').filter({hasText:'Расписание'}).first()).toBeVisible()
    await expect(page.locator('.schedule-module-tabs').getByRole('link', exact('Календарь'))).toHaveAttribute('href', new RegExp('schedule\\?location=' + mainPoint.id))
    const editor = page.locator('.demand-editor-card')
    await button(editor, 'Рабочий день').click()
    await expect(editor.getByText('Загружаем смены…')).toHaveCount(0)
    await expect(editor.getByText('Повторить загрузку смен')).toHaveCount(0)
    await expect(editor.getByText('Смены в рабочем расписании · 0')).toHaveCount(0)
    await record('demand')
    await editor.getByRole('combobox', exact('Должность')).click()
    await page.getByRole('option', exact(position.name)).click()
    await field(editor, 'Начало').fill('21:00')
    await field(editor, 'Окончание').fill('05:00')
    await editor.getByRole('checkbox', exact('Окончание на следующий день')).check()
    await button(editor, 'Увеличить количество').click()
    const headcount = editor.getByRole('spinbutton', exact('Количество сотрудников'))
    await expect(editor.locator('.staffing-overview').first()).toContainText('21:00–05:00 (+1)')
    await expect(editor.locator('.staffing-overview').first()).toContainText('2 чел.')
    await expect(headcount).toHaveValue('2')
    await clickWorkspaceLink(page, 'События')
    try { await expect(leave).toBeVisible({ timeout: 5000 }) }
    catch (error) { await record('demand-lost-edits'); throw error }
    await record('demand-navigation-guard')
    await button(leave, 'Продолжить редактирование').click()
    await expect(headcount).toHaveValue('2')
    await expect(field(editor, 'Окончание')).toHaveValue('05:00')
    assert.equal(await currentDemand(), null)

    await confirmDemand(save)
    const saved = await currentDemand()
    assert.deepEqual(saved?.intervals, [{ positionId: position.id, startTime: '21:00', endTime: '05:00', endDayOffset: 1, needed: 2 }])
    await page.reload()
    await expect(headcount).toHaveValue('2')
    const tomorrow = addDays(today, 1)
    const calendar = page.getByRole('region', exact('Даты потребности'))
    const tomorrowButton = button(calendar, displayDate(tomorrow))
    await tomorrowButton.click()
    await button(editor, 'Выходной · сотрудники не нужны').click()
    await tomorrowButton.click()
    await button(editor, 'Выходной · сотрудники не нужны').click()
    await confirmDemand(save)
    assert.deepEqual((await currentDemand())?.intervals, [])
    await tomorrowButton.click()
    await expect(button(editor, 'Выходной · сотрудники не нужны')).toHaveAttribute('aria-pressed', 'true')
    assert.equal(await prisma.demandException.count({ where: { locationId: mainPoint.id, date: new Date(tomorrow) } }), 0)
    await button(calendar, displayDate(today)).click()
    await confirmDemand(save)
    const nextDay = await prisma.demandException.findFirstOrThrow({ where: { locationId: mainPoint.id, date: new Date(tomorrow) } })
    assert.deepEqual(nextDay.intervals, [])

    await page.reload()
    await confirmDemand(button(page, 'Убрать отдельный план дат'))
    await expect(editor).toContainText('Потребность не задана')
    assert.equal(await currentDemand(), null)
  })

  await check('planning: save, inspect and stop a weekly staffing plan', async () => {
    await page.goto(`${base}/demand?location=${mainPoint.id}`)
    const editor = page.locator('.demand-editor-card')
    await button(editor, 'Рабочий день').click()
    await editor.getByRole('combobox', exact('Должность')).click()
    await page.getByRole('option', exact(position.name)).click()
    await page.getByRole('checkbox', exact('Повторять эту неделю')).check()
    await expect(page.locator('.staffing-week button')).toHaveCount(7)
    const repeat = page.getByRole('checkbox', exact('Повторять эту неделю'))
    const selected = page.locator('.demand-calendar-card .is-selected')
    await repeat.uncheck()
    await expect(selected).toHaveCount(1)
    await button(page, 'Сбросить выбор').click()
    await expect(selected).toHaveCount(0)
    await expect(page.locator('.demand-day-plan.is-focused')).toHaveCount(0)
    await repeat.check()
    await expect(selected).toHaveCount(7)
    await record('weekly-template')
    await confirmDemand(button(page, 'Сохранить и повторять неделю'))
    const versions = () => prisma.demandVersion.findMany({ where: { locationId: mainPoint.id }, orderBy: { createdAt: 'asc' } })
    const [version] = await versions()
    const weekday = (new Date(today).getUTCDay() + 6) % 7
    assert.equal(version.days[weekday][0].positionId, position.id)
    await page.reload()
    await expect(page.getByText('Действует повторение недели', { exact: false })).toBeVisible()
    await expect(page.locator('.demand-day-plan .weekly-mark')).toHaveCount(0)
    await expect(button(page,'Изменить шаблон недели')).toHaveText('Изменить')
    await page.locator('.weekly-options').scrollIntoViewIfNeeded()
    const tools = page.locator('.week-toggle')
    await expect(tools).not.toContainText('Выбрано')
    const toolbar = await tools.evaluate(node=>[node.parentElement.querySelector('.staffly-month__trigger'),...node.children].map(el=>{
      const rect=el.getBoundingClientRect()
      return rect.top+rect.height/2
    }))
    const centers = viewport==='desktop'?toolbar:toolbar.slice(1)
    assert(Math.max(...centers)-Math.min(...centers)<3,'Calendar controls must share a row')
    await record('week-controls')
    if (viewport==='desktop' && name==='chrome') await checkScheduleLayout(page,'week-controls')
    await page.getByRole('button', { name: /^История повторений/ }).click()
    const history = page.getByRole('dialog', exact('История повторений'))
    await expect(history).toContainText('Оператор упаковки · 09:00–18:00 · нужно 1')
    await button(history, 'Вернуться к текущему плану').click()
    // Editing another selected date must not freeze today's weekly schedule.
    const extraDay = addDays(today,1)
    const grid = page.getByRole('region',exact('Даты потребности'))
    const extraButton = button(grid,displayDate(extraDay))
    if (!await extraButton.count()) await button(grid,'Следующий месяц').click()
    await extraButton.click()
    await button(editor,'Выходной · сотрудники не нужны').click()
    await confirmDemand(save)
    assert.equal(await currentDemand(),null,'Unedited day must keep following the weekly template')
    assert.deepEqual((await prisma.demandException.findFirstOrThrow({where:{locationId:mainPoint.id,date:new Date(extraDay)}})).intervals,[])
    await page.reload()
    await confirmDemand(page.getByRole('button', { name: /^Остановить с/ }))
    const [, stopped] = await versions()
    assert.deepEqual(stopped.days, Array(7).fill(null))
    await expect(editor).toContainText('Потребность не задана')
  })

  await check('planning: preliminary schedule preserves typed fields, imports shifts, publishes, closes and applies', async () => {
    const worker = people[2]
    await prisma.locationMember.create({ data: { organizationId: org.id, locationId: otherPoint.id, memberId: worker.id } })
    const nextMonth = new Date(Date.UTC(new Date(today).getUTCFullYear(), new Date(today).getUTCMonth() + 1, 10)).toISOString().slice(0, 10)
    const shift = await prisma.workShift.create({ data: {
      organizationId: org.id, locationId: otherPoint.id, memberId: worker.id, createdByMemberId: member.id,
      scheduledStartAt: new Date(`${nextMonth}T06:00:00Z`), scheduledEndAt: new Date(`${nextMonth}T14:00:00Z`),
    } })
    await prisma.demandException.createMany({data:[nextMonth,addDays(nextMonth,1)].map(date=>({
      organizationId:org.id,locationId:otherPoint.id,date:new Date(date),
      intervals:[
        {positionId:position.id,startTime:'08:00',endTime:'14:00',endDayOffset:0,needed:2},
        {positionId:position.id,startTime:'14:00',endTime:'16:00',endDayOffset:0,needed:3},
        {positionId:position.id,startTime:'16:00',endTime:'20:00',endDayOffset:0,needed:1},
      ],
    }))})
    await page.goto(`${base}/drafts?location=${otherPoint.id}`)
    await page.getByRole('button', { name: /Создать график/ }).click()
    const form = page.getByRole('dialog', exact('Создать предварительный график'))
    const title = 'График выдачи следующего месяца'
    await field(form, 'Название').fill(title)
    await field(form, 'Описание, необязательно').fill('График на согласование команды.')
    await button(form, 'Следующий месяц').click()
    await button(form, 'Отмена').click()
    try { await expect(leave).toBeVisible({ timeout: 5000 }) }
    catch (error) { await record('draft-lost-edits'); throw error }
    await record('draft-close-guard')
    await button(leave, 'Продолжить редактирование').click()
    await expect(field(form, 'Название')).toHaveValue(title)
    await button(form, 'Создать график').click()
    await expect(page.getByRole('heading', exact(title))).toBeVisible({ timeout: 15000 })
    const draft = await prisma.scheduleDraft.findFirstOrThrow({ where: { title, locationId: otherPoint.id }, include: { proposals: true } })
    assert.equal(draft.status, 'PREPARING')
    assert.equal(draft.proposals.find(item => item.sourceShiftId === shift.id)?.kind, 'KEEP')
    const status = () => prisma.scheduleDraft.findUniqueOrThrow({ where: { id: draft.id } })
    const workShift = () => prisma.workShift.findUniqueOrThrow({ where: { id: shift.id } })
    await page.getByRole('region', exact('Предварительный график команды')).getByRole('button', { name: new RegExp('^' + displayDate(nextMonth).replaceAll('.', '\\.') + ' ·') }).click()
    await expect(page.locator('.draft-day-shift .draft-person-avatar').first()).toBeVisible()
    const nav = page.locator('.draft-workspace .schedule-module-tabs')
    const fonts = await nav.locator(':scope > a, :scope > button').evaluateAll(nodes=>nodes.map(node=>{
      const css=getComputedStyle(node)
      return [css.fontSize,css.fontWeight,node.getAttribute('aria-current')]
    }))
    assert.equal(new Set(fonts.map(([size])=>size)).size,1)
    assert.equal(new Set(fonts.filter(item=>!item[2]).map(item=>item[1])).size,1)
    const gap = await page.locator('.draft-command > .staffly-segmented').evaluate(node=>
      node.getBoundingClientRect().top-document.querySelector('.draft-workspace .schedule-module-tabs').getBoundingClientRect().bottom)
    assert(gap>=0 && gap<=16, 'Draft navigation gap: '+gap)
    await record('monthly-calendar')
    const forecast = page.locator('.draft-coverage')
    await expect(forecast).toContainText('Не хватает 2')
    await expect(forecast.locator('.forecast-role h4')).toHaveText(position.name)
    await expect(forecast.getByRole('progressbar')).toHaveCount(3)
    await expect(forecast.getByRole('progressbar').first()).toHaveAttribute('max','2')
    const gaps = forecast.getByRole('checkbox',{name:/Только нехватка/})
    await gaps.check()
    await expect(forecast.locator('.forecast-gap')).toHaveCount(3)
    await forecast.scrollIntoViewIfNeeded()
    await record('forecast')
    if (viewport==='desktop' && name==='chrome') await checkScheduleLayout(page,'forecast')
    await gaps.uncheck()
    const nextGap = forecast.getByRole('button',{name:/Следующий день с нехваткой/})
    await nextGap.click()
    await expect(page.locator('.draft-month-calendar .is-selected').getByRole('button', {pressed:true})).toHaveAttribute('aria-label',new RegExp('^'+displayDate(addDays(nextMonth,1))))
    await nextGap.click()
    await page.getByRole('button', { name: /^Открыть предварительную смену/ }).click()
    await expect(page.locator('.planning-shift-summary')).toBeVisible()
    await record('shift-summary')
    await button(page.getByRole('dialog'), 'Изменить смену').click()
    const change = page.locator('.schedule-shift-dialog')
    await field(change.getByRole('group', exact('Окончание смены')), 'Время').fill('18:00')
    await button(change, 'Сохранить изменения').click()
    await expect(change).toBeHidden({ timeout: 15000 })
    assert.equal((await workShift()).scheduledEndAt.toISOString(), `${nextMonth}T14:00:00.000Z`)
    assert.equal((await prisma.draftShift.findFirstOrThrow({ where: { draftId: draft.id, sourceShiftId: shift.id } })).kind, 'UPDATE')
    await expect(button(page, 'Отправить на согласование')).toHaveCount(1)
    const nextAction = page.locator('.draft-next-action')
    await button(nextAction, 'Отправить на согласование').click()
    const publication = page.getByRole('dialog', exact('Отправить график на согласование'))
    await button(publication, 'Отправить на согласование').click()
    await expect(publication).toBeHidden({ timeout: 15000 })
    assert.equal((await status()).status, 'OPEN')
    await expect(button(page, 'Ответы команды')).toBeVisible()
    await button(nextAction, 'Завершить обсуждение').click()
    const close = page.getByRole('dialog', exact('Завершить обсуждение'))
    await expect(button(close, 'Завершить обсуждение')).toBeDisabled()
    await close.getByRole('checkbox', exact('Завершить обсуждение сейчас')).check()
    await button(close, 'Завершить обсуждение').click()
    await expect(close).toBeHidden({ timeout: 15000 })
    assert.equal((await status()).status, 'CLOSED')
    await button(nextAction, 'Внести в рабочее расписание').click()
    const application = page.getByRole('dialog', exact('Внести график в рабочее расписание'))
    await button(application, 'Внести в рабочее расписание').click()
    await expect(application).toBeHidden({ timeout: 15000 })
    const final = await status()
    assert.equal(final.status, 'APPLIED')
    assert(final.appliedSnapshot)
    assert.equal((await workShift()).scheduledEndAt.toISOString(), `${nextMonth}T15:00:00.000Z`)
    await expect(page.locator('.draft-title-line')).toContainText('Применён')
    await button(page, 'История').click()
    await expect(page.getByText('График применён', { exact: true })).toBeVisible()
    await record('draft-applied')
  })
}
