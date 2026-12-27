import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import cookieParser from 'cookie-parser'
import express from 'express'
import { createSession, requireAuth, verifyLoginPassword } from '../../src/server/auth.ts'
import { createYandexRouter } from '../../src/server/auth/yandex-routes.ts'
import { prisma } from '../../src/server/db.ts'
import { registrationVersions } from '../../src/server/privacy/registration.ts'
import { ApiError } from '../../src/server/api-error.ts'

test('Yandex handoff requires the initiating app, expires after one exchange and works for a linked account', async (t) => {
  const subject = randomUUID(),
    email = subject + '@example.test'
  const app = express()
  app.use(express.json(), cookieParser())
  app.use(
    createYandexRouter({
      createSession,
      requireAuth,
      verifyPassword: verifyLoginPassword,
      config: () => ({
        origin: 'https://example.test',
        redirectUri: 'https://example.test/api/auth/yandex/callback',
        clientId: 'test',
        clientSecret: 'test',
      }),
      exchange: async () => ({ subject, email, firstName: null, lastName: null, avatarId: null }),
    }),
  )
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(err instanceof ApiError ? err.status : 500).end()
  })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    server.close()
    await prisma.user.deleteMany({ where: { email } })
    await prisma.$disconnect()
  })
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const base = 'http://127.0.0.1:' + address.port
  const post = (path: string, data: object, headers = {}) =>
    fetch(base + '/android/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(data),
    })
  for (const linked of [false, true]) {
    const verifier = randomBytes(32).toString('base64url')
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    const start = await fetch(base + '/android/start?challenge=' + challenge, { redirect: 'manual' })
    const cookie = start.headers.getSetCookie().at(-1)!.split(';')[0]
    const state = new URL(start.headers.get('location')!).searchParams.get('state')
    const callback = await fetch(base + '/callback?code=example&state=' + state, {
      headers: { cookie },
      redirect: 'manual',
    })
    const link = new URL(callback.headers.get('location')!)
    assert.equal(link.protocol, 'ru.staffly.app:')
    const code = link.searchParams.get('code')
    assert.ok(code)
    assert.equal((await post('exchange', { code, verifier: challenge })).status, 400)
    const result = await (await post('exchange', { code, verifier })).json()
    assert.equal((await post('exchange', { code, verifier })).status, 400)
    if (linked) {
      assert.equal(result.user.email, email)
      assert.ok(result.refreshToken)
    } else {
      assert.equal(result.mode, 'register')
      const data = { consentData: true, consentTerms: true, ...(await registrationVersions()) }
      assert.equal((await post('complete', data)).status, 400)
      const created = await post('complete', data, { 'X-Staffly-Pending': result.pending })
      assert.equal(created.headers.has('set-cookie'), false)
      assert.equal((await created.json()).user.email, email)
    }
  }
})
