import { execFileSync } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'
import { _android } from 'playwright'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { prisma } from '../../src/server/db.ts'
import { passwordHash } from '../../src/server/auth/passwords.ts'
import { previewSelfExit, leaveOrganization } from '../../src/server/organizations/self-exit-service.ts'
import { testServer } from './server.ts'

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
    await page.getByText('Маяк').click()
    await button('Настройки').waitFor()
    await page.locator('.workspace-line .brand').filter({ hasText: 'Staffly' }).waitFor()
    await snap('dashboard')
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
