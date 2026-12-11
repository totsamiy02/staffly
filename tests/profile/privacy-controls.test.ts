import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { after, before, it } from 'node:test'
import type { Server } from 'node:http'
import express from 'express'
import cookieParser from 'cookie-parser'
import { ZodError } from 'zod'
import { createSession } from '../../src/server/auth.ts'
import { ApiError } from '../../src/server/api-error.ts'
import { createAdminRouter } from '../../src/server/admin/routes.ts'
import { adminPool, closeAdminDatabase } from '../../src/server/admin/database.ts'
import { prisma } from '../../src/server/db.ts'
import profileRoutes from '../../src/server/profile/routes.ts'
import { publicContentRouter } from '../../src/server/public-content.ts'
import { expirePendingRegistrations } from '../../src/server/privacy/registration.ts'
import { workEmailUnsubscribePath } from '../../src/server/mail/unsubscribe.ts'
import { renderEmail } from '../../src/server/mail/transport.ts'
import { hasCurrentCookieChoice, necessaryCookieChoice } from '../../src/component/cookie-consent/cookie-choice.ts'

let server: Server, origin: string
const users: string[] = []
const applicationOrigin = process.env.APP_ORIGIN!
const day = 86400_000

async function account(privacyOperator?: boolean) {
  const user = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, emailVerifiedAt: new Date() } })
  users.push(user.id)
  const response = await fetch(origin + '/fixture/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: user.id }) })
  const { accessToken } = await response.json() as { accessToken: string }
  const headers: Record<string, string> = { Authorization: `Bearer ${accessToken}`, Origin: applicationOrigin }
  if (privacyOperator !== undefined) {
    const token = randomBytes(32).toString('base64url')
    const session = await prisma.authSession.findFirstOrThrow({ where: { userId: user.id } })
    await adminPool().query('INSERT INTO staffly_admin.accounts(user_id,privacy_operator) VALUES($1,$2)', [user.id, privacyOperator])
    await adminPool().query(`INSERT INTO staffly_admin.sessions
      (id,token_hash,user_id,auth_session_id,grant_version,user_version,created_at,expires_at,activity_at)
      VALUES ($1,$2,$3,$4,1,$5,now(),now()+interval '1 hour',now())`,
    [randomUUID(), createHash('sha256').update(token).digest('hex'), user.id, session.id, user.securityVersion])
    headers.Cookie = `staffly_admin=${token}`
  }
  return { user, headers }
}

function send(path: string, method: 'POST' | 'PATCH', body: unknown, headers: Record<string, string> = {}) {
  return fetch(origin + path, { method, headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
}

before(async () => {
  const app = express()
  app.use(express.json(), cookieParser())
  app.post('/fixture/login', async (request, response) => response.json(await createSession(await prisma.user.findUniqueOrThrow({ where: { id: request.body.id } }), request, response)))
  app.use('/api/public', publicContentRouter)
  app.use('/api/admin', createAdminRouter())
  app.use('/api', profileRoutes)
  app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
    response.status(error instanceof ApiError ? error.status : error instanceof ZodError ? 400 : 500).json({ code: error instanceof ApiError ? error.code : null })
  })
  server = app.listen(0, '127.0.0.1')
  await new Promise<void>(resolve => server.once('listening', resolve))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  origin = `http://127.0.0.1:${address.port}`
})

after(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()))
  await adminPool().query('DELETE FROM staffly_admin.audit_events WHERE user_id = ANY($1::uuid[])', [users])
  await prisma.user.deleteMany({ where: { id: { in: users } } })
  await closeAdminDatabase()
  await prisma.$disconnect()
})

it('keeps old cookie values rejected and accepts only a current necessary-only choice', () => {
  assert.equal(hasCurrentCookieChoice('all'), false)
  assert.equal(hasCurrentCookieChoice('necessary'), false)
  assert.equal(hasCurrentCookieChoice(JSON.stringify({ ...necessaryCookieChoice(0), analytics: true }), 0), false)
  assert.equal(hasCurrentCookieChoice(JSON.stringify(necessaryCookieChoice(0)), 1), true)
  assert.equal(hasCurrentCookieChoice(JSON.stringify(necessaryCookieChoice(0)), 180 * day), false)
})

it('expires only untouched pending registrations and removes their codes', async () => {
  const now = new Date()
  const fixture = async (verified: boolean, lastSecurityEmailAt: Date | null) => {
    const user = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, createdAt: new Date(+now - 8 * day), lastSecurityEmailAt, emailVerifiedAt: verified ? now : null } })
    users.push(user.id)
    return user
  }
  const stale = await fixture(false, null), retried = await fixture(false, now), oldAccount = await fixture(true, null)
  await prisma.emailVerificationToken.create({ data: { userId: stale.id, tokenHash: randomUUID(), expiresAt: new Date(+now - day) } })
  await expirePendingRegistrations(now)
  assert.equal(await prisma.user.findUnique({ where: { id: stale.id } }), null)
  assert.equal(await prisma.emailVerificationToken.count({ where: { userId: stale.id } }), 0)
  assert.equal(await prisma.user.count({ where: { id: { in: [retried.id, oldAccount.id] } } }), 2)
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: oldAccount.id } })).termsVersion, null)
})

