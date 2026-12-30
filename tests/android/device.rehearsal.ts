import { captureEvent } from './capture-event.ts'
import { execFileSync } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'
import { _android } from 'playwright'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { prisma } from '../../src/server/db.ts'
import { passwordHash } from '../../src/server/auth/passwords.ts'
import { previewSelfExit, leaveOrganization } from '../../src/server/organizations/self-exit-service.ts'
import { testServer } from './server.ts'

// A local single-page document with no external assets.
function samplePdf() {
  const commands = '0 0 1 rg 20 20 80 80 re f'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 120 120] /Resources << >> /Contents 4 0 R >>',
    '<< /Length ' + commands.length + ' >>\nstream\n' + commands + '\nendstream',
  ]
  let pdf = '%PDF-1.4\n'
  const entries = objects.map((body, i) => {
    const offset = pdf.length
    pdf += i + 1 + ' 0 obj\n' + body + '\nendobj\n'
    return String(offset).padStart(10, '0') + ' 00000 n \n'
  })
  return Buffer.from(
    pdf +
      'xref\n0 5\n0000000000 65535 f \n' +
      entries.join('') +
      'trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n' +
      pdf.length +
      '\n%%EOF',
  )
}

test('Installed debug APK on a dedicated test emulator', async (t) => {
  const [device, ...others] = await _android.devices({ omitDriverInstall: true })
  assert(device && !others.length && device.serial().startsWith('emulator-'))
  const adb = (...args: string[]) =>
    execFileSync('adb', ['-s', device.serial(), ...args], { maxBuffer: 12e6 })
  const pkg = 'ru.staffly.app.debug'
  const { mail, base, close } = await testServer()
  const original = adb('reverse', '--list')
    .toString()
    .match(/ tcp:3001 (\S+)/)?.[1]
  t.after(async () => {
    close()
    if (original) adb('reverse', 'tcp:3001', original)
    else adb('reverse', '--remove', 'tcp:3001')
    await device.close()
    await prisma.$disconnect()
  })
  adb('reverse', 'tcp:3001', 'tcp:' + new URL(base).port)
  async function launch() {
    adb('shell', 'am', 'force-stop', pkg)
    await new Promise((resolve) => setTimeout(resolve, 1500))
    adb('shell', 'am', 'start', '-W', '-n', pkg + '/ru.staffly.app.MainActivity')
    const page = await (await device.webView({ pkg }, { timeout: 15000 })).page()
    page.setDefaultTimeout(7500)
    return page
  }
  let page = await launch()
  const email = 'demo@example.test'
  const password = 'Mobile test ONLY 853!'
  const snap = async (name: string) => {
    await page.waitForTimeout(500)
    mkdirSync('artifacts/android', { recursive: true })
    if (name.startsWith('requests-')) {
      const metrics = await page.evaluate(() => {
        const selectors = [
          '.workspace-line', '.rq-heading', '.request-list-toolbar', '.request-row', '.request-row__person',
          '.request-type-label', '.request-status', '.request-modal > header', '.request-form-purpose',
          '.request-form-point', 'label:has(textarea)', '.rq-upload button', '.rq-upload > div',
          '.dialog-form-actions .app-primary', '.request-summary-card', '.request-detail-person',
          '.rq-summary', '.request-detail-grid', '.request-type-choice-tools', '.request-type-choice-list button',
          '.request-filter-dialog-fields', '.rq-balance', '.vacation-overview', '.vacation-calendar',
        ]
        return { width: innerWidth, boxes: selectors.flatMap((selector) => {
          const el = document.querySelector(selector)
          if (!el) return []
          const {x,y,width,height} = el.getBoundingClientRect()
          return [[selector,...[x,y,width,height].map(Math.round)]]
        }) }
      })
      writeFileSync('artifacts/android/' + name + '.json', JSON.stringify(metrics))
    }
    writeFileSync('artifacts/android/' + name + '.png', adb('exec-out', 'screencap', '-p'))
  }
  try {
    await page.getByText('Войти с Яндекс ID').waitFor()
    await snap('welcome')
    await page.getByText('Зарегистрировать аккаунт').click()
    await page.locator('#terms:enabled').waitFor()
    await snap('register')
    await page.locator('input[type=email]').fill(email)
    await page.check('#terms')
    await page.check('#consent')
    await page.click('[type=submit]')
    await page.locator('[name=code]').waitFor()
    await snap('verify')
    await page.fill('[name=code]', mail.get(email)!)
    await page.fill('[name=password]', password)
    await page.fill('[name=confirmPassword]', password)
    await page.click('[type=submit]')
    await page.getByText('Ваши организации').waitFor()
    await snap('empty')
    const user = await prisma.user.findUniqueOrThrow({ where: { email } })
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await button('Создать организацию').click()
    await page.getByLabel('Название организации').fill('Маяк')
    await page.getByLabel('Название точки').fill('Центр')
    await button('Удалённо').click()
    await button('Часы работы').click()
    await snap('hours')
    await button('Создать организацию').click()
    await page.getByText('Маяк').waitFor()
    const org = await prisma.organization.findFirstOrThrow({ where: { createdByUserId: user.id } })
    const plan = {
      plan: 'BUSINESS',
      periodStart: new Date(),
      periodEnd: new Date(Date.now() + 86400000 * 30),
    }
    await prisma.organizationSubscription.upsert({
      where: { organizationId: org.id },
      create: { organizationId: org.id, ...plan },
      update: plan,
    })
    const location = await prisma.organizationLocation.findFirstOrThrow({ where: { organizationId: org.id } })
    const employee = await prisma.user.create({
      data: { email: 'team@example.test', firstName: 'Ирина', lastName: 'Белова', passwordHash: 'test' },
    })
    const member = await prisma.organizationMember.create({
      data: { organizationId: org.id, userId: employee.id },
    })
    await prisma.locationMember.create({
      data: { organizationId: org.id, memberId: member.id, locationId: location.id },
    })
    await prisma.organizationLocation.create({
      data: { organizationId: org.id, name: 'Набережная', city: '', address: '', timezone: 'Europe/Moscow' },
    })
    const login = await fetch(base + '/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    assert.equal(login.status, 200)
    const web = await login.json()
    const endpoint = base + '/organizations/' + org.id + '/events'
    const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + web.accessToken }
    const published = await fetch(endpoint + '?locationId=' + location.id, {
      method:'POST', headers, body: JSON.stringify({
        title:'Инвентаризация', description:'Сверка остатков на складе', typeLabel:'Проверка', place:'Склад',
        startDate:new Date(Date.now()+86400000*2).toISOString().slice(0,10), startTime:'09:00',
        endDate:new Date(Date.now()+86400000*2).toISOString().slice(0,10), endTime:'10:30',
        shared:false, locationIds:[location.id], audienceMode:'ALL',
      }),
    })
    assert.equal(published.status,201)
    const publishedId = (await published.json()).event.id
    await page.getByText('Маяк').click()
    await button('Настройки').waitFor()
    await page.locator('.workspace-line .brand').filter({ hasText: 'Staffly' }).waitFor()
    const eventShot = (id:string) => captureEvent(page,adb,id)
    await eventShot('evDash')
    await snap('dashboard')
    await page.getByText('Все события',{exact:true}).click()
    const card = page.locator('.ev-card').filter({hasText:'Инвентаризация'})
    await card.waitFor()
    await eventShot('events')
    await button('Фильтры').click()
    await page.getByText('Все даты',{exact:true}).filter({visible:true}).first().waitFor()
    await eventShot('evFilter')
    await page.getByRole('dialog',{name:'Фильтры'}).getByRole('button',{name:'Сбросить'}).click()
    await button('Календарь').click()
    await page.locator('.ev-calendar button[data-marked=true]').first().click()
    await page.locator('.ev-count').filter({hasText:'Фильтры · 1'}).waitFor()
    await eventShot('evCalendar')
    await page.locator('.ev-count button').filter({hasText:'Фильтры'}).click()
    await eventShot('filter-date')
    await page.getByRole('dialog',{name:'Фильтры'}).getByRole('button',{name:'Сбросить'}).click()
    await button('Фильтры').waitFor()
    await button('Календарь').click()
    await card.click()
    await button('Действия события').waitFor()
    await eventShot('evDetail')
    await button('История события').click()
    await eventShot('evHistory')
    await page.locator('.ev-history-row').first().waitFor()
    await page.locator('.ev-history header button').click()
    await page.locator('.ev-history').waitFor({state:'hidden'})
    await button('Действия события').click()
    await button('Редактировать').click()
    const title = page.locator('.ev-screen input[name=title]')
    await title.fill('Проверка склада')
    await eventShot('evEdit')
    await button('Сохранить изменения').click()
    await button('Действия события').waitFor()
    const fromWeb = async () => (await (await fetch(endpoint+'/'+publishedId+'?locationId='+location.id,{headers})).json()).event
    assert.equal((await fromWeb()).title,'Проверка склада')
    await button('Действия события').click()
    await button('Отменить событие').click()
    await eventShot('evCancel')
    const updated = await fromWeb()
    const changed = await fetch(endpoint+'/'+publishedId+'?locationId='+location.id,{
      method:'PATCH', headers, body:JSON.stringify({
        title:'Проверка склада после сверки', startDate:new Date(Date.now()+86400000*2).toISOString().slice(0,10),
        startTime:'09:00', shared:false, locationIds:[location.id], audienceMode:'ALL', revision:updated.revision,
      }),
    })
    assert.equal(changed.status,200)
    await page.locator('.ev-confirm .ev-submit').click()
    await page.locator('.ev-confirm [role=alert]').waitFor()
    await eventShot('evCancelError')
    assert.equal((await fromWeb()).status,'UPCOMING')
    await button('Вернуться').click()
    await page.locator('.ev-summary').filter({hasText:'Проверка склада после сверки'}).waitFor()
    await button('Действия события').click()
    await button('Отменить событие').click()
    await page.locator('.ev-confirm .ev-submit').click()
    await page.locator('.ev-screen [data-state=CANCELLED]').waitFor()
    await eventShot('evCancelled')
    assert.equal((await fromWeb()).status,'CANCELLED')
    await page.locator('.ev-bar button').first().click()
    await button('Прошедшие').click()
    await eventShot('evPast')
    await button('Предстоящие').click()
    await eventShot('evEmpty')
    await page.locator('.ev-empty button').filter({hasText:'Создать событие'}).click()
    await eventShot('evCreate')
    if (process.env.STAFFLY_EVENT_SIZES === '1') {
      await title.click()
      await page.waitForTimeout(600)
      await snap('event-keyboard')
      if (adb('shell', 'dumpsys', 'input_method').toString().includes('mInputShown=true')) {
        adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
        await page.waitForTimeout(350)
      }
    }
    await title.fill('Планёрка с телефона')
    await page.locator('.ev-bar button').first().click()
    await button('Сохранить черновик и выйти').click()
    await page.locator('.ev-title button').click()
    await button('Восстановить').waitFor()
    await eventShot('evDraft')
    await button('Восстановить').click()
    assert.equal(await title.inputValue(),'Планёрка с телефона')
    await page.locator('.ev-group button').filter({hasText:'Область события'}).click()
    await eventShot('evScope')
    await button('Готово').click()
    await page.locator('.ev-group button').filter({hasText:'Получатели'}).click()
    await eventShot('evAudience')
    await button('По ролям').click()
    await page.locator('.ev-role').first().waitFor()
    await eventShot('evRoles')
    await button('Готово · 0').click()
    await page.locator('.ev-group button').filter({hasText:'Получатели'}).click()
    await button('Конкретные сотрудники').click()
    await page.getByPlaceholder('Найти сотрудника').waitFor()
    await eventShot('evPeople')
    await page.getByPlaceholder('Найти сотрудника').fill('Ирина')
    await page.locator('.ev-sheet input[type=checkbox]').first().check()
    await eventShot('selected-people')
    await page.locator('.ev-sheet .ev-submit').click()
    await button('Опубликовать').click()
    await button('Действия события').waitFor()
    assert.equal(await prisma.organizationEvent.count({where:{organizationId:org.id,title:'Планёрка с телефона'}}),1)
    await page.locator('.ev-bar button').first().click()
    const searchEvents = page.getByPlaceholder('Поиск событий')
    await searchEvents.fill('Планёрка с телефона')
    await page.locator('.ev-card').filter({ hasText: 'Планёрка с телефона' }).waitFor()
    const fromPhone = await fetch(endpoint + '?locationId=' + location.id + '&search=' + encodeURIComponent('Планёрка с телефона'), { headers })
    assert.equal((await fromPhone.json()).events[0].title, 'Планёрка с телефона')
    for (let day = 10; day <= 20; day++) {
      const result = await fetch(endpoint + '?locationId=' + location.id, {
        method: 'POST', headers, body: JSON.stringify({
          title: 'Проверка страниц ' + day, startDate: '2038-05-' + day, startTime: '10:00',
          shared: false, locationIds: [location.id], audienceMode: 'ALL',
        }),
      })
      assert.equal(result.status, 201)
    }
    await searchEvents.fill('Проверка страниц')
    const paging = page.locator('nav.ev-count')
    await paging.getByText('Далее').click()
    await page.locator('.ev-card').filter({ hasText: 'Проверка страниц 20' }).waitFor()
    assert.equal(await page.locator('.ev-card').count(), 1)
    await paging.getByText('Назад').click()
    await page.locator('.ev-card').filter({ hasText: 'Проверка страниц 10' }).waitFor()
    assert.equal(await page.locator('.ev-card').count(), 10)
    await searchEvents.fill('')
    await button('Заявки').click()
    await page.locator('.rq-create button').click()
    await page.locator('.request-type-choice-group').first().waitFor()
    await snap('requests-choose')
    await page.locator('.request-type-choice-group button').filter({ hasText: 'Другое' }).click()
    const comment = page.getByPlaceholder('Опишите детали заявки')
    await comment.waitFor()
    const upload = page.locator('.rq-upload')
    await upload.getByText('0 из 5').waitFor()
    const inset = await upload.evaluate((element) => element.getBoundingClientRect().left)
    assert(inset >= 16, 'У формы заявки должны быть боковые отступы')
    await snap('requests-create')
    await comment.fill('Прошу предоставить доступ к обучению')
    const file = page.locator('.request-form-dialog input[type=file]')
    await file.setInputFiles({ name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from('test') })
    await button('Отправить заявку').click()
    await page.getByText('Доступны PDF, JPEG, PNG и WebP.').first().waitFor()
    assert.equal(await prisma.organizationRequest.count({ where: { organizationId: org.id } }), 0)
    await page.locator('.staffly-file-picker__files button').first().click()
    await file.setInputFiles({
      name: 'пример.png',
      mimeType: 'image/png',
      buffer: adb('exec-out', 'screencap', '-p'),
    })
    await file.setInputFiles({ name: 'пример.pdf', mimeType: 'application/pdf', buffer: samplePdf() })
    await button('Отправить заявку').click()
    const row = page.locator('.request-row').filter({ hasText: 'Прошу предоставить доступ' })
    await row.waitFor({ timeout: 15000 })
    const savedRequest = await prisma.organizationRequest.findFirstOrThrow({
      where: {
        organizationId: org.id,
        locationId: location.id,
        comment: 'Прошу предоставить доступ к обучению',
      },
      include: { attachments: true },
    })
    assert.equal(savedRequest.attachments.length, 2)
    assert.equal(savedRequest.status, 'PENDING')
    await snap('requests-mine')
    await button('Фильтры').click()
    await page.locator('.request-filters-dialog').waitFor()
    await snap('requests-filter')
    await page.locator('.request-filters-dialog button[aria-label="Показывать по"]').click()
    await page.getByRole('option', { name: '10', exact: true }).click()
    await button('Готово').click()
    await button('Фильтры').click()
    assert.equal(
      (await page.locator('.request-filters-dialog button[aria-label="Показывать по"]').innerText()).trim(),
      '10',
    )
    await button('Готово').click()
    await row.click()
    await page.locator('.request-attachment').first().waitFor()
    await page.getByRole('heading', { name: 'Карточка заявки' }).waitFor()
    assert(await page.locator('.request-summary-card').evaluate((card) =>
      card.querySelector('.rq-summary')!.getBoundingClientRect().top <
      card.querySelector('.request-detail-person')!.getBoundingClientRect().top,
    ), 'Статус и тип должны находиться над автором')
    const dates = page.locator('.rq-dates summary')
    await dates.click()
    const sizes = await page.locator('.request-summary-card .request-detail-grid > div').evaluateAll(
      (rows) => rows.map((row) => row.getBoundingClientRect().height),
    )
    assert(sizes.length >= 3 && sizes.every((height) => height >= 40), 'Строки дат и точки сжались')
    await dates.click()
    await snap('requests-card')
    await page.locator('.request-attachment summary').filter({ hasText: 'пример.png' }).click()
    await page
      .locator('.request-attachment')
      .filter({ hasText: 'пример.png' })
      .getByText('Посмотреть', { exact: true })
      .click()
    await page.locator('.request-preview img').waitFor()
    await button('Закрыть просмотр').click()
    await page.locator('.request-attachment summary').filter({ hasText: 'пример.pdf' }).click()
    await page
      .locator('.request-attachment')
      .filter({ hasText: 'пример.pdf' })
      .getByText('Посмотреть', { exact: true })
      .click()
    await page.locator('.request-preview canvas').waitFor({ timeout: 15000 })
    await snap('requests-pdf')
    await page.keyboard.press('Escape')
    if (await page.locator('.request-detail-dialog').isVisible()) await page.keyboard.press('Escape')
    await page.locator('.request-detail-dialog').waitFor({ state: 'detached' })
    for (const [name, selector, screenshot] of [
      ['Подмены', '.requests-workspace', 'staffing'],
      ['На рассмотрении', '.request-list-area', 'incoming'],
      ['Архив заявок', '.requests-workspace', 'archive'],
      ['Отпуска и сбор дат', '.vacation-calendar', 'vacations'],
      ['Передача и обмен', '.request-offers', 'offers'],
      ['Настройки заявок', '.request-type-row', 'settings'],
    ]) {
      await button('Разделы заявок').click()
      if (screenshot === 'staffing') await snap('requests-menu')
      await page.locator('.rq-sections a').filter({ hasText: name }).click()
      await page.locator(selector).first().waitFor()
      await snap('requests-' + screenshot)
      if (screenshot === 'incoming') {
        await button('Фильтры').click()
        await page.locator('.request-filters-dialog').waitFor()
        await snap('requests-incoming-filter')
        await button('Готово').click()
      }
      assert.equal(await page.getByText(/Сервер отклонил запрос|Недоступная операция/).count(), 0)
    }
    await page.locator('.rq-back').waitFor()
    adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
    await page.locator('.rq-back').waitFor({ state: 'detached' })
    // Resolve the APK submission from an independent browser session.
    const result = await fetch(
      base +
        '/organizations/' +
        org.id +
        '/requests/' +
        savedRequest.id +
        '/approve?locationId=' +
        location.id,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + web.accessToken },
        body: JSON.stringify({ comment: 'Доступ предоставлен' }),
      },
    )
    assert.equal(result.status, 200)
    await button('Разделы заявок').click()
    await page.locator('.rq-sections a').filter({ hasText: 'Мои заявки' }).click()
    await row.locator('.request-status--approved').waitFor()
    await snap('requests-approved')
    if (process.env.STAFFLY_RQ_SIZES === '1') {
      const initial = adb('shell', 'wm', 'size').toString().match(/Override size: (\d+x\d+)/)?.[1]
      try {
        for (const [size, label] of [['560x1260', 'compact'], ['1400x2100', 'tablet']]) {
          adb('shell', 'wm', 'size', size)
          await page.waitForFunction((width) => Math.abs(innerWidth - width) < 3, label === 'tablet' ? 800 : 320)
          for (const mode of ['light', 'dark']) {
            await page.evaluate((theme) => { document.documentElement.dataset.theme = theme }, mode)
            await row.waitFor()
            assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
            await snap('requests-' + label + '-' + mode)
          }
        }
      } finally {
        adb('shell', 'wm', 'size', initial ?? 'reset')
        await page.evaluate(() => { document.documentElement.dataset.theme = 'light' })
      }
    }
    await button('Расписание').click()
    await page.locator('.schedule-day').first().waitFor()
    assert.equal(await page.locator('.schedule-day').count(), 7)
    await snap('schedule-week')
    await button('Добавить смену').click()
    await page.locator('.shift-form__fields').waitFor()
    await snap('schedule-create')
    await page.locator('.shift-form .employee-picker button[role=combobox]').click()
    const search = page.getByLabel('Поиск сотрудника', { exact: true })
    await search.fill('никого-нет-123')
    await page.locator('.staffly-select__empty').waitFor()
    await search.fill('demo')
    await page.locator('.staffly-select__options [role=option]').filter({ hasText: 'demo' }).first().click()
    const pause = page.getByLabel('Перерыв, мин')
    await pause.fill('600')
    await button('Создать смену').click()
    await page
      .locator('.shift-form .form-inline-error')
      .filter({ hasText: 'Перерыв должен быть короче смены' })
      .waitFor()
    assert.equal(await prisma.workShift.count({ where: { organizationId: org.id } }), 0)
    await pause.fill('30')
    await button('Создать смену').click()
    await page.locator('.shift-form__fields').waitFor({ state: 'detached' })
    assert.equal(
      await prisma.workShift.count({
        where: { organizationId: org.id, locationId: location.id, breakMinutes: 30 },
      }),
      1,
    )
    await page.locator('.schedule-preview-shift').first().waitFor()
    await snap('schedule-saved')
    await button('Разделы расписания').click()
    await snap('schedule-sections')
    await button('Настроить Excel').click()
    await page.locator('.report-dialog').waitFor()
    await page.locator('.sc-report-content > .app-primary').waitFor()
    await snap('schedule-report')
    await page.getByText('Посмотреть перед выгрузкой', { exact: true }).click()
    await page.locator('.report-workbook').waitFor()
    await page.locator('.report-workbook').getByText('demo', { exact: true }).first().waitFor()
    await snap('schedule-preview')
    await page.keyboard.press('Escape')
    await page.locator('.report-dialog').waitFor({ state: 'detached' })
    for (const [tab, heading, file] of [
      ['Рабочее время', 'Рабочее время', 'work-time'],
      ['Статистика', 'Статистика смен', 'statistics'],
      ['История смен', 'История смен', 'history'],
      ['Табель', 'Табель рабочего времени', 'timesheet'],
      ['Согласование графика', 'Согласование графика', 'drafts'],
      ['Потребность', 'Потребность в сотрудниках', 'demand'],
    ]) {
      if (!(await page.locator('.sc-links').isVisible())) await button('Разделы расписания').click()
      await page
        .locator('.sc-links [title="' + tab + '"]')
        .first()
        .click()
      await page.locator('.sc-tools strong').filter({ hasText: tab }).waitFor()
      await page
        .locator('.sc-app .workspace-page-heading')
        .filter({ hasText: heading })
        .waitFor({ state: 'attached' })
      await page.locator('.sc-app > section').first().waitFor()
      if (file === 'timesheet') {
        await page.locator('.sheet-tools').getByText('Правила расчёта').waitFor()
        await page.locator('.sheet-tools').getByText('Настроить Excel').waitFor()
      }
      if (file === 'statistics') {
        await page.locator('.work-time-breakdown summary').click()
        await page.getByText('Отклонение по подтверждённым').waitFor()
      }
      await snap('schedule-' + file)
      assert.equal(
        await page
          .locator('.sc-app')
          .getByText(/Сервер отклонил запрос|Недоступная операция/)
          .count(),
        0,
      )
    }
    await page.locator('.sc-app a').filter({ hasText: 'Включить в настройках' }).click()
    await page.locator('.planning-settings').waitFor()
    await snap('schedule-settings')
    const coverage = page.getByRole('switch', { name: 'Потребность и покрытие' })
    assert.equal(await coverage.getAttribute('aria-checked'), 'false')
    await coverage.click()
    await page
      .locator('.planning-settings [aria-label="Потребность и покрытие"][aria-checked=true]:enabled')
      .waitFor()
    await page.locator('.sc-back').click()
    await page.locator('.schedule-day').first().waitFor()
    const former = await prisma.user.create({ data: { email: 'former@example.test' } })
    const departing = await prisma.organizationMember.create({
      data: { organizationId: org.id, userId: former.id },
    })
    await prisma.locationMember.create({
      data: { organizationId: org.id, memberId: departing.id, locationId: location.id },
    })
    const start = new Date(Date.now() + 7 * 86400000)
    const orphan = await prisma.workShift.create({
      data: {
        organizationId: org.id,
        locationId: location.id,
        memberId: departing.id,
        createdByMemberId: (
          await prisma.organizationMember.findFirstOrThrow({
            where: { userId: user.id, organizationId: org.id },
          })
        ).id,
        scheduledStartAt: start,
        scheduledEndAt: new Date(+start + 3600000),
      },
    })
    const departure = await previewSelfExit(former.id, org.id)
    await leaveOrganization(former.id, org.id, departure.employmentPeriodId)
    await button('Следующий период').click()
    await page.locator('.unassigned-shifts-notice a').click()
    await button('Подобрать замену').click()
    await page.locator('.self-exit-search input').fill('Белова')
    await page.locator('.self-exit-candidates label').filter({ hasText: 'Белова' }).click()
    await snap('schedule-replacement')
    await button('Назначить').click()
    await page.getByText('Смен, требующих замены, нет.').waitFor()
    const replaced = await prisma.workShift.findUniqueOrThrow({ where: { id: orphan.id } })
    assert.equal(replaced.memberId, member.id)
    assert.equal(replaced.status, 'SCHEDULED')
    assert.equal(replaced.selfExitId, null)
    await page.keyboard.press('Escape')
    await page.locator('.left-shifts-list').waitFor({ state: 'detached' })
    await button('Главная').click()
    await page.locator('.workspace-line .plan').click()
    await snap('tariff')
    await button('Закрыть').click()
    await button('Ещё').click()
    await snap('more')
    await button('Сотрудники').click()
    await page.locator('.member-profile-trigger').filter({ hasText: 'Белова' }).waitFor()
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => {
        document.documentElement.dataset.theme = t
      }, theme)
      await snap('team-' + theme)
      if (theme === 'light') {
        await button('Ещё').click()
        await page.locator('.point').click()
        await snap('team-points-light')
        await page.keyboard.press('Escape')
        await page.locator('.moreBox').waitFor({ state: 'detached' })
      }
      await page.click('.team-filter')
      await page.getByText('Показать · 2').waitFor()
      await snap('filters-' + theme)
      await page.locator('.team-panel header button').click()
      await page.locator('.member-row').filter({ hasText: 'Белова' }).locator('.member-more').click()
      await snap('menu-' + theme)
      await page.locator('.member-actions-menu button').first().click()
      const actions = page.locator('.member-row').filter({ hasText: 'Белова' }).locator('.member-more')
      for (const [label, selector, file] of [
        ['Назначить должности', '.member-positions-dialog', 'positions'],
        ['Настроить доступ', '.access-member-dialog', 'access'],
        ['Назначить в точку', '.member-assignment-dialog', 'assign'],
        ['Убрать из точки', '.member-departure', 'remove'],
        ['Исключить из организации', '.member-departure', 'exclude'],
      ]) {
        await actions.click()
        await page.locator('.member-actions-menu button').filter({ hasText: label }).click()
        await page.locator(selector).waitFor()
        if (selector === '.member-departure') await page.getByText('1. Последствия').waitFor()
        await snap(file + '-' + theme)
        if (file === 'exclude') {
          await button('К сменам').click()
          await page.getByText('2. Смены').waitFor()
          await snap('shifts-' + theme)
          await button('Отменить все доступные').click()
          await page.getByLabel('Причина отмены смен').fill('Проверка последствий ухода')
          await button('К проверке').click()
          await page.getByText('3. Итоговая проверка').waitFor()
          await snap('review-' + theme)
        }
        await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
        if (file === 'exclude') await button('Выйти без сохранения').click()
        await page.locator(selector).waitFor({ state: 'detached' })
      }
      await page.locator('.member-profile-trigger').filter({ hasText: 'Белова' }).click()
      await page.locator('.member-profile-heading').waitFor()
      await snap('profile-' + theme)
      for (const tab of ['Время', 'Заявки', 'Кадры']) {
        await page
          .getByRole('navigation', { name: 'Разделы профиля' })
          .getByRole('button', { name: tab, exact: true })
          .click()
        await page.locator('.member-profile-content[aria-busy=false]').waitFor()
        await snap('team-' + tab + '-' + theme)
      }
      await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
      await page.locator('.member-profile-overlay').waitFor({ state: 'detached' })
      await button('Архив сотрудников').click()
      await page.locator('.member-archive-page').waitFor()
      await snap('archive-' + theme)
      await page.locator('.members-navigation button').first().click()
      await page.locator('.workspace-page-heading .app-primary').click()
      await page.locator('.member-invitations-content').waitFor()
      await snap('invite-' + theme)
      await page.getByRole('tab', { name: 'По коду' }).click()
      if (theme === 'light') await button('Создать код').click()
      await page.locator('.invite-code-card').waitFor()
      await snap('code-' + theme)
      await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
      await page.locator('.member-invitations-content').waitFor({ state: 'detached' })
    }
    await button('Ещё').click()
    await page.locator('.point').click()
    await snap('team-points')
    await button('Набережная').click()
    await button('Ещё').click()
    await page.locator('.point').filter({ hasText: 'Набережная' }).waitFor()
    await page.locator('.member-profile-trigger').first().waitFor()
    await page.locator('.point').click()
    await button('Центр').click()
    await button('Ещё').click()
    await page.locator('.point').filter({ hasText: 'Центр' }).waitFor()
    await page.locator('.moreBox').waitFor()
    await button('Сменить организацию').click()
    await button('Настройки аккаунта').click()
    await button('Личный профиль').click()
    await snap('profile')
    await button('Редактировать').click()
    await page.getByLabel('Имя', { exact: true }).fill('Ирина')
    await page.getByLabel('Телефон', { exact: true }).fill('8 900 000 00 01')
    await page.getByLabel('О себе', { exact: true }).fill('Проверка профиля')
    await snap('edit-profile')
    await button('Сохранить').click()
    await button('Редактировать').waitFor()
    await page.getByText('Проверка профиля', { exact: true }).waitFor()
    const saved = await prisma.user.findUniqueOrThrow({ where: { id: user.id } })
    assert.equal(saved.phone, '+79000000001')
    assert.equal(saved.bio, 'Проверка профиля')
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).firstName, 'Ирина')
    await button('Назад').click()
    await button('Назад').click()
    await page.getByText('Маяк').waitFor()
    await snap('organizations')
    // A failed refresh must preserve the encrypted session without displaying stale data.
    adb('reverse', 'tcp:3001', 'tcp:1')
    page = await launch()
    await page.getByRole('alert').waitFor({ timeout: 25000 })
    assert.equal(await page.getByText('Маяк').count(), 0)
    adb('reverse', 'tcp:3001', 'tcp:' + new URL(base).port)
    await page.getByText('Повторить', { exact: true }).click()
    await page.getByText('Маяк').waitFor()
    await page.click('[aria-label="Настройки аккаунта"]')
    await snap('settings')
    await button('Уведомления').click()
    await button('Почта').click()
    await page.getByText('Рабочие письма', { exact: true }).waitFor()
    await snap('alerts')
    await button('Назад').click()
    await button('Безопасность').click()
    await button('Изменить пароль').click()
    await page.getByLabel('Текущий пароль').fill('incorrect')
    await page.getByLabel('Новый пароль').fill('Security Android TEST 123!')
    await page.getByLabel('Повторите пароль').fill('Security Android TEST 123!')
    await button('Изменить пароль').click()
    await page.getByRole('alert').filter({ hasText: 'Текущий пароль указан неверно' }).waitFor()
    await button('Назад').click()
    await button('Назад').click()
    await button('Устройства').click()
    await page.getByText('Android · Staffly · Сейчас').waitFor()
    await page.click('[aria-label="Назад"]')
    await page.getByText('Выйти из аккаунта', { exact: true }).click()
    await page.getByText('Выйти', { exact: true }).click()
    await page.getByText('Войти через почту').click()
    await page.getByText('Забыли пароль?').waitFor()
    await snap('login')
    await page.fill('[name=email]', email)
    await page.fill('[name=password]', password + 'x')
    await page.click('[type=submit]')
    await page.getByRole('alert').waitFor()
    await page.fill('[name=password]', password)
    await page.click('[type=submit]')
    await page.getByText('Маяк').waitFor()
    await page.click('[aria-label="Настройки аккаунта"]')
    await page.getByText('Выйти из аккаунта', { exact: true }).click()
    await page.getByText('Выйти', { exact: true }).click()
    await page.getByText('Войти через почту').click()
    await page.getByText('Забыли пароль?').waitFor()
    const secondEmail = 'second@example.test'
    const second = await prisma.user.create({
      data: { email: secondEmail, emailVerifiedAt: new Date(), passwordHash: await passwordHash(password) },
    })
    await prisma.organization.create({
      data: {
        name: 'Север',
        timezone: 'Europe/Moscow',
        createdByUserId: second.id,
        members: { create: { userId: second.id, role: 'OWNER' } },
      },
    })
    await page.fill('[name=email]', secondEmail)
    await page.fill('[name=password]', password)
    await page.click('[type=submit]')
    await page.getByText('Север').waitFor()
    assert.equal(await page.getByText('Маяк').count(), 0)
    page = await launch()
    await page.getByText('Север').waitFor()
    assert.equal(await page.getByText('Маяк').count(), 0)
    await prisma.authSession.updateMany({ where: { userId: second.id }, data: { revokedAt: new Date() } })
    await page.click('[aria-label="Обновить список"]')
    await page.getByText('Войти через почту').click()
    await page.getByText('Забыли пароль?').waitFor()
    assert.equal(await page.getByText('Север').count(), 0)
  } catch (e) {
    if (!page.isClosed()) console.log(await page.locator('body').innerText())
    throw e
  }
})
