import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import {
  checkVersion,
  cleanSource,
  releaseContext,
  makeManifest,
  signManifest,
  verifyPackage,
} from '../../scripts/android-release.mjs'

test('release rejects both untracked and tracked changes and a different commit', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'staffly-gate-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
  git('init', '-q')
  writeFileSync(join(cwd, 'app.ts'), 'one')
  git('add', 'app.ts')
  git(
    '-c',
    'user.name=Test',
    '-c',
    'user.email=test@example.test',
    '-c',
    'commit.gpgsign=false',
    'commit',
    '-qm',
    'test',
  )
  const sha = git('rev-parse', 'HEAD')
  cleanSource(sha, cwd)
  assert.throws(() => cleanSource('f'.repeat(40), cwd), /SHA/)
  writeFileSync(join(cwd, 'new.ts'), 'new')
  assert.throws(() => cleanSource(sha, cwd), /clean/)
  rmSync(join(cwd, 'new.ts'))
  writeFileSync(join(cwd, 'app.ts'), 'two')
  assert.throws(() => cleanSource(sha, cwd), /clean/)
})
test('only protected beta workflow and increasing versions', () => {
  const env = {
    GITHUB_ACTIONS: 'true',
    GITHUB_REPOSITORY: 'example/test',
    GITHUB_EVENT_NAME: 'workflow_dispatch',
    GITHUB_REF: 'refs/heads/diploma-work',
    GITHUB_WORKFLOW_REF: 'example/test/.github/workflows/android-beta.yml@refs/heads/diploma-work',
  }
  releaseContext(env)
  assert.throws(() => releaseContext({ ...env, GITHUB_EVENT_NAME: 'pull_request' }))
  assert.throws(() => releaseContext({}))
  checkVersion(['android-beta-2'], 3)
  for (const code of [2, 3]) assert.throws(() => checkVersion(['android-beta-3'], code))
})
test('signed metadata pins APK, manifest, commit and certificate', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const apk = Buffer.from('fixture'),
    sha = 'a'.repeat(40),
    pin = 'b'.repeat(64)
  const data = makeManifest({
    apk,
    name: 'Staffly-0.2.1-3.apk',
    versionCode: 3,
    versionName: '0.2.1',
    certificate: pin,
    evidence: { headSha: sha, repository: 'example/test' },
  })
  const { bytes, signature } = signManifest(data, privateKey)
  const check = (body = bytes, file = apk, commit = sha, cert = pin) =>
    verifyPackage(body, signature, publicKey, file, commit, cert)
  assert.equal(check().versionCode, 3)
  assert.throws(() => check(Buffer.concat([bytes, Buffer.from(' ')])))
  assert.throws(() => check(bytes, Buffer.from('changed')))
  assert.throws(() => check(bytes, apk, 'bad'))
  assert.throws(() => check(bytes, apk, sha, 'bad'))
})