it('keeps requests personal, repeats idempotent and allows only an audited privacy operator to resolve them', async () => {
  const first = await account(), second = await account(), admin = await account(false), operator = await account(true)
  const path = '/api/profile/privacy-requests'
  const body = { kind: 'RECTIFY', comment: 'Синтетическое обращение', submissionKey: randomUUID() }
  const responses = await Promise.all([send(path, 'POST', body, first.headers), send(path, 'POST', body, first.headers)])
  assert.deepEqual(responses.map(response => response.status), [201, 201])
  const [submitted, repeated] = await Promise.all(responses.map(response => response.json()))
  assert.equal(submitted.id, repeated.id)
  assert.equal((await send(path, 'POST', { ...body, kind: 'ERASE' }, first.headers)).status, 409)
  assert.deepEqual((await (await fetch(origin + path, { headers: second.headers })).json()).requests, [])
  const queuePath = '/api/admin/privacy'
  assert.equal((await fetch(origin + queuePath, { headers: admin.headers })).status, 403)
  const queue = await fetch(origin + queuePath, { headers: operator.headers })
  assert.equal(queue.status, 200)
  assert.ok((await queue.json()).requests.some((item: { id: string }) => item.id === submitted.id))
  const update = { status: 'RESOLVED', result: 'Профиль уточнён.', expectedUpdatedAt: submitted.updatedAt }
  assert.equal((await send(queuePath + '/' + submitted.id, 'PATCH', update, admin.headers)).status, 403)
  assert.equal((await send(queuePath + '/' + submitted.id, 'PATCH', update, operator.headers)).status, 200)
  assert.equal((await send(queuePath + '/' + submitted.id, 'PATCH', update, operator.headers)).status, 409)
  const { requests } = await (await fetch(origin + path, { headers: first.headers })).json()
  assert.equal(requests[0].status, 'RESOLVED')
  assert.equal(requests[0].result, update.result)
  const { rows } = await adminPool().query('SELECT action,resource_id FROM staffly_admin.audit_events WHERE user_id=$1', [operator.user.id])
  assert.ok(rows.some(row => row.action === 'PRIVACY_REQUESTS_VIEWED'))
  assert.ok(rows.some(row => row.action === 'PRIVACY_REQUEST_UPDATED' && row.resource_id === submitted.id))
})

it('requires explicit POST with a valid scoped unsubscribe link and preserves security mail', async () => {
  const first = await account(), second = await account()
  const jobs = await Promise.all([null, 'shiftChanges'].map(category => prisma.emailDelivery.create({ data: {
    userId: first.user.id, sourceKey: randomUUID(), sourceKind: category ? 'NOTIFICATION' : 'MANDATORY', category,
  } })))
  const path = await workEmailUnsubscribePath(first.user.id, first.user.securityVersion)
  const token = path.split('#')[1]
  const api = '/api/public/email/unsubscribe'
  const mail = renderEmail({ title: 'Смена', intro: 'Сдвинулось время', optional: true }, path)
  assert.match(mail.html, /Отключить рабочие письма/)
  assert.doesNotMatch(renderEmail({ title: 'Код', intro: 'Безопасность' }, path).text, /unsubscribe/)
  await fetch(origin + api + '?' + new URLSearchParams({ token }))
  assert.equal((await send(api, 'POST', { token, confirm: false })).status, 400)
  assert.equal((await send(api, 'POST', { token: token.replace(/^./, 'X'), confirm: true })).status, 400)
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: first.user.id } })).emailNotificationsEnabled, true)
  assert.equal((await send(api, 'POST', { token, confirm: true }, second.headers)).status, 200)
  assert.equal((await send(api, 'POST', { token, confirm: true })).status, 200)
  const current = await prisma.user.findUniqueOrThrow({ where: { id: first.user.id } })
  assert.equal(current.emailNotificationsEnabled, false)
  assert.equal(current.emailPreferencesRevision, 1)
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: second.user.id } })).emailNotificationsEnabled, true)
  assert.equal((await prisma.emailDelivery.findUniqueOrThrow({ where: { id: jobs[0].id } })).status, 'PENDING')
  assert.equal((await prisma.emailDelivery.findUniqueOrThrow({ where: { id: jobs[1].id } })).status, 'SKIPPED')
})

it('rejects an expired link and invalidates earlier links after a security version change without touching preferences or the outbox', async () => {
  const { user } = await account()
  const job = await prisma.emailDelivery.create({ data: {
    userId: user.id, sourceKey: randomUUID(), sourceKind: 'NOTIFICATION', category: 'shiftChanges',
  } })
  const tokenFor = async (version: number, issuedAt?: Date) => (await workEmailUnsubscribePath(user.id, version, issuedAt)).split('#')[1]
  const retired = await tokenFor(user.securityVersion)
  const { securityVersion } = await prisma.user.update({
    where: { id: user.id }, data: { securityVersion: { increment: 1 } }, select: { securityVersion: true },
  })
  const expired = await tokenFor(securityVersion, new Date(Date.now() - 91 * day))
  for (const token of [expired, retired]) {
    const response = await send('/api/public/email/unsubscribe', 'POST', { token, confirm: true })
    assert.equal(response.status, 400)
    assert.equal((await response.json()).code, 'UNSUBSCRIBE_LINK_INVALID')
    const accountState = await prisma.user.findUniqueOrThrow({ where: { id: user.id } })
    assert.equal(accountState.emailNotificationsEnabled, true)
    assert.equal(accountState.emailPreferencesRevision, user.emailPreferencesRevision)
    assert.equal((await prisma.emailDelivery.findUniqueOrThrow({ where: { id: job.id } })).status, 'PENDING')
  }
  const current = await send('/api/public/email/unsubscribe', 'POST', { token: await tokenFor(securityVersion), confirm: true })
  assert.equal(current.status, 200)
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).emailNotificationsEnabled, false)
  assert.equal((await prisma.emailDelivery.findUniqueOrThrow({ where: { id: job.id } })).status, 'SKIPPED')
})
