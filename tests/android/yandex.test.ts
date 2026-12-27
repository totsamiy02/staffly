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
import { passwordHash } from '../../src/server/auth/passwords.ts'
import { ApiError } from '../../src/server/api-error.ts'

test('Yandex handoff requires the initiating app, expires after one exchange and works for a linked account', async (t) => {
  const subject = randomUUID(),
    email = subject + '@example.test'
  let providerEmail = email
  let providerSubject: string = subject
  const otherEmail = randomUUID() + '@example.test'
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
      exchange: async () => ({
        subject: providerSubject,
        email: providerEmail,
        firstName: null,
        lastName: null,
        avatarId: null,
      }),
    }),
  )
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(err instanceof ApiError ? err.status : 500).end()
  })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    server.close()
    await prisma.user.deleteMany({ where: { email: { in: [email, otherEmail] } } })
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
  async function handshake(cancel = false) {
    const verifier = randomBytes(32).toString('base64url')
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    const start = await fetch(base + '/android/start?challenge=' + challenge, { redirect: 'manual' })
    const cookie = start.headers.getSetCookie().at(-1)!.split(';')[0]
    const state = new URL(start.headers.get('location')!).searchParams.get('state')
    assert.equal(new URL(start.headers.get('location')!).searchParams.get('force_confirm'), 'yes')
    const callback = await fetch(
      base + '/callback?' + (cancel ? 'error=access_denied' : 'code=example') + '&state=' + state,
      {
        headers: { cookie },
        redirect: 'manual',
      },
    )
    const link = new URL(callback.headers.get('location')!)
    assert.equal(link.protocol, 'ru.staffly.app:')
    const code = link.searchParams.get('code')
    if (cancel) assert.equal(link.searchParams.get('error'), 'cancelled')
    return { code, verifier, challenge }
  }
  assert.equal((await handshake(true)).code, null)
  const expired = await handshake()
  const expiredKey = createHash('sha256').update(expired.code!).digest('hex')
  await prisma.oAuthAttempt.updateMany({
    where: { browserHash: expiredKey },
    data: { expiresAt: new Date(0) },
  })
  assert.equal((await post('exchange', expired)).status, 400)
  await prisma.oAuthAttempt.deleteMany({ where: { browserHash: expiredKey } })

  // A web registration may only be completed with its own browser cookie.
  const webStart = await fetch(base + '/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  })
  const pendingCookie = webStart.headers.getSetCookie().at(-1)!.split(';')[0]
  const webState = new URL((await webStart.json()).authorizationUrl).searchParams.get('state')
  const browserReturn = await fetch(base + '/callback?code=example&state=' + webState, {
    headers: { cookie: pendingCookie },
    redirect: 'manual',
  })
  assert.equal(browserReturn.headers.get('location'), '/auth/yandex')
  assert.equal((await fetch(base + '/pending', { headers: { cookie: pendingCookie } })).status, 200)
  const data = { consentData: true, consentTerms: true, ...(await registrationVersions()) }
  const rejected = await post('complete', data, { 'X-Staffly-Pending': pendingCookie.split('=')[1] })
  assert.equal(rejected.status, 400)
  assert.equal(await prisma.user.count({ where: { email } }), 0)
  const flow = await handshake()
  assert.equal((await post('exchange', { code: flow.code, verifier: flow.challenge })).status, 400)
  const exchanges = await Promise.all([post('exchange', flow), post('exchange', flow)])
  assert.deepEqual(exchanges.map((r) => r.status).sort(), [200, 400])
  const result = await exchanges.find((r) => r.ok)!.json()
  assert.equal(result.mode, 'register')
  assert.equal((await post('complete', data)).status, 400)
  const webCookie = 'staffly_yandex=' + result.pending
  assert.equal((await fetch(base + '/pending', { headers: { cookie: webCookie } })).status, 400)
  const complete = () => post('complete', data, { 'X-Staffly-Pending': result.pending })
  const attempts = await Promise.all([complete(), complete()])
  assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 400])
  const created = attempts.find((r) => r.ok)!
  assert.equal(created.headers.has('set-cookie'), false)
  const original = (await created.json()).user
  const staleBrowser = await fetch(base + '/complete', {
    method: 'POST',
    headers: { cookie: pendingCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  assert.equal(staleBrowser.status, 401)
  assert.equal(staleBrowser.headers.has('set-cookie'), false)
  await fetch(base + '/cancel', { method: 'POST', headers: { cookie: pendingCookie } })
  assert.equal(await prisma.user.count({ where: { email } }), 1)

  assert.equal(original.email, email)
  await prisma.user.update({ where: { id: original.id }, data: { firstName: 'Анна' } })
  const password = randomUUID()
  const other = await prisma.user.create({
    data: { email: otherEmail, emailVerifiedAt: new Date(), passwordHash: await passwordHash(password) },
  })
  // Provider changes its contact address to an existing Staffly address.
  providerEmail = otherEmail
  const repeat = await (await post('exchange', await handshake())).json()
  assert.equal(repeat.user.id, original.id)
  assert.equal(repeat.user.email, email)
  assert.ok(repeat.refreshToken)
  const saved = await prisma.user.findUniqueOrThrow({ where: { id: original.id } })
  assert.equal(saved.firstName, 'Анна')
  assert.ok((await prisma.authIdentity.findFirstOrThrow({ where: { subject } })).lastLoginAt)
  providerSubject = randomUUID()
  await prisma.user.update({ where: { id: other.id }, data: { emailVerifiedAt: null } })
  assert.equal((await post('exchange', await handshake())).status, 403)
  await prisma.user.update({ where: { id: other.id }, data: { emailVerifiedAt: new Date() } })
  const connect = await (await post('exchange', await handshake())).json()
  assert.equal(connect.mode, 'connect')
  const confirm = (currentPassword: string) =>
    post('complete', { currentPassword }, { 'X-Staffly-Pending': connect.pending })
  assert.equal((await confirm('wrong')).status, 401)
  assert.equal(await prisma.authIdentity.count({ where: { userId: other.id } }), 0)
  assert.equal((await (await confirm(password)).json()).user.id, other.id)
  assert.equal((await confirm(password)).status, 400)
  assert.equal(await prisma.user.count({ where: { email: { in: [email, otherEmail] } } }), 2)
  assert.equal(await prisma.authIdentity.count({ where: { userId: { in: [original.id, other.id] } } }), 2)
  await prisma.user.update({ where: { id: other.id }, data: { deletedAt: new Date() } })
  assert.equal((await post('exchange', await handshake())).status, 403)
  // Browser login must resolve the same subject, independent of email.
  providerSubject = subject
  const start = await fetch(base + '/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  })
  const cookie = start.headers.getSetCookie().at(-1)!.split(';')[0]
  const state = new URL((await start.json()).authorizationUrl).searchParams.get('state')
  const callback = await fetch(base + '/callback?code=example&state=' + state, {
    headers: { cookie },
    redirect: 'manual',
  })
  assert.equal(callback.status, 303)
  const refresh = callback.headers
    .getSetCookie()
    .find((c) => c.startsWith('staffly_refresh='))!
    .split(';')[0]
    .split('=')[1]
  assert.equal(
    (
      await prisma.authSession.findUniqueOrThrow({
        where: { refreshTokenHash: createHash('sha256').update(refresh).digest('hex') },
      })
    ).userId,
    original.id,
  )
})
