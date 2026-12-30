import { inboxTarget } from '../../src/mobile/features/notifications/target.ts'
import type { HistoryNotification } from '../../src/app/organizations/types.ts'
import { createOrganization } from '../../src/server/organizations/organization-service.ts'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { prisma } from '../../src/server/db.ts'
import { testServer } from './server.ts'
import { passwordHash } from '../../src/server/auth/passwords.ts'

test('One registration per address even when both clients confirm the same code', async (t) => {
  const { mail, base, close } = await testServer()
  const email = randomUUID() + '@example.test'
  t.after(async () => {
    close()
    await prisma.user.deleteMany({ where: { email } })
    await prisma.$disconnect()
  })
  const post = (path: string, data: object) =>
    fetch(base + '/auth/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
  const password = randomUUID()
  assert.equal((await post('register', { email })).status, 202)
  const code = mail.get(email)
  assert.ok(code)
  const data = {
    email,
    code,
    password,
    confirmPassword: password,
    consentData: true,
    consentTerms: true,
    ...(await (await fetch(base + '/public/registration-documents')).json()),
  }
  const claims = await Promise.all([post('verify-email', data), post('mobile/verify-email', data)])
  assert.deepEqual(claims.map((r) => r.status).sort(), [200, 400])
  const owner = (await claims.find((r) => r.ok)!.json()).user
  mail.clear()
  assert.equal((await post('register', { email: email.toUpperCase() })).status, 202)
  assert.equal(mail.size, 0)
  assert.equal((await post('mobile/verify-email', data)).status, 400)
  const users = await prisma.user.findMany({ where: { email: { equals: email, mode: 'insensitive' } } })
  assert.deepEqual(
    users.map((u) => u.id),
    [owner.id],
  )
  assert.equal(await prisma.authSession.count({ where: { userId: owner.id } }), 1)
})

test('Website and APK return only the authenticated user’s organizations, members and sessions', async (t) => {
  const { base, close } = await testServer()
  const emails = [randomUUID() + '@example.test', randomUUID() + '@example.test']
  t.after(async () => {
    close()
    await prisma.documentFolder.deleteMany({ where: { organization: { contactEmail: { in: emails } } } })
    await prisma.organization.deleteMany({ where: { contactEmail: { in: emails } } })
    await prisma.user.deleteMany({ where: { email: { in: emails } } })
    await prisma.$disconnect()
  })
  const clients = await Promise.all(
    emails.map(async (email, index) => {
      const password = randomUUID()
      const user = await prisma.user.create({
        data: { email, emailVerifiedAt: new Date(), passwordHash: await passwordHash(password) },
      })
      const org = await createOrganization(user.id, {
        name: 'Команда ' + index,
        description: null,
        timezone: 'Europe/Moscow',
        contactEmail: email,
      })
      const response = await fetch(base + '/auth/' + (index ? 'mobile/login' : 'login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      assert.equal(response.status, 200)
      const grant = await response.json()
      assert.equal(grant.user.id, user.id)
      const get = (path: string) =>
        fetch(base + path, { headers: { Authorization: 'Bearer ' + grant.accessToken } })
      return { user, org, get }
    }),
  )
  for (const [i, client] of clients.entries()) {
    const other = clients[1 - i]
    const list = await (await client.get('/organizations')).json()
    assert.deepEqual(
      list.organizations.map((o: { id: string }) => o.id),
      [client.org.id],
    )
    const sessions = await (await client.get('/auth/sessions')).json()
    assert.equal(sessions.sessions.length, 1)
    assert.equal(sessions.sessions[0].current, true)
    assert.equal(
      (await prisma.authSession.findUniqueOrThrow({ where: { id: sessions.sessions[0].id } })).userId,
      client.user.id,
    )
    for (const suffix of ['', '/members', '/locations']) {
      assert.equal((await client.get('/organizations/' + client.org.id + suffix)).status, 200)
      const denied = await client.get('/organizations/' + other.org.id + suffix)
      assert.ok([403, 404].includes(denied.status), 'denied status ' + denied.status)
      const text = await denied.text()
      for (const field of [other.user.email, other.org.name, other.user.id]) assert(!text.includes(field))
    }
  }
})

test('Web and mobile reject stale edits to the same account in both directions', async (t) => {
  const { base, close } = await testServer()
  const email = randomUUID() + '@example.test',
    password = randomUUID()
  t.after(async () => {
    close()
    await prisma.user.deleteMany({ where: { email } })
    await prisma.$disconnect()
  })
  await prisma.user.create({
    data: { email, emailVerifiedAt: new Date(), passwordHash: await passwordHash(password) },
  })
  async function login(route: string) {
    const response = await fetch(base + '/auth/' + route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    assert.equal(response.status, 200)
    const { accessToken } = await response.json()
    return async (body?: object) =>
      fetch(base + '/profile', {
        method: body ? 'PATCH' : 'GET',
        headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
  }
  const web = await login('login'),
    app = await login('mobile/login')
  for (const [a, b, name] of [
    [web, app, 'Мария'],
    [app, web, 'Александр'],
  ] as const) {
    const { firstName, lastName, middleName, phone, bio, avatarUrl } = (await (await a()).json()).user
    const expectedProfile = { firstName, lastName, middleName, phone, bio, avatarUrl }
    const change = { firstName: name, lastName, middleName, phone, bio, expectedProfile }
    assert.equal((await a({ ...change, phone: '123' })).status, 400)
    assert.equal((await a(change)).status, 200)
    assert.equal((await b({ ...change, firstName: 'Антон' })).status, 409)
    assert.equal((await (await b()).json()).user.firstName, name)
    const independent = await b({ ...expectedProfile, expectedProfile, bio: 'Описание ' + name })
    assert.equal(independent.status, 200)
    const merged = (await (await a()).json()).user
    assert.equal(merged.firstName, name)
    assert.equal(merged.bio, 'Описание ' + name)
  }
})

test('Android inbox keeps request links inside the notification organization and point', () => {
  const id = randomUUID(),
    point = randomUUID(),
    request = randomUUID()
  const route = '/app/organizations/' + id + '/requests?tab=mine&request=' + request
  const notice = { organization: { id }, locationId: point, href: route } as HistoryNotification
  const eventUrl = '/app/organizations/' + id + '/events?event=' + randomUUID()
  assert.deepEqual(inboxTarget({...notice,href:eventUrl}), {
    org:id, point, module:'events', url:eventUrl+'&location='+point,
  })
  const scoped = eventUrl+'&location='+point
  assert.equal(inboxTarget({...notice,href:scoped})?.url, scoped)
  assert.equal(inboxTarget({...notice,href:scoped,eventId:randomUUID()}),null)
  assert.equal(inboxTarget({...notice,href:scoped.replace(point,randomUUID())}),null)
  assert.equal(inboxTarget({...notice,href:scoped+'&location='+point}),null)
  for (const href of [eventUrl + '&event=' + randomUUID(), eventUrl.replace(id, randomUUID()), eventUrl.replace('event=', 'request=')]) {
    assert.equal(inboxTarget({...notice,href}), null)
  }
  assert.deepEqual(inboxTarget(notice), {
    org: id,
    point,
    module: 'requests',
    url: route + '&location=' + point,
  })
  for (const href of [
    route.replace(id, randomUUID()),
    'https://example.test' + route,
    route + '&location=' + randomUUID(),
    route.replace('/requests', '/../requests'),
  ]) {
    assert.equal(inboxTarget({ ...notice, href }), null)
  }
})
