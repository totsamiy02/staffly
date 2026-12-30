import { execFileSync } from 'node:child_process'
import { createHash, sign, verify } from 'node:crypto'

export function cleanSource(expected, cwd = process.cwd()) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
  if (git('status', '--porcelain=v1', '--untracked-files=all', '--ignore-submodules=none'))
    throw new Error('Release requires a clean checkout, including untracked files')
  if (!/^[a-f0-9]{40}$/.test(expected ?? '') || git('rev-parse', 'HEAD') !== expected)
    throw new Error('Release SHA mismatch')
}

export function releaseContext(env) {
  const { GITHUB_SHA: sha, GITHUB_REPOSITORY: repository, GITHUB_REF: ref } = env
  if (
    env.GITHUB_ACTIONS !== 'true' ||
    env.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
    ref !== 'refs/heads/diploma-work' ||
    env.GITHUB_WORKFLOW_REF !== repository + '/.github/workflows/android-beta.yml@' + ref
  )
    throw new Error('Official APK requires the protected Android beta workflow')
  const evidence = { repository, runId: Number(env.CI_RUN_ID), runAttempt: Number(env.CI_ATTEMPT) }
  return { sha, evidence }
}

export function makeManifest({
  apk,
  name,
  versionCode,
  versionName,
  certificate,
  origin,
  evidence,
  apiContract,
  notes,
}) {
  if (
    !Number.isSafeInteger(versionCode) ||
    versionCode < 1 ||
    !/^\d+\.\d+\.\d+$/.test(versionName) ||
    name !== 'Staffly-' + versionName + '-' + versionCode + '.apk' ||
    !/^[a-f0-9]{64}$/.test(certificate)
  )
    throw new Error('Invalid Android metadata')
  const tag = 'android-beta-' + versionCode
  return {
    channel: 'beta',
    appId: 'ru.staffly.app',
    versionCode,
    versionName,
    tag,
    origin,
    apiContract,
    notes,
    source: evidence.headSha,
    ci: evidence,
    certificate,
    createdAt: new Date().toISOString(),
    file: name,
    bytes: apk.length,
    sha256: createHash('sha256').update(apk).digest('hex'),
    url: 'https://github.com/' + evidence.repository + '/releases/download/' + tag + '/' + name,
  }
}

export function signManifest(manifest, key) {
  const bytes = Buffer.from(JSON.stringify(manifest, null, 2) + '\n')
  return { bytes, signature: sign(null, bytes, key) }
}

export function verifyPackage(bytes, signature, publicKey, apk, sha, expectedCertificate) {
  if (!verify(null, bytes, publicKey, signature)) throw new Error('Invalid manifest signature')
  const data = JSON.parse(bytes)
  if (
    data.source !== sha ||
    data.ci.headSha !== sha ||
    data.channel !== 'beta' ||
    data.appId !== 'ru.staffly.app' ||
    data.certificate !== expectedCertificate ||
    data.bytes !== apk.length ||
    data.sha256 !== createHash('sha256').update(apk).digest('hex')
  )
    throw new Error('Release integrity check failed')
  return data
}

export function checkVersion(tags, code) {
  if (
    !Number.isSafeInteger(code) ||
    code < 1 ||
    tags.some((tag) => {
      const match = /^android-(?:beta|stable)-(\d+)$/.exec(tag)
      return match && Number(match[1]) >= code
    })
  )
    throw new Error('Android versionCode must increase')
}
