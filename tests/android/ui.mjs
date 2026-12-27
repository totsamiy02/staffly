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
  ]) {
    const page = await browser.newPage({ viewport: { width, height: 730 }, colorScheme })
    page.setDefaultTimeout(4500)
    const errors = []
    page.on('pageerror', (err) => errors.push(err.message))
    await page.addInitScript(() => {
      const user = { id: '1', displayName: 'Тестовый пользователь', email: 'demo@example.test' }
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
    await page.click('[aria-label="Настройки аккаунта"]')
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
