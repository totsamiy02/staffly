import assert from 'node:assert/strict'
import path from 'node:path'
import { holdRequests } from './hold-requests.mjs'
import { assertResponseStatus } from '../support/response-status.mjs'

const exact = name => ({ name, exact: true })
const button = (scope, name) => scope.getByRole('button', exact(name))
const field = (scope, name) => scope.getByRole('textbox', exact(name))

export async function checkOrganizationForms({ page, origin, fixture, prisma, check, expect, result, output, name, viewport }) {
  const { createBusinessOrganization } = await import('../support/business-organization.ts')
  const org = await createBusinessOrganization(fixture.owner.id, {
    name: 'Организация для проверки форм', timezone: 'Europe/Moscow',
    firstLocation: { name: 'Основная точка', city: 'Москва', address: 'Учебная, 1', timezone: 'Europe/Moscow', inheritsTimezone: true },
    locations: [{ name: 'Запасная точка', city: 'Тверь', address: 'Учебная, 2', timezone: 'Europe/Moscow' }],
  })
  const [mainPoint, otherPoint] = org.locations
  const base = `/app/organizations/${org.id}/settings`
  const api = `/api/organizations/${org.id}`
  const organization = () => prisma.organization.findUniqueOrThrow({ where: { id: org.id } })
  const open = (section, location = mainPoint.id) => page.goto(`${origin}${base}?section=${section}&location=${location}`)
  const select = async (scope, label, value) => {
    await scope.getByRole('combobox', exact(label)).click()
    await page.getByRole('option', typeof value === 'string' ? exact(value) : { name: value }).click()
  }
  const record = async label => {
    const file = `${name}-${viewport}-forms-${label}.png`
    await page.screenshot({ path: path.join(output, file), animations: 'disabled' })
    result.screenshots.push(file)
  }
  const submit = async (method, endpoint, trigger, status = 200) => {
    const [response] = await Promise.all([
      page.waitForResponse(item => item.request().method() === method && new URL(item.url()).pathname === api + endpoint),
      trigger.click(),
    ])
    await assertResponseStatus(response, status)
  }
  const testCode = async (organizationId, action) => {
    // The disposable runner has no SMTP transport. Replace the requested fixture code through the same token service.
    const { createSensitiveToken } = await import('../../src/server/organizations/sensitive-action-service.ts')
    const where = { userId: fixture.owner.id, organizationId, action, usedAt: null }
    const token = await prisma.sensitiveActionToken.findFirstOrThrow({ where })
    await prisma.sensitiveActionToken.update({ where: { id: token.id }, data: { createdAt: new Date(Date.now() - 61000) } })
    return createSensitiveToken(fixture.owner.id, organizationId, action, token.targetUserId ?? undefined, token.targetLocationId ?? undefined)
  }
  const enterCode = async (input, value) => {
    await input.press('ControlOrMeta+a')
    await input.press('Backspace')
    await input.pressSequentially(value)
    await expect(input).toHaveValue(value)
  }

  await check('forms: organization profile validates, discards and saves all text fields and time zone', async () => {
    await open('profile')
    const editor = page.locator('.organization-profile-editor')
    const edit = button(editor, 'Редактировать')
    await expect(editor.locator('.settings-profile-contacts dd')).toHaveText(Array(4).fill('Не заполнено'))
    await expect(editor.getByText('Сфера деятельности', { exact: true })).toBeVisible()
    await expect(button(editor, 'Указать сферу деятельности')).toHaveCount(0)
    await edit.click()
    await field(editor, 'Название').fill('Не сохранять это название')
    await button(editor, 'Отмена').click()
    const discard = page.getByRole('dialog', exact('Есть несохранённые изменения'))
    await button(discard, 'Продолжить редактирование').click()
    await expect(field(editor, 'Название')).toHaveValue('Не сохранять это название')
    await button(editor, 'Отмена').click()
    await button(discard, 'Выйти без сохранения').click()
    assert.equal((await organization()).name, org.name)

    await edit.click()
    const save = button(editor, 'Сохранить')
    await field(editor, 'Телефон').fill('+7 999')
    await save.click()
    await expect(page.getByText('Введите российский номер полностью:', { exact: false }).first()).toBeVisible()
    await expect(field(editor, 'Название')).toHaveValue(org.name)
    assert.equal((await organization()).phone, null)

    const values = [
      ['Название', 'Северная мастерская', 'name'],
      ['Сфера деятельности', 'Обслуживание оборудования', 'industry'],
      ['Рабочая почта', 'team@example.test', 'contactEmail'],
      ['Телефон', '+79991234567', 'phone'],
      ['Сайт', 'https://workshop.example.test/', 'website'],
      ['Адрес', 'Тверь, Мастерская, 1', 'address'],
      ['Информация для команды', 'Сбор команды по понедельникам.', 'description'],
    ]
    for (const [label, value] of values) await field(editor, label).fill(value)
    await select(editor, 'Часовой пояс', 'Самара — UTC+4')
    await submit('PATCH', '', save)
    await expect(edit).toBeEnabled()
    await page.reload()
    const saved = await organization()
    for (const [label, value, key] of values) {
      assert.equal(saved[key], value)
      if (label !== 'Телефон') await expect(editor).toContainText(value)
    }
    await expect(editor).toContainText('+7 (999) 123-45-67')
    await expect(editor).toContainText('Самара — UTC+4')
    assert.equal(saved.timezone, 'Europe/Samara')
    assert.equal((await prisma.organizationLocation.findUniqueOrThrow({ where: { id: mainPoint.id } })).timezone, 'Europe/Samara')
    await expect(editor.locator('.settings-profile-contacts dd')).toHaveCount(4)
    await expect(editor.locator('.settings-profile-description')).toHaveText(saved.description)
    await expect(editor.locator('.settings-profile-identity h2')).toHaveText(saved.name)
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
      configurable: true, value: { writeText: async text => { window.copiedContact = text } },
    }))
    try {
      await button(editor, 'Скопировать рабочую почту').click()
      await expect.poll(() => page.evaluate(() => window.copiedContact)).toBe(saved.contactEmail)
    } finally {
      await page.evaluate(() => {
        delete navigator.clipboard
        delete window.copiedContact
      })
    }
    await record('profile')
  })

  await check('forms: create a physical point, validate its hours, then edit it into a remote point', async () => {
    await open('locations')
    await button(page, 'Добавить точку').click()
    const form = page.getByRole('dialog', exact('Новая точка'))
    const save = button(form, 'Сохранить')
    const title = 'Мастерская на Набережной'
    await field(form, 'Название точки *').fill(title)
    await save.click()
    assert.equal(await field(form, 'Город *').evaluate(input => input.validity.valueMissing), true)
    assert.equal(await prisma.organizationLocation.count({ where: { organizationId: org.id, name: title } }), 0)
    await field(form, 'Город *').fill('Самара')
    await field(form, 'Адрес точки *').fill('Набережная, 15')
    const colorPicker = button(form, 'Выбрать цвет точки')
    const nameBounds = await field(form, 'Название точки *').boundingBox()
    const colorBounds = await colorPicker.boundingBox()
    assert(nameBounds && colorBounds && colorBounds.x > nameBounds.x + nameBounds.width / 2 &&
      colorBounds.x + colorBounds.width <= nameBounds.x + nameBounds.width &&
      colorBounds.y >= nameBounds.y && colorBounds.y + colorBounds.height <= nameBounds.y + nameBounds.height)
    await colorPicker.click()
    const palette = form.getByRole('group', exact('Палитра цвета точки'))
    await expect(button(palette, 'Авто')).toHaveAttribute('aria-pressed', 'true')
    await palette.getByRole('slider', exact('Цветовой тон')).press('Home')
    await expect(colorPicker).toHaveAccessibleDescription('#d15c5c')
    await palette.getByRole('slider', exact('Светлота')).press('ArrowDown')
    await expect(colorPicker).toHaveAccessibleDescription('#d05858')
    await record('point-color')
    await page.keyboard.press('Escape')
    await expect(palette).toBeHidden()
    await expect(colorPicker).toBeFocused()
    await expect(form).toBeVisible()
    await form.getByRole('checkbox', exact('Использовать часовой пояс организации')).uncheck()
    await select(form, 'Часовой пояс точки *', 'Екатеринбург — UTC+5')
    await button(form, 'Подробнее о точке').click()
    await field(form, 'Телефон точки').fill('+79161234567')
    await field(form, 'Описание для сотрудников').fill('Вход через служебный двор.')
    await button(form, 'Часы работы').click()
    await select(form, 'Режим Пн', 'Рабочий день')
    await field(form, 'Открытие Пн').fill('21:00')
    await field(form, 'Закрытие Пн').fill('21:00')
    await save.click()
    await expect(form.getByRole('alert')).toContainText('Начало и конец работы не должны совпадать')
    await field(form, 'Закрытие Пн').fill('05:00')
    await field(form, 'Перерыв с Пн').fill('01:00')
    await field(form, 'Перерыв до Пн').fill('01:30')
    await select(form, 'Режим Вт', 'Выходной')
    await select(form, 'Режим Ср', 'Круглосуточно')
    await submit('POST', '/locations', save, 201)
    await expect(form).toBeHidden()
    const point = await prisma.organizationLocation.findFirstOrThrow({ where: { organizationId: org.id, name: title } })
    assert.equal(point.kind, 'PHYSICAL')
    assert.equal(point.color, '#d05858')
    assert.equal(point.timezone, 'Asia/Yekaterinburg')
    assert.equal(point.phone, '+79161234567')
    assert.deepEqual(point.openingHours.filter(day => day.status !== 'UNSET').map(day => day.status), ['OPEN', 'CLOSED', 'ALL_DAY'])

    const row = page.locator('.location-settings-item').filter({ hasText: title })
    await expect(row).toContainText('Самара, Набережная, 15')
    await expect(row).toHaveAttribute('data-tone', '#d05858')
    await page.reload()
    await expect(row).toHaveAttribute('data-tone', '#d05858')
    await button(row, 'Изменить').click()
    const edit = page.getByRole('dialog', exact('Данные точки'))
    const editColor = button(edit, 'Выбрать цвет точки')
    await expect(editColor).toHaveAccessibleDescription('#d05858')
    await editColor.click()
    const editWheel = edit.getByRole('slider', exact('Цветовой тон'))
    for (let index = 0; index < 4; index++) await editWheel.press('PageUp')
    await expect(editColor).toHaveAccessibleDescription('#58d058')
    await editColor.click()
    await expect(editWheel).toBeHidden()
    await button(edit, 'Удалённо').click()
    await expect(field(edit, 'Адрес точки *')).toHaveCount(0)
    await edit.getByRole('checkbox', exact('Использовать часовой пояс организации')).check()
    await editColor.click()
    await expect(editWheel).toBeVisible()
    await submit('PATCH', '/locations/' + point.id, button(edit, 'Сохранить'))
    await expect(edit).toBeHidden()
    await expect(row).toContainText('Без физического адреса')
    const updated = await prisma.organizationLocation.findUniqueOrThrow({ where: { id: point.id } })
    assert.equal(updated.kind, 'REMOTE')
    assert.equal(updated.color, '#58d058')
    await expect(row).toHaveAttribute('data-tone', '#58d058')
    assert.equal(updated.inheritsTimezone, true)
    assert.equal(updated.timezone, 'Europe/Samara')
    await record('points')
    await open('locations', point.id)
    await expect(page.locator('.workspace-location-banner')).toHaveAttribute('data-tone', '#58d058')
    const switcher = page.locator('.workspace-sidebar .location-switcher')
    const dot = switcher.locator('.location-choice[data-tone="#58d058"] .location-choice__dot, .location-choice__dot[data-tone="#58d058"]')
    await expect(dot).toHaveCSS('background-color', 'rgb(88, 208, 88)')
  })

  await check('forms: coverage and schedule discussion switches persist across points', async () => {
    await open('schedule')
    for (const [label, key] of [['Потребность и покрытие', 'coverageEnabled'], ['Согласование графика', 'discussionEnabled']]) {
      const control = page.getByRole('switch', exact(label))
      const initial = (await organization())[key]
      for (const wanted of [!initial, initial, true]) {
        if ((await organization())[key] !== wanted) await submit('PUT', '/schedule/team-settings', control)
        await expect(control).toBeEnabled()
        await expect(control).toHaveAttribute('aria-checked', String(wanted))
        assert.equal((await organization())[key], wanted)
      }
    }
    await open('schedule', otherPoint.id)
    await expect(page.getByRole('switch', exact('Потребность и покрытие'))).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByRole('switch', exact('Согласование графика'))).toHaveAttribute('aria-checked', 'true')
  })

  await check('forms: a saved planning switch stays usable while refreshing its data', async () => {
    await open('schedule')
    const coverage = page.getByRole('switch', exact('Потребность и покрытие'))
    const discussion = page.getByRole('switch', exact('Согласование графика'))
    await expect(coverage).toBeEnabled()
    const initial = (await organization()).coverageEnabled
    const matches = url => url.pathname === api + '/schedule/team-settings'
    const resume = await holdRequests(page, matches, request => request.method() === 'GET')
    try {
      await Promise.all([
        page.waitForRequest(item => item.method() === 'GET' && matches(new URL(item.url()))),
        submit('PUT', '/schedule/team-settings', coverage),
      ])
      assert.equal((await organization()).coverageEnabled, !initial)
      await expect(coverage).toHaveAttribute('aria-checked', String(!initial))
      try { await expect(discussion).toBeEnabled() }
      catch (error) { await record('planning-saved-but-locked'); throw error }
      await record('planning-saved-and-available')
      await submit('PUT', '/schedule/team-settings', coverage)
      assert.equal((await organization()).coverageEnabled, initial)
    } finally {
      await resume()
    }
  })

  await check('forms: position creation, duplicate rejection, rename, deactivation and restoration', async () => {
    await open('schedule&planning=positions')
    const section = page.locator('.planning-settings section').filter({ has: page.getByRole('heading', exact('Должности организации')) })
    const create = button(section, 'Новая должность')
    await create.click()
    const editor = page.locator('.planning-editor')
    await expect(editor).toBeVisible()
    await expect(editor.getByText('Документы', { exact: true })).toHaveCount(0)
    for (const input of await editor.getByRole('textbox').all()) {
      await expect(input).toHaveCSS('border-top-style', 'solid')
      await expect(input).toHaveCSS('border-top-width', '1px')
    }
    await record('position-dialog')
    const input = field(editor, 'Название должности')
    const save = button(editor, 'Сохранить')
    const title = 'Мастер оборудования'
    await input.fill(title)
    await save.click()
    const row = section.locator('.planning-position-items > div').filter({ hasText: title })
    await expect(row).toBeVisible()
    await expect(editor).toHaveCount(0)
    await create.click()
    await expect(input).toHaveValue('')
    const position = await prisma.organizationPosition.findFirstOrThrow({ where: { organizationId: org.id, name: title } })
    await input.fill(title)
    await save.click()
    await expect(editor.getByRole('alert')).toBeVisible()
    await expect(input).toHaveValue(title)
    assert.equal(await prisma.organizationPosition.count({ where: { organizationId: org.id, name: title } }), 1)
    await input.clear()
    await button(editor, 'Отмена').click()
    await expect(editor).toHaveCount(0)
    await button(row, 'Изменить').click()
    const renamed = 'Старший мастер'
    await field(editor, 'Название должности').fill(renamed)
    await save.click()
    const updated = section.locator('.planning-position-items > div').filter({ hasText: renamed })
    await expect(updated).toBeVisible()
    await button(updated, 'Деактивировать').click()
    await expect(updated).toContainText('Неактивная должность')
    assert.equal((await prisma.organizationPosition.findUniqueOrThrow({ where: { id: position.id } })).isActive, false)
    await button(updated, 'Восстановить').click()
    await expect(button(updated, 'Деактивировать')).toBeEnabled()
    assert.equal((await prisma.organizationPosition.findUniqueOrThrow({ where: { id: position.id } })).name, renamed)
  })

  await check('forms: per-position overnight template validates time and supports editing and restoration', async () => {
    await open('schedule&planning=templates')
    const section = page.locator('.planning-settings section').filter({ has: page.getByRole('heading', exact('Шаблоны смен')) })
    const title = 'Ночная приёмка'
    await button(section, 'Новый шаблон смены').click()
    const editor = page.locator('.planning-editor')
    await expect(editor).toBeVisible()
    await expect(editor.getByText('Документы', { exact: true })).toHaveCount(0)
    for (const input of await editor.getByRole('textbox').all()) {
      await expect(input).toHaveCSS('border-top-style', 'solid')
      await expect(input).toHaveCSS('border-top-width', '1px')
    }
    await record('template-dialog')
    const save = button(editor, 'Сохранить шаблон')
    const start = editor.getByRole('textbox', { name: /^Начало/ })
    await field(editor, 'Название шаблона').fill(title)
    await select(editor, 'Для должности', 'Старший мастер')
    await start.fill('25:00')
    await save.click()
    await expect(start).toHaveAttribute('aria-invalid', 'true')
    assert.equal(await prisma.shiftTemplate.count({ where: { locationId: mainPoint.id, name: title } }), 0)
    await start.fill('22:00')
    await field(editor, 'Окончание').fill('05:30')
    await editor.getByRole('checkbox', exact('Окончание на следующий день')).check()
    await submit('POST', '/schedule/templates', save, 201)
    const row = section.locator('.planning-items > div').filter({ hasText: title })
    await expect(row).toContainText('22:00–05:30 · следующий день')
    const template = await prisma.shiftTemplate.findFirstOrThrow({ where: { locationId: mainPoint.id, name: title } })
    assert(template.positionId)
    assert.equal(template.endDayOffset, 1)
    await record('overnight-template')
    await button(row, 'Изменить').click()
    await select(editor, 'Для должности', 'Общий для точки')
    await field(editor, 'Окончание').fill('06:00')
    await submit('PATCH', '/schedule/templates/' + template.id, save)
    await expect(row).toContainText('Для всей точки')
    await expect(row).toContainText('22:00–06:00')
    await button(row, 'Деактивировать').click()
    await expect(row).toContainText('Неактивен')
    await button(row, 'Восстановить').click()
    await expect(button(row, 'Деактивировать')).toBeEnabled()
    await open('schedule&planning=templates', otherPoint.id)
    await button(section, 'Новый шаблон смены').click()
    await expect(save).toBeVisible()
    await button(editor, 'Отмена').click()
    await expect(editor).toHaveCount(0)
    await expect(row).toHaveCount(0)
  })

  await check('forms: transfers and swaps each save automatic, approval-only and disabled modes', async () => {
    await open('schedule&planning=offers')
    const section = page.locator('.shift-offer-settings')
    const options = [['Автоматически', 'AUTO'], ['С согласованием', 'APPROVAL'], ['Выключено', 'DISABLED']]
    for (const [index, [label, mode]] of options.entries()) {
      const [swapLabel, swapMode] = options[(index + 1) % options.length]
      await select(section, 'Передача смены', label)
      await select(section, 'Обмен сменами', swapLabel)
      const save = button(section, 'Сохранить режимы')
      await submit('PUT', '/schedule/offer-settings', save)
      await expect(save).toBeDisabled()
      const current = await organization()
      assert.equal(current.shiftTransferMode, mode)
      assert.equal(current.shiftSwapMode, swapMode)
    }
    await page.reload()
    await expect(section.getByRole('combobox', exact('Передача смены'))).toContainText('Выключено')
    await expect(section.getByRole('combobox', exact('Обмен сменами'))).toContainText('Автоматически')
  })

  await check('forms: per-point monthly workload rejects invalid input, saves decimals and can be cleared', async () => {
    await open('schedule&planning=workload')
    const hours = page.getByRole('spinbutton', exact('Часов на сотрудника в календарный месяц'))
    const save = button(page, 'Сохранить норму')
    const point = () => prisma.organizationLocation.findUniqueOrThrow({ where: { id: mainPoint.id } })
    await hours.fill('745')
    await save.click()
    assert.equal(await hours.evaluate(input => input.validity.rangeOverflow), true)
    assert.equal((await point()).monthlyWorkMinutes, null)
    await hours.fill('162.5')
    await submit('PUT', '/schedule/workload', save, 204)
    await expect(save).toBeEnabled()
    assert.equal((await point()).monthlyWorkMinutes, 9750)
    await open('schedule&planning=workload', otherPoint.id)
    await expect(hours).toHaveValue('')
    await open('schedule&planning=workload')
    await expect(hours).toHaveValue('162.5')
    await hours.clear()
    await submit('PUT', '/schedule/workload', save, 204)
    await expect(save).toBeEnabled()
    assert.equal((await point()).monthlyWorkMinutes, null)
  })

  await check('forms: plan selection, renewal, cancellation and limit checks use the organization shown', async () => {
    const { createOrganization } = await import('../../src/server/organizations/organization-service.ts')
    const trial = await createOrganization(fixture.owner.id, {
      name: 'Организация для проверки тарифа', timezone: 'Europe/Moscow',
      firstLocation: { name: 'Единственная точка', city: 'Москва', address: 'Учебная, 1', timezone: 'Europe/Moscow' },
    })
    const current = page.locator('.subscription-current').getByRole('heading', { level: 3 })
    const modal = page.getByRole('dialog', { name: /тариф/ })
    const subscription = organizationId => prisma.organizationSubscription.findUniqueOrThrow({ where: { organizationId } })
    const selectPlan = async (label, organizationId, status = 200) => {
      await button(page, label).click()
      const [response] = await Promise.all([
        page.waitForResponse(item => item.request().method() === 'POST' && new URL(item.url()).pathname === `/api/organizations/${organizationId}/subscription/select`),
        button(modal, 'Подтвердить без оплаты').click(),
      ])
      await assertResponseStatus(response, status)
    }
    const scopedOrganization = url => url.pathname === `/api/organizations/${trial.id}`
      && url.searchParams.has('locationId')
    let scopedReadStarted = false
    const releaseOrganization = await holdRequests(page, scopedOrganization, () => {
      scopedReadStarted = true
      return true
    })
    try {
      // Navigate within the workspace so the route reads the saved default point.
      // Opening a dialog only updates local state and need not rerender the route.
      await page.goto(`${origin}/app/organizations/${trial.id}/settings?section=profile`)
      await button(page, 'Тариф').click()
      await expect(current).toHaveText('Бесплатный')
      await button(page, 'Подключить Бизнес').click()
      await expect.poll(() => scopedReadStarted).toBe(true)
      await expect(modal).toBeVisible()
      await button(modal, 'Отмена').click()
      await expect(modal).toBeHidden()
    } finally {
      await releaseOrganization()
    }
    assert.equal((await subscription(trial.id)).plan, 'FREE')
    await selectPlan('Подключить Команду', trial.id)
    await expect(current).toHaveText('Команда')
    const teamUntil = (await subscription(trial.id)).periodEnd
    await selectPlan('Продлить без оплаты', trial.id)
    await expect(modal).toBeHidden()
    assert(+((await subscription(trial.id)).periodEnd) > +teamUntil)
    await selectPlan('Подключить Бизнес', trial.id)
    await expect(current).toHaveText('Бизнес')
    await selectPlan('Выбрать Бесплатный', trial.id)
    await expect(current).toHaveText('Бесплатный')
    assert.equal((await subscription(trial.id)).periodEnd, null)

    await open('subscription')
    await expect(current).toHaveText('Бизнес')
    await selectPlan('Выбрать Бесплатный', org.id, 409)
    await expect(modal.getByRole('alert')).toBeVisible()
    await record('subscription-limit')
    await button(modal, 'Отмена').click()
    assert.equal((await subscription(org.id)).plan, 'BUSINESS')
    assert.equal(await prisma.organizationLocation.count({ where: { organizationId: org.id, archivedAt: null } }), 3)
  })

  await check('forms: closing a point requires a valid code and retains point history', async () => {
    await open('locations')
    const title = 'Мастерская на Набережной'
    const row = page.locator('.location-settings-item').filter({ hasText: title })
    const point = await prisma.organizationLocation.findFirstOrThrow({ where: { organizationId: org.id, name: title } })
    await button(row, 'Закрыть точку').click()
    const dialog = page.getByRole('dialog', exact(`Закрыть «${title}»?`))
    await submit('POST', '/locations/' + point.id + '/close/request', button(dialog, 'Получить код'), 202)
    const confirm = button(dialog, 'Закрыть точку')
    await expect(confirm).toBeDisabled()
    const code = await testCode(org.id, 'ARCHIVE_LOCATION')
    const codeInput = field(dialog, 'Код закрытия точки из письма')
    await enterCode(codeInput, code === '000000' ? '000001' : '000000')
    await submit('DELETE', '/locations/' + point.id, confirm, 400)
    await expect(dialog.getByRole('alert')).toBeVisible()
    assert.equal((await prisma.organizationLocation.findUniqueOrThrow({ where: { id: point.id } })).archivedAt, null)
    await enterCode(codeInput, code)
    await submit('DELETE', '/locations/' + point.id, confirm, 204)
    await expect(dialog).toBeHidden()
    await expect(row).toContainText('Закрыта')
    assert((await prisma.organizationLocation.findUniqueOrThrow({ where: { id: point.id } })).archivedAt)
    assert.equal((await prisma.organizationLocation.findUniqueOrThrow({ where: { id: mainPoint.id } })).archivedAt, null)
  })

  await check('forms: an organization deletion rejects a wrong code and leaves the other organizations accessible', async () => {
    const disposable = await createBusinessOrganization(fixture.owner.id, {
      name: 'Организация для проверки удаления', timezone: 'Europe/Moscow',
      firstLocation: { name: 'Единственная точка', city: 'Москва', address: 'Учебная, 1', timezone: 'Europe/Moscow' },
    })
    await page.goto(`${origin}/app/organizations/${disposable.id}/settings?section=locations`)
    await expect(button(page.locator('.location-settings-item'), 'Закрыть точку')).toBeDisabled()
    await button(page, 'Владение').click()
    await button(page, 'Получить код удаления').click()
    const codeInput = field(page, 'Код подтверждения удаления организации')
    await expect(codeInput).toBeVisible()
    const code = await testCode(disposable.id, 'DELETE_ORGANIZATION')
    const state = () => prisma.organization.findUniqueOrThrow({ where: { id: disposable.id } })
    await enterCode(codeInput, code === '000000' ? '000001' : '000000')
    await button(page, 'Удалить организацию').click()
    await expect(page.getByText('Код неверен или срок его действия истёк.', { exact: true }).first()).toBeVisible()
    assert.equal((await state()).deletedAt, null)
    await enterCode(codeInput, code)
    await button(page, 'Удалить организацию').click()
    await expect(page).toHaveURL(url => url.pathname === '/app')
    assert((await state()).deletedAt)
    assert.equal((await organization()).deletedAt, null)
    await open('profile')
    await expect(page.locator('.organization-profile-editor')).toBeVisible()
  })

  await check('forms: ownership transfer changes both roles and removes owner-only controls from the former owner', async () => {
    const candidate = await prisma.organizationMember.create({ data: { organizationId: org.id, userId: fixture.people[1].userId } })
    await prisma.locationMember.create({ data: { organizationId: org.id, locationId: mainPoint.id, memberId: candidate.id } })
    await open('access')
    await select(page, 'Новый владелец', /Тестовый 02/)
    const card = page.locator('.settings-card').filter({ has: page.getByRole('heading', exact('Передать владение')) })
    await submit('POST', '/ownership-transfer/request', button(card, 'Получить код'), 202)
    const code = await testCode(org.id, 'TRANSFER_OWNERSHIP')
    const codeInput = field(card, 'Код подтверждения передачи владения')
    await enterCode(codeInput, code === '000000' ? '000001' : '000000')
    await submit('POST', '/ownership-transfer/confirm', button(card, 'Подтвердить передачу'), 400)
    assert.equal((await prisma.organizationMember.findUniqueOrThrow({ where: { id: candidate.id } })).role, 'MEMBER')
    await enterCode(codeInput, code)
    await submit('POST', '/ownership-transfer/confirm', button(card, 'Подтвердить передачу'))
    const previous = await prisma.organizationMember.findUniqueOrThrow({ where: { organizationId_userId: { organizationId: org.id, userId: fixture.owner.id } }, include: { locationMemberships: true } })
    assert.equal((await prisma.organizationMember.findUniqueOrThrow({ where: { id: candidate.id } })).role, 'OWNER')
    assert.equal(previous.role, 'MEMBER')
    assert(previous.locationMemberships.filter(item => [mainPoint.id, otherPoint.id].includes(item.locationId)).every(item => item.role === 'ADMIN'))
    await open('access')
    await expect(page.getByRole('heading', exact('Настройки'))).toBeVisible()
    await expect(button(page, 'Владение')).toHaveCount(0)
    await expect(button(page, 'Получить код удаления')).toHaveCount(0)
  })
}
