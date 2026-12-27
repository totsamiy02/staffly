import { execFileSync, execFile } from 'node:child_process'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { _android } from 'playwright'
import { testServer } from './server.ts'
import { prisma } from '../../src/server/db.ts'
import { passwordHash } from '../../src/server/auth/passwords.ts'

test('Yandex handoff from debug APK through a local test browser and back', async (t) => {
  const [device, ...others] = await _android.devices({ omitDriverInstall: true })
  assert(device && !others.length && device.serial().startsWith('emulator-'))
  const adb = (...args: string[]) =>
    execFileSync('adb', ['-s', device.serial(), ...args], { encoding: 'utf8' })
  const pkg = 'ru.staffly.app.debug'
  const email = 'provider@example.test',
    password = 'Test login via provider 123!'
  const { base, close } = await testServer(0, email)
  const reverse = adb('reverse', '--list')
  const ports = ['tcp:3001', 'tcp:5173']
  t.after(async () => {
    close()
    for (const port of ports) {
      const original = reverse
        .split('\n')
        .map((line) => line.split(' '))
        .find((row) => row[1] === port)?.[2]
      if (original) adb('reverse', port, original)
      else adb('reverse', '--remove', port)
    }
    await device.close()
    await prisma.$disconnect()
  })
  for (const port of ports) adb('reverse', port, 'tcp:' + new URL(base).port)
  const user = await prisma.user.create({
    data: { email, emailVerifiedAt: new Date(), passwordHash: await passwordHash(password) },
  })
  await prisma.organization.create({
    data: {
      name: 'Маяк',
      timezone: 'Europe/Moscow',
      createdByUserId: user.id,
      members: { create: { userId: user.id, role: 'OWNER' } },
    },
  })
  adb('shell', 'am', 'force-stop', pkg)
  await new Promise((r) => setTimeout(r, 1500))
  const run = new Promise<string>((resolve) => {
    execFile(
      'adb',
      [
        '-s',
        device.serial(),
        'shell',
        'am',
        'instrument',
        '-w',
        '-e',
        'stafflyProvider',
        'local',
        '-e',
        'class',
        'ru.staffly.app.ProviderHandoff',
        pkg + '.test/androidx.test.runner.AndroidJUnitRunner',
      ],
      { timeout: 100000 },
      (error, out) => resolve(error ? error.message : out),
    )
  })
  try {
    const page = await (await device.webView({ pkg }, { timeout: 20000 })).page()
    page.setDefaultTimeout(15000)
    for (const linked of [false, true]) {
      await page.getByText('Войти с Яндекс ID', { exact: true }).click()
      if (!linked) {
        await page.getByText('Подтвердите аккаунт', { exact: true }).waitFor({ timeout: 45000 })
        await page.fill('[name=password]', password + 'x')
        await page.click('[type=submit]')
        await page.getByRole('alert').waitFor()
        assert.equal(await prisma.authIdentity.count({ where: { userId: user.id } }), 0)
        await page.fill('[name=password]', password)
        await page.click('[type=submit]')
      }
      await page.getByText('Маяк').waitFor()
      assert.equal(await prisma.user.count({ where: { email } }), 1)
      assert.equal(
        await prisma.authIdentity.count({ where: { userId: user.id, subject: 'emulator-test' } }),
        1,
      )
      await page.click('[aria-label="Настройки аккаунта"]')
      await page.getByText('Выйти из аккаунта', { exact: true }).click()
      await page.getByText('Выйти', { exact: true }).click()
      await page.getByText('Войти через почту').waitFor()
    }
  } finally {
    adb('shell', 'run-as', pkg, 'touch', 'cache/provider-test-done')
    const status = await run
    assert.match(status, /OK \(1 test\)/)
  }
})
