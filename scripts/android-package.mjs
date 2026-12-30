import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function packageAndroid({ directory, release }) {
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
    if (!/^assets\/pdf\.worker\.min-[\w-]+\.mjs$/.test(path) && !/^(index\.html|assets\/[\w.-]+\.(js|css|svg|png|webp|woff2?))$/.test(path))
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
  const output = 'artifacts/android/' + (release ? 'unsigned' : 'debug')
  mkdirSync(output, { recursive: true })
  const name = 'Staffly-' + versionName + '-' + versionCode + (release ? '' : '-debug') + '.apk'
  const target = join(output, name)
  copyFileSync(apk, target)
  const digest = createHash('sha256').update(readFileSync(target)).digest('hex')
  writeFileSync(target + '.sha256', digest + '  ' + name + '\n')
  console.log('Staffly Android', versionName, '(' + versionCode + ')', target, digest)
}
