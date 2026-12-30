import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { previewEdge, previewOrigin } from '../../deploy/preview/edge.ts'
import { prisma } from '../../src/server/db.ts'
import { testServer } from '../android/server.ts'

test('local HTTPS preview isolates service paths, cookie origin, account and API', async (t) => {
  const origin = 'https://127.0.0.1'
  const env = { ...process.env, APP_ORIGIN: origin }
  for (const override of [
    { APP_ORIGIN: 'http://127.0.0.1' },
    { SMTP_USER: 'mail' },
    { DATABASE_URL: 'postgresql://loadbench@127.0.0.1:5432/real' },
    { ISOLATED_TEST_CLUSTER: 'false' },
  ])
    assert.throws(() => previewOrigin({ ...env, ...override }))
  const folder = mkdtempSync(join(tmpdir(), 'staffly-edge-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const key = join(folder, 'key.pem'),
    cert = join(folder, 'cert.pem')
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
      '-addext',
      'subjectAltName=IP:127.0.0.1',
      '-keyout',
      key,
      '-out',
      cert,
    ],
    { stdio: 'ignore' },
  )
  writeFileSync(join(folder, 'index.html'), '<title>Preview</title>')
  const { base, mail, close, app } = await testServer()
  const email = randomUUID() + '@example.test',
    password = randomUUID() + ' Aa1!'
  t.after(async () => {
    close()
    await prisma.user.deleteMany({ where: { email } })
    await prisma.$disconnect()
  })
  const server = createServer(
    { key: readFileSync(key), cert: readFileSync(cert) },
    previewEdge(app, env, folder),
  )
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
  })
  const address = server.address()
  assert(address && typeof address !== 'string')
  const port = address.port
  const get = (path: string, body?: object, headers: Record<string, string> = {}) =>
    new Promise<{ status: number; body: string; cookies: string[] }>((resolve, reject) => {
      const req = request(
        {
          hostname: '127.0.0.1',
          port,
          path,
          method: body ? 'POST' : 'GET',
          agent: false,
          ca: readFileSync(cert),
          headers: { Host: '127.0.0.1', Origin: origin, 'Content-Type': 'application/json', ...headers },
        },
        (res) => {
          let value = ''
          res.on('data', (part) => {
            value += part
          })
          res.on('end', () =>
            resolve({ status: res.statusCode!, body: value, cookies: res.headers['set-cookie'] ?? [] }),
          )
        },
      )
      req.on('error', reject)
      req.end(body ? JSON.stringify(body) : undefined)
    })
  assert.equal((await get('/')).status, 200)
  for (const path of [
    '/admin',
    '/api/admin',
    '/api/database-status',
    '/health/live',
    '/health/ready',
    '/internal/metrics',
    '/api/auth/register',
    '/.env',
    '/api/unknown',
  ])
    assert.equal((await get(path)).status, 404, path)
  assert.equal((await get('/api/organizations')).status, 401)
  const post = (path: string, data: object) =>
    fetch(base + '/auth/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
  const versions = await (await fetch(base + '/public/registration-documents')).json()
  assert.equal((await post('register', { email })).status, 202)
  assert.equal(
    (
      await post('mobile/verify-email', {
        ...versions,
        email,
        password,
        confirmPassword: password,
        code: mail.get(email),
        consentData: true,
        consentTerms: true,
      })
    ).status,
    200,
  )
  assert.equal(
    (await get('/api/auth/login', { email, password }, { Origin: 'https://other.invalid' })).status,
    403,
  )
  const login = await get('/api/auth/login', { email, password })
  assert.equal(login.status, 200)
  assert.match(login.cookies.join(';'), /HttpOnly/)
  assert.match(login.cookies.join(';'), /Secure/)
  const auth = { Authorization: 'Bearer ' + JSON.parse(login.body).accessToken }
  assert.equal((await get('/api/organizations', undefined, auth)).status, 200)
  assert.equal((await get('/api/admin', undefined, auth)).status, 404)
  assert.notEqual(
    (await get('/api/organizations/' + randomUUID() + '/requests/mine', undefined, auth)).status,
    200,
  )
})
