import assert from 'node:assert/strict'
import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'

const server = await preview({
  configFile: 'vite.android.config.ts',
  preview: { host: '127.0.0.1', port: 0 },
})
const browser = await chromium.launch(process.env.CI ? {} : { channel: 'chrome' })
try {
  for (const [width, colorScheme] of [
    [320, 'light'],
    [360, 'light'],
    [412, 'dark'],
    [800, 'light'],
  ]) {
    const page = await browser.newPage({ viewport: { width, height: 730 }, colorScheme })
    page.setDefaultTimeout(4500)
    const errors = []
    page.on('pageerror', (err) => errors.push(err.message))
    await page.addInitScript(() => {
      const user = { id: '1', displayName: 'Тестовый пользователь', email: 'demo@example.test' }
      let read = false
      window.Capacitor = {
        PluginHeaders: [{ name: 'Staffly', methods: [{ name: 'perform', rtype: 'promise' }] }],
        async nativePromise(_plugin, _method, { action, payload }) {
          switch (action) {
            case 'restore':
            case 'logout':
              return {}
            case 'versions':
              return { dataConsentVersion: '1', termsVersion: '1' }
            case 'register':
            case 'forgot-password':
              return { message: 'Проверьте почту' }
            case 'verify-email':
              if (payload.code !== '123456') throw new Error('Неверный код')
              if (!payload.consentTerms || !payload.consentData) throw new Error('Нет согласия')
              return { user }
            case 'login':
              return { user }
            case 'inbox':
              return {
                notifications: [
                  {
                    id: 'event:a',
                    organization: { id: 'a', name: 'Маяк' },
                    title: 'Новая смена',
                    message: 'Суббота',
                    createdAt: '2026-01-01',
                    readAt: read ? '2026-01-01' : null,
                  },
                ],
                unreadCount: read ? 0 : 1,
              }
            case 'mark':
              if (payload.body.organizationId !== 'a' || payload.id !== 'event:a')
                throw Error('Неверная организация')
              read = !payload.body.unread
              return {}
            case 'profile':
              return { user: { ...user, phone: null } }
            case 'locations':
              return {
                locations: ['Центр', 'Север'].map((name, i) => ({
                  name,
                  id: String(i),
                  organizationId: 'a',
                  color: '#118855',
                })),
              }
            case 'team': {
              const url = new URL(payload.resource, 'https://staffly.test/')
              const locationId = url.searchParams.get('locationId') ?? 'one'
              const locations = [
                { id: 'one', name: 'Центр' },
                { id: 'two', name: 'Набережная' },
              ]
              if (url.pathname === '/organizations/a')
                return {
                  organization: {
                    id: 'a',
                    name: 'Маяк',
                    timezone: 'Europe/Moscow',
                    locationId,
                    owner: locationId === 'one',
                    permissions: [],
                  },
                }
              if (url.pathname.endsWith('/requests/mine')) {
                if (locationId !== '0') throw new Error('Неверная точка заявки')
                return {
                  requests: [
                    {
                      id: 'request',
                      creatorName: 'Ирина Белова',
                      createdByMemberId: 'person',
                      locationId: '0',
                      locationName: 'Центр',
                      typeNameSnapshot: 'Другое',
                      createdAt: '2026-12-29T10:00:00Z',
                      status: 'PENDING',
                      comment: 'Обучение команды',
                      systemCodeSnapshot: 'OTHER',
                    },
                  ],
                  pagination: { page: 1, pages: 1, total: 1 },
                }
              }
              if (url.pathname.endsWith('/request-types')) return { types: [] }
              if (url.pathname.endsWith('/schedule')) {
                if (locationId !== '0') throw new Error('Неверная точка')
                return { shifts: [], absences: [], timezone: 'Europe/Moscow' }
              }
              if (url.pathname.endsWith('/schedule/team-settings'))
                return { coverageEnabled: false, discussionEnabled: false }
              if (url.pathname.endsWith('/schedule/offers'))
                return { offers: [], counts: { mine: 0, incoming: 0 } }
              if (url.pathname.endsWith('/schedule/offer-settings'))
                return { transferMode: 'DISABLED', swapMode: 'DISABLED' }
              if (url.pathname.endsWith('/schedule/drafts')) return { drafts: [] }
              if (url.pathname.endsWith('/locations')) return { locations }
              if (url.pathname.endsWith('/access/roles'))
                return { roles: [{ id: 'admin', name: 'Управляющий' }] }
              if (url.pathname.endsWith('/schedule/planning')) return { positions: [] }
              if (url.pathname.endsWith('/members')) {
                if (locationId !== '0') throw new Error('Недопустимый запрос')
                const empty = url.searchParams.has('accessRoleId')
                return {
                  members: empty
                    ? []
                    : [
                        {
                          id: 'm',
                          displayName: 'Ирина Белова',
                          role: 'MEMBER',
                          locations: [{ locationId: 'one' }],
                          positions: [{ id: 'job', name: 'Бариста' }],
                          accessRoleName: 'Сотрудник',
                        },
                      ],
                  pagination: {
                    page: 1,
                    pages: 1,
                    total: empty ? 0 : 1,
                    pageSize: Number(url.searchParams.get('pageSize')),
                  },
                }
              }
              throw new Error(url.pathname)
            }
            case 'workspace':
              return {
                organization: {
                  id: 'a',
                  name: 'Маяк',
                  role: 'ADMIN',
                  timezone: 'Europe/Moscow',
                  organizationRole: payload.point === '0' ? 'ADMIN' : 'MEMBER',
                  locationId: payload.point,
                  permissions: [
                    'documents.view',
                    'timesheets.view',
                    ...(payload.point === '0'
                      ? [
                          'members.view',
                          'members.assign',
                          'requests.own',
                          'schedule.view',
                          'schedule.create',
                          'reports.preview',
                        ]
                      : []),
                  ],
                },
              }
            case 'invites':
              return { invitations: [] }
            case 'mail':
              return {
                organizations: [{ id: 'a', name: 'Маяк' }],
                availableCategories: ['shiftChanges', 'importantEvents'],
                enabled: true,
                categories: {},
              }
            case 'organizations':
              return {
                organizations: [
                  { id: 'a', name: 'Маяк', memberCount: 1, role: 'OWNER', createdByViewer: true },
                ],
              }
            default:
              throw new Error(action)
          }
        },
      }
    })
    await page.goto(server.resolvedUrls.local[0])
    const submit = () => page.click('[type=submit]')
    const fits = async () =>
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const emailLogin = page.getByRole('button', { name: 'Войти через почту' })
    await expect(page.getByRole('button', { name: 'Войти с Яндекс ID' })).toBeVisible()
    await expect(page.locator('[name=email]')).toHaveCount(0)
    await fits()
    await emailLogin.click()
    await expect(page.locator('[name=password]')).toBeVisible()
    await page.getByRole('button', { name: 'Назад' }).click()
    await page.getByText('Зарегистрировать аккаунт').click()
    await page.fill('[name=email]', 'demo@example.test')
    await fits()
    await submit()
    await expect(page.getByRole('alert')).toContainText('оба согласия')
    await page.check('#terms')
    await page.check('#consent')
    await submit()
    await page.fill('[name=code]', '654321')
    await fits()
    await page.fill('[name=password]', 'Test password only 123!')
    await page.fill('[name=confirmPassword]', 'different')
    await submit()
    await expect(page.getByRole('alert')).toContainText('не совпадают')
    await page.fill('[name=confirmPassword]', 'Test password only 123!')
    await submit()
    await expect(page.getByRole('alert')).toContainText('Неверный код')
    await page.fill('[name=code]', '123456')
    await submit()
    await page.getByText('Маяк').waitFor()
    await fits()
    const button = (name) => page.getByRole('button', { name, exact: true })
    const close = () => button('Назад').click()
    await button('Уведомления').click()
    await button('Прочитано').click()
    await expect(button('Отметить непрочитанным')).toBeVisible()
    await close()
    await button('Создать организацию').click()
    await button('Удалённо').click()
    await button('Часы работы').click()
    await button('Создать организацию').last().click()
    await expect(page.getByRole('alert')).toBeVisible()
    await fits()
    await close()
    await button('Присоединиться по коду').click()
    await page.getByPlaceholder('XXXX-XXXX-XXXX').fill('abcd2345abcd')
    await expect(button('Проверить код')).toBeEnabled()
    await close()
    await page.getByText('Маяк').click()
    await expect(button('Настройки')).toBeVisible()
    await expect(page.locator('.workspace-line .brand')).toContainText('Staffly')
    await button('Заявки').click()
    await expect(page.locator('.request-row').filter({ hasText: 'Обучение команды' })).toContainText(
      'Обучение команды',
    )
    await expect(button('Создать заявку')).toHaveCount(0)
    await fits()
    await button('Разделы заявок').click()
    await expect(page.locator('.rq-sections')).not.toContainText('Настройки заявок')
    await expect(page.locator('.rq-sections')).not.toContainText('На рассмотрении')
    await page.locator('.rq-sections a').first().click()
    await button('Расписание').click()
    await expect(page.locator('.schedule-day')).toHaveCount(7)
    await expect(page.locator('.schedule-day--selected')).toHaveCount(1)
    await expect(page.locator('.schedule-day-preview')).toBeVisible()
    if (width >= 720) {
      const grid = await page.locator('.schedule-calendar').boundingBox()
      const preview = await page.locator('.schedule-day-preview').boundingBox()
      assert(grid && preview && grid.x + grid.width <= preview.x)
    }
    await button('День').click()
    await expect(page.locator('.schedule-workspace__main')).toHaveAttribute('data-view', 'day')
    await button('Список').click()
    await expect(page.locator('.schedule-workspace__main')).toHaveAttribute('data-view', 'list')
    await button('Месяц').click()
    await expect(page.locator('.schedule-day').first()).toBeVisible()
    await expect.poll(() => page.locator('.schedule-day').count()).toBeGreaterThan(27)
    await button('Неделя').click()
    await button('Вся команда').click()
    await expect(button('Мои смены')).toBeVisible()
    await fits()
    await button('Разделы расписания').click()
    await button('Настроить Excel').click()
    await expect(page.locator('.team-notice')).toContainText('тарифа')
    await expect(page.locator('.report-dialog')).toHaveCount(0)
    await button('Главная').click()
    await expect(page.locator('.listBack')).toHaveCount(0)
    await button('Ещё').click()
    await expect(page.locator('.placeCard')).toContainText('Маяк')
    await expect(button('Справочник')).toBeVisible()
    await expect(page.locator('.point')).toContainText('Центр')
    await button('Сотрудники').click()
    await expect(page.locator('.workspace-line .brand')).toBeVisible()
    await expect(page.locator('.directory-count')).toHaveText('1')
    await page.getByText('Ирина Белова', { exact: true }).waitFor()
    await fits()
    await page.click('.team-filter')
    await page.getByLabel('Показывать по').selectOption('50')
    await page.locator('.team-panel select').nth(1).selectOption('admin')
    await page.getByText('Показать · 0').waitFor()
    await page.click('.team-panel header button')
    await page.getByText('Ирина Белова', { exact: true }).waitFor()
    await page.click('.team-filter')
    await expect(page.getByLabel('Показывать по')).toHaveValue('10')
    await page.getByLabel('Показывать по').selectOption('20')
    await page.getByText('Показать · 1').click()
    await page.click('.team-filter')
    await expect(page.getByLabel('Показывать по')).toHaveValue('20')
    await page.click('.team-panel header button')
    await page.click('.member-more')
    await expect(page.locator('.member-actions-menu')).toBeVisible()
    await page.keyboard.press('Escape')
    await button('Ещё').click()
    await expect(button('Документы').locator('svg').first()).toHaveCSS('width', '20px')
    await button('Документы').click()
    await expect(page.getByRole('heading', { name: 'Документы' })).toBeVisible()
    await button('Ещё').click()
    await page.locator('.point').click()
    await button('Север').click()
    await button('Ещё').click()
    await expect(page.locator('.point')).toContainText('Север')
    await expect(button('Сотрудники')).toHaveCount(0)
    await expect(button('Настройки')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('heading', { name: 'Документы' })).toBeVisible()
    await expect(button('Настройки')).toHaveCount(0)
    await fits()
    await button('Настройки аккаунта').click()
    await button('Личный профиль').click()
    await button('Нижнее меню').click()
    await button('Выше Расписание').click()
    await close()
    await close()
    await close()
    await expect(page.locator('nav button').first()).toHaveAttribute('aria-label', 'Расписание')
    await button('Настройки аккаунта').click()
    await button('Уведомления').click()
    await button('Почта').click()
    await expect(page.getByText('Изменения смен')).toBeVisible()
    await button('Назад').click()
    await button('Личный профиль').click()
    await button('Редактировать').click()
    await page.getByLabel('Телефон', { exact: true }).fill('123')
    await button('Сохранить').click()
    await expect(page.getByRole('alert')).toContainText('11 цифр')
    await button('Назад').click()
    await button('Назад').click()
    await page.getByText('Выйти из аккаунта', { exact: true }).click()
    await page.getByText('Выйти', { exact: true }).click()
    await emailLogin.click()
    await page.getByText('Забыли пароль?').click()
    await page.fill('[name=email]', 'demo@example.test')
    await submit()
    await page.locator('[name=code]').waitFor()
    assert.deepEqual(errors, [])
    await page.close()
    console.log('Passed Android UI', width, colorScheme)
  }
} finally {
  await browser.close()
  server.httpServer.close()
}
