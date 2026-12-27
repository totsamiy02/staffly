import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { prisma } from '../../src/server/db.ts'
import { testServer } from './server.ts'

test('Android registration, isolated web cookies, organizations and session revocation', async (t) => {
  const { base, mail, close } = await testServer()
  const email = randomUUID() + '@example.test'
  const password = 'Example for isolated test ' + randomUUID()
  const post = (path: string, body: object, headers = {}) =>
    fetch(base + '/auth/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    })
  const get = (token: string, path = '/organizations') =>
    fetch(base + path, { headers: { Authorization: 'Bearer ' + token } })
  t.after(async () => {
    close()
    await prisma.organization.deleteMany({ where: { contactEmail: email } })
    await prisma.user.deleteMany({ where: { email } })
    await prisma.$disconnect()
  })

  const versions = await (await fetch(base + '/public/registration-documents')).json()
  assert.equal((await post('register', { email })).status, 202)
  const code = mail.get(email)
  assert.match(code!, /^\d{6}$/)
  const data = {
    email,
    code,
    password,
    confirmPassword: password,
    consentData: true,
    consentTerms: true,
    ...versions,
  }
  assert.equal((await post('mobile/verify-email', { ...data, consentTerms: false })).status, 400)
  const verified = await post('mobile/verify-email', data)
  assert.equal(verified.status, 200)
  assert.equal(verified.headers.has('set-cookie'), false)
  const grant = await verified.json()
  assert.equal(grant.user.email, email)
  assert.deepEqual(await (await get(grant.accessToken)).json(), { organizations: [] })

  const web = await post('login', { email, password })
  assert.equal(web.status, 200)
  const cookies = web.headers
    .getSetCookie()
    .map((item) => item.split(';')[0])
    .join('; ')
  assert.match(cookies, /staffly_refresh=/)
  const browser = await web.json()
  assert.equal(browser.user.id, grant.user.id)
  assert.equal(browser.refreshToken, undefined)
  assert.equal((await post('mobile/refresh', grant, { Cookie: cookies })).status, 403)
  assert.equal((await post('mobile/login', { email, password }, { Origin: 'https://localhost' })).status, 403)
  assert.equal((await post('refresh', {}, { Cookie: 'staffly_refresh=' + grant.refreshToken })).status, 401)
  assert.equal((await post('mobile/refresh', { ...grant, deviceToken: 'x'.repeat(64) })).status, 401)

  const org = await prisma.organization.create({
    data: {
      name: 'Маяк',
      contactEmail: email,
      timezone: 'Europe/Moscow',
      createdByUserId: grant.user.id,
      members: { create: { userId: grant.user.id, role: 'OWNER' } },
    },
  })
  const list = await (await get(grant.accessToken)).json()
  assert.equal(list.organizations[0].id, org.id)
  assert.deepEqual(list, await (await get(browser.accessToken)).json())
  const rotated = await (await post('mobile/refresh', grant)).json()
  assert.ok(rotated.refreshToken && rotated.refreshToken !== grant.refreshToken)
  assert.equal((await (await post('mobile/refresh', grant)).json()).refreshToken, rotated.refreshToken)
  assert.equal((await post('mobile/logout', rotated)).status, 204)
  assert.equal((await get(rotated.accessToken)).status, 401)
  assert.equal((await post('mobile/refresh', rotated)).status, 401)
  assert.equal((await get(browser.accessToken)).status, 200)
  const phone = await (await post('mobile/login', { email, password })).json()
  assert.equal((await get(phone.accessToken)).status, 200)
  assert.equal(
    (await post('sessions/revoke-others', {}, { Authorization: 'Bearer ' + browser.accessToken })).ok,
    true,
  )
  assert.equal((await get(phone.accessToken)).status, 401)
  assert.equal((await post('refresh', {}, { Cookie: cookies })).status, 200)
})
