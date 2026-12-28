import { closeSync, mkdirSync, mkdtempSync, openSync, readSync, fstatSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const allowed = ['lint', 'lint:styles', 'build', 'android:web', 'android:build', 'test:android:api', 'test:android:ui']
const tasks = process.argv.slice(2)
if (!tasks.length || tasks.some(task => !allowed.includes(task))) {
  console.error('npm run check:brief -- ' + allowed.join(' '))
  process.exit(2)
}

const root = 'artifacts/tests'
mkdirSync(root, { recursive: true })
const dir = mkdtempSync(join(root, 'brief-'))
const queue = new Set()
for (const task of tasks) {
  if (task === 'test:android:ui') queue.add('android:web')
  queue.add(task)
}
for (const task of queue) {
  const file = join(dir, task.replaceAll(':', '-') + '.log')
  const fd = openSync(file, 'wx+', 0o600)
  const start = Date.now()
  try {
    const result = spawnSync(process.execPath, [process.env.npm_execpath, 'run', task], {
      stdio: ['ignore', fd, fd]
    })
    const ok = result.status === 0
    console.log(ok ? 'OK' : 'FAIL', task, Math.round((Date.now() - start) / 1000) + 's', file)
    if (!ok) {
      const size = fstatSync(fd).size
      const tail = Buffer.alloc(Math.min(size, 2048))
      readSync(fd, tail, 0, tail.length, size - tail.length)
      console.error(result.error?.message || result.signal || tail.toString().trim().split('\n').slice(-10).join('\n'))
      process.exitCode = result.status ?? 1
      break
    }
  } finally {
    closeSync(fd)
  }
}
