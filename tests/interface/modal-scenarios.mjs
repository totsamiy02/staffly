export async function modalScenarios({ page, origin, fixture, capture }) {
  const base = `/app/organizations/${fixture.org.id}`
  await checkScheduleDayLinks({ page, origin, base, fixture, capture })
  const cases = [
    ['event-form', base + '/events', /Создать событие/],
    ['document-form', base + '/documents', /Загрузить документ/],
    ['folder-form', base + '/documents', /Создать папку/],
    ['shift-form', base + '/schedule', /Добавить смену/],
    ['report-form', base + '/schedule/timesheet', /Открыть предпросмотр/],
    ['location-form', base + '/settings?section=locations', /Добавить точку/],
    ['role-form', base + '/settings?section=roles', /Создать роль/, '.access-role-page'],
    ['request-type', base + '/requests?tab=mine', /Создать заявку/],
  ]
  for (const [name, route, button, inline] of cases) {
    await page.goto(origin + route, { waitUntil: 'domcontentloaded' })
    await page.locator('main:not(.app-loading):not(.route-loading)').first().waitFor()
    if (name === 'report-form') await page.getByRole('button', { name: 'Настраиваемые отчёты', exact: true }).click()
    const trigger = page.getByRole('button', { name: button }).first()
    try {
      await trigger.waitFor({ timeout: 10000 }); await trigger.focus(); await page.keyboard.press('Enter')
      if (inline) {
        const editor = page.locator(inline)
        await editor.waitFor()
        await page.waitForFunction(() => {
          const heading = document.querySelector('.access-editor-heading')
          const topbar = document.querySelector('.app-topbar')
          return heading && topbar && document.activeElement === heading && heading.getBoundingClientRect().top >= topbar.getBoundingClientRect().bottom
        })
        const picker = editor.getByRole('combobox', { name: 'Модуль разрешений', exact: true })
        if (page.viewportSize().width <= 700) {
          await picker.focus()
          await page.keyboard.press('Enter')
          const search = page.getByRole('combobox', { name: 'Поиск модуля', exact: true })
          await search.fill('табе')
          await page.keyboard.press('Enter')
          if (!(await picker.innerText()).includes('Табель')) throw new Error('Mobile picker did not keep the selected module visible')
          await picker.click()
          await search.waitFor()
          await page.keyboard.press('Escape')
          if (!(await picker.evaluate(element => element === document.activeElement))) throw new Error('Module picker did not restore keyboard focus')
        } else {
          await editor.getByRole('button', { name: /^Табель/ }).click()
        }
        await editor.getByRole('heading', { name: 'Табель', exact: true }).waitFor()
        await capture(name, page)
        continue
      }
      const dialog = page.locator('[aria-modal=true]').last()
      await dialog.waitFor({ timeout: 5000 })
      await capture(name, page)
      if (name === 'document-form') {
        const summary = dialog.locator('.document-audience-preview summary')
        await summary.waitFor(); await summary.focus(); await page.keyboard.press('Enter')
        await capture('document-form-audience', page)
      }
      const count = await dialog.locator('button:visible,input:visible,textarea:visible,[tabindex="0"]:visible').count()
      let trapped = true
      for (let index = 0; index < Math.min(count + 3, 45); index++) {
        await page.keyboard.press('Tab')
        if (!await dialog.evaluate(element => element.contains(document.activeElement))) { trapped = false; break }
      }
      if (!trapped) throw new Error('Keyboard focus escaped the dialog')
      const popup = await page.locator('[role=tooltip]:visible,[role=listbox]:visible,.staffly-calendar:visible,.staffly-month-popup:visible').count()
      await page.keyboard.press('Escape')
      if (popup && await dialog.isVisible()) await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'hidden', timeout: 5000 })
      if (!await trigger.evaluate(element => element === document.activeElement)) throw new Error('Dialog did not restore focus to its trigger')
    } catch (error) { await capture(name, page, error.message) }
  }
  for (const [name, label] of [['vacation', 'Отпуск'], ['day-off', 'Отгул'], ['absence-message', 'Сообщить об отсутствии'], ['absence', 'Освобождение от работы'], ['propose-shift', 'Предложить смену'], ['change-shift', 'Изменение смены'], ['other', 'Другое']]) {
    await page.goto(origin + base + '/requests?tab=mine')
    const trigger = page.getByRole('button', { name: 'Создать заявку', exact: true }).first()
    try {
      await trigger.waitFor(); await trigger.focus(); await page.keyboard.press('Enter')
      const choice = page.locator('.request-type-choice-list button').filter({ has: page.getByText(label, { exact: true }) })
      await choice.waitFor(); await choice.focus(); await page.keyboard.press('Enter')
      const dialog = page.locator('.request-form-dialog'); await dialog.waitFor()
      await capture(`request-${name}-form`, page)
      await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'hidden' })
      if (!await trigger.evaluate(e => e === document.activeElement)) throw new Error('Request form did not restore focus')
    } catch (error) { await capture(`request-${name}-form`, page, error.message) }
  }
  await page.goto(origin + base + '/requests?tab=incoming')
  try {
    const trigger = page.locator('.request-row > .staffly-action-surface__open').first()
    await trigger.waitFor(); await trigger.focus(); await page.keyboard.press('Enter')
    const dialog = page.locator('.request-detail-dialog'); await dialog.waitFor()
    await capture('request-detail', page)
    await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'hidden' })
  } catch (error) { await capture('request-detail', page, error.message) }
  await page.goto(origin + base + '/employees')
  try {
    const trigger = page.locator('.member-profile-trigger').first()
    await trigger.waitFor(); await trigger.focus(); await page.keyboard.press('Enter')
    const dialog = page.locator('[aria-modal=true]').last(); await dialog.waitFor()
    await capture('employee-profile', page)
    await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'hidden' })
  } catch (error) { await capture('employee-profile', page, error.message) }
}

