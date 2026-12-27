import { packageAndroid } from './android-package.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, copyFileSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || join(homedir(), 'Library/Android/sdk')
const jdk = join(homedir(), 'Library/Java/JavaVirtualMachines/staffly-21/Contents/Home')
const env = { ...process.env, ANDROID_HOME: sdk }
if (!env.JAVA_HOME && existsSync(jdk)) env.JAVA_HOME = jdk

function run(command, args, cwd = '.') {
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

const mode = process.argv[2]
const release = mode === 'release' || mode === 'draft'
if (release) {
  const origin = env.ORG_GRADLE_PROJECT_stafflyOrigin
  if (!origin || !origin.startsWith('https://') || new URL(origin).origin !== origin)
    throw new Error('Укажите HTTPS-адрес Staffly без пути в ORG_GRADLE_PROJECT_stafflyOrigin.')
  for (const key of [
    'STAFFLY_KEYSTORE',
    'STAFFLY_KEY_ALIAS',
    'STAFFLY_STORE_PASSWORD',
    'STAFFLY_KEY_PASSWORD',
  ]) {
    if (!env[key]) throw new Error('Не настроена подпись: ' + key)
  }
  if (
    mode === 'draft' &&
    execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { encoding: 'utf8' }).trim()
  )
    throw new Error('Сначала сохраните изменения в Git.')
}
run('npm', ['run', 'android:web'])
run('npx', ['cap', 'sync', 'android'])
// Avoid iCloud duplicating Gradle intermediates while a task is writing them.
const args = [
  release ? ':app:assembleRelease' : ':app:assembleDebug',
  ':app:testDebugUnitTest',
  '--max-workers=4',
]
if (mode === 'provider' || process.env.CI) args.push(':app:assembleDebugAndroidTest')
const cloud = process.platform === 'darwin' && process.cwd().includes('/Mobile Documents/')
const id = createHash('sha256').update(process.cwd()).digest('hex').slice(0, 16)
const cache = join(homedir(), 'Library/Caches/Staffly', id)
if (cloud) args.push('--project-cache-dir', join(cache, 'gradle'), '-PstafflyBuildDir=' + cache)
run('./gradlew', args, 'android')
const variant = release ? 'release' : 'debug'
const directory = join(cloud ? join(cache, 'app') : 'android/app/build', 'outputs/apk', variant)
packageAndroid({ directory, release, sdk, env, draft: mode === 'draft' })
const output = 'android/app/build/outputs/apk/debug'
if (cloud && !release) {
  mkdirSync(output, { recursive: true })
  copyFileSync(join(cache, 'app/outputs/apk/debug/app-debug.apk'), join(output, 'app-debug.apk'))
}
if (mode === 'run') {
  const adb = join(sdk, 'platform-tools/adb')
  for (const port of [3001, 5173]) run(adb, ['reverse', 'tcp:' + port, 'tcp:' + port])
  run(adb, ['install', '-r', join(output, 'app-debug.apk')])
  run(adb, ['shell', 'am', 'start', '-n', 'ru.staffly.app.debug/ru.staffly.app.MainActivity'])
}

if (mode === 'provider') {
  const adb = join(sdk, 'platform-tools/adb')
  const testDir = cloud ? join(cache, 'app') : 'android/app/build'
  run(adb, ['-e', 'install', '-r', join(output, 'app-debug.apk')])
  run(adb, ['-e', 'install', '-r', join(testDir, 'outputs/apk/androidTest/debug/app-debug-androidTest.apk')])
}
