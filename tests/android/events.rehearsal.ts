import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { _android } from 'playwright'
import { prisma } from '../../src/server/db.ts'
import { passwordHash } from '../../src/server/auth/passwords.ts'
import { createBusinessOrganization } from '../support/business-organization.ts'
import { saveAccessRole, saveMemberAccess } from '../../src/server/organizations/access/access-service.ts'
import { locationContext } from '../../src/server/organizations/location-context.ts'
import { createEvent, updateEvent } from '../../src/server/events/service.ts'
import { eventBody } from '../../src/server/events/schemas.ts'
import { testServer } from './server.ts'
import { captureEvent } from './capture-event.ts'

// Local APK only. The test server can hold or reject selected requests to exercise
// transient states. Successful responses and access checks use the real routers.
test('Android event role boundaries, notifications, conflicts and recovery', async (t) => {
  const [device, ...others] = await _android.devices({ omitDriverInstall: true })
  assert(device && !others.length && device.serial().startsWith('emulator-'))
  const adb = (...args: string[]) =>
    execFileSync('adb', ['-s', device.serial(), ...args], { maxBuffer: 12e6 })
  const pkg = 'ru.staffly.app.debug'
  let failure = '',
    hold = '',
    release = () => {}
  const { base, close } = await testServer(0, undefined, (req, res, next) => {
    const key = req.path.endsWith('/events')
      ? req.method === 'POST'
        ? 'save'
        : req.query.from
          ? 'calendar'
          : 'list'
      : req.path.endsWith('/events/members')
        ? 'members'
        : req.path.includes('/events/')
          ? 'detail'
          : req.path.endsWith('/locations')
            ? 'points'
            : 'other'
    if (key === hold) {
      release = () => {
        release = () => {}
        hold = ''
        next()
      }
      return
    }
    if (key === failure) {
      res.status(503).json({ message: 'Временная ошибка загрузки', code: 'SERVICE_UNAVAILABLE' })
      return
    }
    next()
  })
  const prior = adb('reverse', '--list')
    .toString()
    .match(/ tcp:3001 (\S+)/)?.[1]
  t.after(async () => {
    release()
    close()
    if (prior) adb('reverse', 'tcp:3001', prior)
    else adb('reverse', '--remove', 'tcp:3001')
    await device.close()
    await prisma.$disconnect()
  })
  adb('reverse', 'tcp:3001', 'tcp:' + new URL(base).port)
  const password = 'Android test events 987!'
  const email = 'events-reader@example.test'
  const account = async (email: string) =>
    prisma.user.create({
      data: {
        email,
        emailVerifiedAt: new Date(),
        firstName: 'Александра',
        lastName: 'Волкова',
        passwordHash: await passwordHash(password),
      },
    })
  const owner = await account('events-owner@example.test'),
    reader = await account(email)
  const org = await createBusinessOrganization(owner.id, {
    name: 'События команды',
    description: null,
    timezone: 'Europe/Moscow',
    firstLocation: { name: 'Центр', city: 'Москва', address: '', timezone: 'Europe/Moscow' },
    locations: [{ name: 'Садовая', city: 'Москва', address: '', timezone: 'Europe/Moscow' }],
  })
  const point = org.locations[0].id
  const member = await prisma.organizationMember.create({
    data: { organizationId: org.id, userId: reader.id },
  })
  await prisma.locationMember.create({
    data: { organizationId: org.id, locationId: point, memberId: member.id },
  })
  const grant = async (permissions: ('events.edit' | 'events.cancel' | 'events.create')[]) =>
    locationContext.run({ organizationId: org.id, locationId: point }, async () => {
      const role = await saveAccessRole(owner.id, org.id, null, {
        name: 'Роль ' + permissions.length + ' ' + permissions[0]?.split('.')[1],
        description: '',
        permissions: ['events.view', ...permissions],
      })
      await saveMemberAccess(owner.id, org.id, member.id, {
        organizationRoleId: null,
        assignments: [{ locationId: point, roleId: role.id }],
      })
    })
  const body = eventBody.parse({
    title: 'Инвентаризация',
    description: 'Сверка остатков на складе',
    typeLabel: 'Проверка',
    place: 'Склад',
    startDate: '2038-01-04',
    startTime: '09:00',
    shared: false,
    locationIds: [point],
    audienceMode: 'ALL',
  })
  const item = await createEvent(owner.id, org.id, body)
  adb('shell', 'am', 'force-stop', pkg)
  adb('shell', 'am', 'start', '-W', '-n', pkg + '/ru.staffly.app.MainActivity')
  const page = await (await device.webView({ pkg }, { timeout: 15000 })).page()
  page.setDefaultTimeout(10000)
  const shot = (id: string) => captureEvent(page, adb, id)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const card = page.locator('.ev-card').filter({ hasText: 'Инвентаризация' }).first()
  const back = () => page.locator('.ev-bar button').first().click()
  const open = async () => {
    await card.click()
    await page.locator('.ev-summary').waitFor()
  }
  const menu = async () => {
    await button('Действия события').click()
    await page.locator('.ev-sheet').waitFor()
  }
  const closeMenu = async () => {
    await page.locator('.ev-sheet header button').click()
    await page.locator('.ev-sheet').waitFor({ state: 'hidden' })
  }
  const home = async () => {
    await button('Главная').click()
    await page.getByText('Все события', { exact: true }).waitFor()
  }
  const events = () => page.getByText('Все события', { exact: true }).click()
  try {
    await page.getByText('Войти через почту').click()
    await page.fill('[name=email]', email)
    await page.fill('[name=password]', password)
    await page.click('[type=submit]')
    await page.getByText(org.name, { exact: true }).waitFor()
    await button('Уведомления').click()
    const notice = page.locator('.group').filter({ hasText: body.title }).first()
    await notice.waitFor()
    await shot('evNotify')
    await notice.getByText('Открыть', { exact: true }).click()
    await page.locator('.ev-summary').waitFor()
    assert.equal(await button('Редактировать').count(), 0)
    await back()
    await card.waitFor()
    assert.equal(await button('Создать событие').count(), 0)
    await shot('evReader')
    await grant(['events.edit'])
    await open()
    await menu()
    assert.equal(await button('Редактировать').count(), 1)
    assert.equal(await button('Отменить событие').count(), 0)
    await closeMenu()
    await shot('evEditOnly')
    await back()
    await grant(['events.cancel'])
    await open()
    await menu()
    assert.equal(await button('Редактировать').count(), 0)
    assert.equal(await button('Отменить событие').count(), 1)
    await closeMenu()
    await shot('evCancelOnly')
    await back()
    await grant(['events.create', 'events.edit', 'events.cancel'])
    await createEvent(owner.id, org.id, {
      ...body,
      title: 'Планёрка руководителей',
      typeLabel: 'Планёрка',
      place: 'Переговорная',
      important: true,
      locationIds: org.locations.map((l) => l.id),
    })
    await home()
    await events()
    await card.waitFor()
    await button('Создать событие').waitFor()
    const limited = page.locator('.ev-card').filter({ hasText: 'Планёрка руководителей' }).first()
    await limited.click()
    await page.locator('.ev-summary').waitFor()
    await shot('evLimited')
    if (await button('Действия события').count()) {
      await menu()
      assert.equal(await button('Редактировать').count(), 0)
      assert.equal(await button('Отменить событие').count(), 0)
      await closeMenu()
    }
    await back()
    await card.waitFor()
    failure = 'detail'
    await card.click()
    await page.locator('.ev-screen [role=alert]').waitFor()
    await shot('evDetailError')
    failure = ''
    await button('Повторить').click()
    await menu()
    await button('Редактировать').click()
    const title = page.locator('input[name=title]')
    await title.fill('Несохранённое изменение')
    await updateEvent(owner.id, org.id, item.id, { ...body, revision: item.revision, place: 'Склад 2' })
    await button('Сохранить изменения').click()
    await page.locator('.ev-confirm [role=alert]').waitFor()
    await shot('evConflict')
    await button('Вернуться к форме').click()
    await page.locator('.ev-confirm').waitFor({ state: 'hidden' })
    assert.equal(await title.inputValue(), 'Несохранённое изменение')
    await back()
    await button('Выйти без сохранения').click()
    await page.locator('.ev-summary').waitFor()
    await back()
    await home()
    failure = 'calendar'
    await events()
    await button('Календарь').click()
    await page
      .locator('.ev-calendar')
      .getByText(/Не удалось загрузить отметки/)
      .waitFor()
    await shot('evCalendarError')
    failure = ''
    await home()
    failure = 'points'
    await events()
    await page
      .getByText(/Не удалось загрузить точки/)
      .first()
      .waitFor()
    // A point manager needs the first locations response to establish create access.
    failure = ''
    await page.getByText(/Не удалось загрузить точки/).first().click()
    await page.locator('.ev-title button').click()
    await title.waitFor()
    failure = 'points'
    await page.evaluate(() => {
      window.dispatchEvent(new Event('offline'))
      window.dispatchEvent(new Event('online'))
    })
    await page.locator('.ev-screen').getByText(/Не удалось загрузить точки/).waitFor()
    assert(await button('Опубликовать').isDisabled())
    await shot('evPointsError')
    failure = ''
    await back()
    await home()
    failure = 'list'
    await events()
    await page.locator('.ev-app [role=alert]').waitFor()
    await shot('evError')
    failure = ''
    hold = 'list'
    const retry = button('Повторить')
    await retry.click()
    await page.locator('.ev-loading').waitFor()
    await shot('evLoading')
    release()
    await card.waitFor()
    failure = 'members'
    await button('Создать событие').click()
    await page.locator('.ev-group button').filter({ hasText: 'Область события' }).click()
    await button(org.locations[0].name).click()
    await button('Готово').click()
    await page.getByText(/Не удалось загрузить получателей/).waitFor()
    await shot('evAudienceError')
    failure = ''
    await page.getByText(/Не удалось загрузить получателей/).click()
    await title.fill('Проверка длинного названия ' + 'Мероприятие '.repeat(10))
    await page.locator('textarea').fill('Длинная повестка '.repeat(80))
    hold = 'save'
    await button('Опубликовать').click()
    await button('Сохраняем…').waitFor()
    await shot('evSaving')
    release()
    await page.locator('.ev-summary').waitFor()
    await shot('long-detail')
    await back()
    await page.locator('.ev-card').filter({ hasText: 'Проверка длинного' }).first().waitFor()
    await shot('evLong')
    await page.locator('.ev-screen').waitFor({ state: 'hidden' })
    await page.evaluate(() => window.dispatchEvent(new Event('offline')))
    await page.getByText('Нет подключения', { exact: true }).waitFor()
    await page.getByText(/Показаны сохранённые данные на/).waitFor()
    assert.equal(await card.getAttribute('aria-disabled'), 'true')
    assert.equal(await button('Создать событие').count(), 0)
    await shot('evOffline')
    await page.getByPlaceholder('Поиск событий').fill('Проверка')
    await page.getByText(/Обновим события при восстановлении связи/).waitFor()
    assert.equal(await page.locator('.ev-card').count(), 0)
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await page.locator('.ev-card').first().waitFor()
    await page.getByPlaceholder('Поиск событий').fill('')
    await card.waitFor()
    await prisma.organizationMember.update({ where: { id: member.id }, data: { leftAt: new Date() } })
    await card.click()
    await page.locator('.ev-screen [role=alert]').waitFor()
    await page.locator('.ev-screen').getByText('Нет доступа к событиям').waitFor()
    assert.equal(await page.locator('.ev-screen .ev-summary').count(), 0)
    await back()
    await button('Прошедшие').click()
    await page.locator('.ev-app').getByText('Нет доступа к событиям').waitFor()
    await shot('evDenied')
    assert.equal(await page.locator('.ev-card').count(), 0)
  } catch (e) {
    if (!page.isClosed()) console.log((await page.locator('body').innerText()).slice(-490))
    throw e
  }
})
