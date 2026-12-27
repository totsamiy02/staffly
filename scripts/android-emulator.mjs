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
const action = process.argv[2]
const target = process.env.STAFFLY_AVD || 'Staffly_Lite'
const initial = devices()
if (action === 'stop' || action === 'toggle') {
  const serial = initial
    .map((line) => line.split(/\s+/)[0])
    .find((id) => read(adb, ['-s', id, 'emu', 'avd', 'name']).split(/\r?\n/)[0] === target)
  if (serial) {
    console.log('Выключаю ' + target)
    read(adb, ['-s', serial, 'emu', 'kill'])
    const deadline = Date.now() + 30000
    while (devices().some((line) => line.split(/\s+/)[0] === serial)) {
      if (Date.now() >= deadline) throw new Error('Не удалось подтвердить остановку ' + target)
      await sleep(500)
    }
    console.log(target + ' отключён.')
    process.exit(0)
  }
  if (action === 'stop') {
    console.log(target + ' уже выключен.')
    process.exit(0)
  }
  if (initial.length) throw new Error('Запущен другой эмулятор. Сначала остановите его.')
}
if (!initial.length) {
  const names = read(emulator, ['-list-avds']).split(/\r?\n/).filter(Boolean)
  const avd = action === 'toggle' ? target : process.env.STAFFLY_AVD || names.find((name) => name === 'Staffly_Lite') || (names.length === 1 && names[0])
  if (!names.includes(avd)) throw new Error('Выберите STAFFLY_AVD из списка: ' + names.join(', '))
  console.log('Запускаю ' + avd + ' для Emulator Dock')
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
    console.log('Готово. В VS Code нажмите ⌘⇧P → Android Emulator: Open Emulator Beside Editor → ' + serial)
    if (action === 'open' || action === 'toggle') {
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
