import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash, createPrivateKey, createPublicKey } from 'node:crypto'
import { join } from 'node:path'
import { verifyReleaseEvidence } from './verify-release-evidence.ts'
import {
  cleanSource,
  releaseContext,
  checkVersion,
  makeManifest,
  signManifest,
  verifyPackage,
} from './android-release.mjs'

const env = process.env
const { sha, evidence } = releaseContext(env)
cleanSource(sha)
const ci = await verifyReleaseEvidence(evidence, sha)
const origin = env.ORG_GRADLE_PROJECT_stafflyOrigin
if (!origin?.startsWith('https://') || new URL(origin).origin !== origin) throw new Error('Invalid origin')
const apiContract = env.STAFFLY_API_CONTRACT
const notes = env.STAFFLY_NOTES?.trim()
if (!apiContract || !notes || notes.length > 4000) throw new Error('Missing API contract or release notes')
const metadata = JSON.parse(
  readFileSync('android/app/build/outputs/apk/release/output-metadata.json', 'utf8'),
)
const { versionName, versionCode } = metadata.elements[0]
if (
  metadata.applicationId !== 'ru.staffly.app' ||
  metadata.elements.length !== 1 ||
  !/^\d+\.\d+\.\d+$/.test(versionName)
)
  throw new Error('Invalid application')
checkVersion(execFileSync('git', ['tag', '-l', 'android-*'], { encoding: 'utf8' }).split('\n'), versionCode)
const dir = 'artifacts/android/release'
const name = 'Staffly-' + versionName + '-' + versionCode + '.apk'
const target = join(dir, name)
const input = 'artifacts/android/unsigned/' + name
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const fingerprint = env.STAFFLY_CERT_SHA256?.toLowerCase()
const publicKey = createPublicKey(env.STAFFLY_MANIFEST_PUBLIC_KEY)
if (publicKey.asymmetricKeyType !== 'ed25519' || !/^[a-f0-9]{64}$/.test(fingerprint ?? ''))
  throw new Error('Missing release pins')
const manifest = join(dir, 'manifest.json')
const tool = join(env.ANDROID_HOME, 'build-tools/35.0.0/apksigner')
if (process.argv[2] === 'sign') {
  mkdirSync(dir, { recursive: true })
  const key = createPrivateKey(env.STAFFLY_MANIFEST_SIGNING_KEY)
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('Expected Ed25519')
  if (hash(readFileSync(input)) !== env.UNSIGNED_HASH) throw new Error('Unsigned artifact changed')
  execFileSync(
    tool,
    [
      'sign',
      '--ks',
      env.STAFFLY_KEYSTORE,
      '--ks-key-alias',
      env.STAFFLY_KEY_ALIAS,
      '--ks-pass',
      'env:STAFFLY_STORE_PASSWORD',
      '--key-pass',
      'env:STAFFLY_KEY_PASSWORD',
      '--out',
      target,
      input,
    ],
    { stdio: 'inherit' },
  )
  const apk = readFileSync(target)
  const data = makeManifest({
    apk,
    name,
    versionCode,
    versionName,
    certificate: fingerprint,
    origin,
    evidence: ci,
    apiContract,
    notes,
  })
  const { bytes, signature } = signManifest(data, key)
  writeFileSync(manifest, bytes)
  writeFileSync(manifest + '.sig', signature)
  writeFileSync(target + '.sha256', data.sha256 + '  ' + name + '\n')
}
const certs = execFileSync(tool, ['verify', '--print-certs', target], { encoding: 'utf8' })
const pins = [...certs.matchAll(/^Signer #\d+ certificate SHA-256 digest: ([a-f0-9]+)$/gm)]
if (pins.length !== 1 || pins[0][1] !== fingerprint) throw new Error('Unexpected APK signer')
const data = verifyPackage(
  readFileSync(manifest),
  readFileSync(manifest + '.sig'),
  publicKey,
  readFileSync(target),
  sha,
  fingerprint,
)
if (
  data.versionCode !== versionCode ||
  data.versionName !== versionName ||
  data.file !== name ||
  data.origin !== origin ||
  data.apiContract !== apiContract ||
  data.notes !== notes ||
  data.ci.runId !== ci.runId ||
  data.ci.runAttempt !== ci.runAttempt ||
  readFileSync(target + '.sha256', 'utf8') !== data.sha256 + '  ' + name + '\n'
)
  throw new Error('Release metadata mismatch')
if (process.argv[2] === 'publish') {
  cleanSource(sha)
  execFileSync(
    'gh',
    [
      'release',
      'create',
      data.tag,
      target,
      target + '.sha256',
      manifest,
      manifest + '.sig',
      '--target',
      sha,
      '--prerelease',
      '--title',
      'Staffly Android ' + versionName + ' beta ' + versionCode,
      '--notes',
      notes,
    ],
    { stdio: 'inherit' },
  )
}
