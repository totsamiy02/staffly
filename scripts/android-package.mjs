import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function packageAndroid({ directory, release, sdk, env, draft }) {
  const metadata = JSON.parse(readFileSync(join(directory, 'output-metadata.json'), 'utf8'))
  const [{ versionName, versionCode, outputFile }] = metadata.elements
  const apk = join(directory, outputFile)
  const expectedId = release ? 'ru.staffly.app' : 'ru.staffly.app.debug'
  if (metadata.applicationId !== expectedId || metadata.elements.length !== 1)
    throw new Error('Unexpected APK')
  const entries = execFileSync('unzip', ['-Z1', apk], { encoding: 'utf8' }).trim().split('\n')
  // Only the independently built Vite bundle and Capacitor runtime belong in the APK.
  const allowed = new Set([
    'assets/capacitor.config.json',
    'assets/capacitor.plugins.json',
    'assets/native-bridge.js',
    'assets/public/cordova.js',
    'assets/public/cordova_plugins.js',
  ])
  const files = readdirSync('dist-android', { recursive: true, withFileTypes: true }).filter((item) =>
    item.isFile(),
  )
  for (const file of files) {
    const path = join(file.parentPath, file.name).replace(/^dist-android\//, '')
    if (!/^(index\.html|assets\/[\w.-]+\.(js|css|svg|png|webp|woff2?))$/.test(path))
      throw new Error('Unexpected mobile resource: ' + path)
    const entry = 'assets/public/' + path
    const packaged = execFileSync('unzip', ['-p', apk, entry], { maxBuffer: 32 * 1024 * 1024 })
    if (!packaged.equals(readFileSync(join('dist-android', path))))
      throw new Error('Bundle mismatch: ' + path)
    allowed.add(entry)
  }
  for (const entry of entries) {
    if (
      (entry.startsWith('assets/') && !allowed.has(entry)) ||
      /(^|\/)(\.env(\.|$)|\.git\/)|\.(jks|keystore|pem|sql|map)$/i.test(entry)
    ) {
      throw new Error('Unexpected APK entry: ' + entry)
    }
  }
  if (JSON.parse(execFileSync('unzip', ['-p', apk, 'assets/capacitor.config.json'], { encoding: 'utf8' })).server?.url)
    throw new Error('Remote UI is disabled')
  const output = 'artifacts/android/' + (release ? 'release' : 'debug')
  mkdirSync(output, { recursive: true })
  const name = 'Staffly-' + versionName + '-' + versionCode + (release ? '' : '-debug') + '.apk'
  const target = join(output, name)
  if (release) {
    const tool = join(sdk, 'build-tools/35.0.0/apksigner')
    const args = [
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
      apk,
    ]
    execFileSync(tool, args, { env, stdio: 'inherit' })
    execFileSync(tool, ['verify', '--verbose', target], { env, stdio: 'inherit' })
  } else copyFileSync(apk, target)
  const digest = createHash('sha256').update(readFileSync(target)).digest('hex')
  writeFileSync(target + '.sha256', digest + '  ' + name + '\n')
  console.log('Staffly Android', versionName, '(' + versionCode + ')', target, digest)
  if (draft) {
    const repo = 'totsamiy02/staffly'
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
    const runs = JSON.parse(
      execFileSync(
        'gh',
        [
          'run',
          'list',
          '-R',
          repo,
          '--workflow',
          'ci.yml',
          '--commit',
          sha,
          '--event',
          'push',
          '--limit',
          '1',
          '--json',
          'conclusion,headSha',
        ],
        { encoding: 'utf8' },
      ),
    )
    if (runs[0]?.headSha !== sha || runs[0]?.conclusion !== 'success')
      throw new Error('Для этого коммита ещё нет успешного CI после push.')
    const tag = 'android-v' + versionName
    const existing = execFileSync(
      'git',
      ['ls-remote', '--tags', 'https://github.com/' + repo + '.git', 'refs/tags/' + tag],
      { encoding: 'utf8' },
    )
    if (existing.trim()) throw new Error('Версия уже выпущена. Измените android/version.properties.')
    execFileSync(
      'gh',
      [
        'release',
        'create',
        tag,
        '-R',
        repo,
        '--draft',
        '--target',
        sha,
        '--title',
        'Staffly Android ' + versionName,
        '--notes',
        'Staffly Android ' + versionName + ' (сборка ' + versionCode + '). SHA-256: ' + digest,
        target,
        target + '.sha256',
      ],
      { stdio: 'inherit' },
    )
  }
}
