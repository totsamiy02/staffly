import { execFileSync, spawn } from 'node:child_process'
import { homedir, availableParallelism } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || join(homedir(), 'Library/Android/sdk')
const emulator = join(sdk, 'emulator/emulator')
const adb = join(sdk, 'platform-tools/adb')
const read = (file, args) => execFileSync(file, args, { encoding: 'utf8', timeout: 10000 }).trim()
const devices = () =>
  read(adb, ['devices'])
    .split('\n')
    .filter((line) => /^emulator-\d+\s/.test(line))
if (!devices().length) {
  const names = read(emulator, ['-list-avds']).split(/\r?\n/).filter(Boolean)
  const avd = process.env.STAFFLY_AVD || (names.length === 1 && names[0])
  if (!names.includes(avd)) throw new Error('Выберите STAFFLY_AVD из списка: ' + names.join(', '))
  console.log('Запускаю ' + avd + ' для VS Scrcpy')
  const options = ['-avd', avd, '-no-window', '-no-audio']
  if (process.platform === 'darwin' && process.arch === 'arm64') {
    options.push('-cores', String(Math.min(4, availableParallelism())), '-gpu', 'host')
  }
  const child = spawn(emulator, options, { detached: true, stdio: 'ignore' })
  child.unref()
}
const deadline = Date.now() + 150000
while (Date.now() < deadline) {
  const list = devices()
  if (list.length > 1) throw new Error('Оставьте один запущенный эмулятор.')
  const serial = list[0]?.match(/^(emulator-\d+)\s+device$/)?.[1]
  if (serial && read(adb, ['-s', serial, 'shell', 'getprop', 'sys.boot_completed']) === '1') {
    console.log('Готово. В VS Code нажмите ⌘⇧P → Scrcpy: Start Screen Mirror → ' + serial)
    if (process.argv[2] === 'open') {
      const device = (...args) => read(adb, ['-s', serial, ...args])
      for (const port of ['tcp:3001', 'tcp:5173']) device('reverse', port, port)
      if (!device('shell', 'pm', 'path', 'ru.staffly.app.debug')) {
        throw new Error('Сначала установите Staffly через npm run android:mirror')
      }
      device('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP')
      console.log(device('shell', 'am', 'start', '-W', '-n', 'ru.staffly.app.debug/ru.staffly.app.MainActivity'))
      break
    }
    const result = spawn(process.execPath, ['scripts/android.mjs', 'run'], {
      env: { ...process.env, ANDROID_SERIAL: serial },
      stdio: 'inherit',
    })
    result.on('exit', (code) => {
      process.exitCode = code ?? 1
    })
    break
  }
  await sleep(1500)
  if (Date.now() >= deadline) throw new Error('Эмулятор не загрузился за 150 секунд.')
}