async function checkScheduleDayLinks({ page, origin, base, fixture, capture }) {
  const schedule = base + '/schedule'
  const month = fixture.draft.fromDate.toISOString().slice(0, 7)
  const day = `${month}-12`
  const link = `${origin}${schedule}?month=2025-01&day=${day}`
  const scheduleRequest = url => url.pathname === `/api${schedule.slice('/app'.length)}`
  const responseGate = Promise.withResolvers()
  const delaySchedule = async route => {
    await responseGate.promise
    await route.continue()
  }
  await page.route(scheduleRequest, delaySchedule)
  try {
    await page.goto(link)
    const dialog = page.getByRole('dialog', { name: /Расписание на день:/ })
    await dialog.waitFor()
    const falseEmpty = await dialog.getByText('Свободный день', { exact: true }).isVisible()
    const pending = await dialog.getByRole('status').filter({ hasText: 'Загружаем расписание' }).isVisible()
    await capture('schedule-day-loading', page, pending && !falseEmpty ? undefined : 'The day dialog presented a pending schedule as empty.')
    responseGate.resolve()
    await dialog.locator('.day-schedule-card').first().waitFor()
    await capture('schedule-day-loaded', page)
    await dialog.getByRole('button', { name: 'Закрыть расписание дня' }).click()
    await dialog.waitFor({ state: 'hidden' })
    if (new URL(page.url()).searchParams.has('day')) throw new Error('Closing a linked day left the dialog in the URL.')
  } finally {
    responseGate.resolve()
    await page.unroute(scheduleRequest, delaySchedule)
  }

  const failSchedule = route => route.abort('failed')
  await page.route(scheduleRequest, failSchedule)
  try {
    await page.goto(link)
    const dialog = page.getByRole('dialog', { name: /Расписание на день:/ })
    await dialog.getByRole('alert').filter({ hasText: 'Не удалось загрузить расписание' }).waitFor()
    await capture('schedule-day-error', page)
    await page.unroute(scheduleRequest, failSchedule)
    await dialog.getByRole('button', { name: 'Повторить', exact: true }).click()
    await dialog.locator('.day-schedule-card').first().waitFor()
  } finally {
    await page.unroute(scheduleRequest, failSchedule)
  }

  await page.goto(`${origin}${schedule}?month=${month}&day=${month}-32`)
  const content = page.locator('.schedule-page,.workspace-problem').first()
  await content.waitFor()
  await content.scrollIntoViewIfNeeded()
  const calendar = await page.getByRole('heading', { name: 'Расписание', exact: true }).isVisible()
  const dialog = await page.getByRole('dialog', { name: /Расписание на день:/ }).isVisible()
  await capture('schedule-day-invalid-date', page, calendar && !dialog ? undefined : 'An invalid day link prevented the calendar from loading.')
}
