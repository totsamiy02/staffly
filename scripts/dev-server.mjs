import { spawn } from 'node:child_process'
import { existsSync, readFileSync, watch } from 'node:fs'
import { parseEnv } from 'node:util'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const envFile = 'src/server/.env'
const prismaConfig = 'prisma7.config.ts'
const prismaCli = 'node_modules/prisma/build/index.js'
const watched = ['src/server', 'src/shared', 'src/app/access', 'src/app/requests', 'src/app/schedule', 'src/app/notifications', 'src/app/file-preview', 'src/app/subscriptions']
const watchers = []
let api, prisma, timer
let shutdownMs = 30000
let preparing = false
let restartRequested = false
let generateRequested = true
let stopping = false

function readEnvironment() {
  const env = { ...parseEnv(readFileSync(path.join(root, envFile), 'utf8')), ...process.env }
  if (!env.DATABASE_URL) throw new Error('Укажите DATABASE_URL в окружении локального API.')
  const timeout = env.HTTP_SHUTDOWN_TIMEOUT_MS ? Number(env.HTTP_SHUTDOWN_TIMEOUT_MS) : 30000
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 120000) {
    throw new Error('HTTP_SHUTDOWN_TIMEOUT_MS must be an integer between 1 and 120000')
  }
  return { ...env, NODE_ENV: 'development', HTTP_SHUTDOWN_TIMEOUT_MS: String(timeout), PRISMA_ENV_FILE: envFile }
}

function launch(env) {
  shutdownMs = Number(env.HTTP_SHUTDOWN_TIMEOUT_MS)
  const server = spawnNode(['--import', 'tsx', 'src/server/index.ts'], env)
  api = server
  server.on('error', error => console.error('Не удалось запустить API:', error.message))
  server.once('close', () => { if (api === server) api = undefined })
}

function spawnNode(args, env) {
  return spawn(process.execPath, args, { cwd: root, env, stdio: 'inherit' })
}

async function runPrisma(args, env) {
  const command = spawnNode([prismaCli, ...args, '--config', prismaConfig], env)
  prisma = command
  try {
    await new Promise((resolve, reject) => {
      command.once('error', reject)
      command.once('close', code => {
        if (code === 0) resolve()
        else reject(new Error(`prisma ${args.join(' ')} завершилась с ошибкой`))
      })
    })
  } finally { prisma = undefined }
}

async function stopProcess(active, graceMs) {
  if (!active?.pid || active.exitCode !== null || active.signalCode !== null) return
  await new Promise(resolve => {
    const force = setTimeout(() => active.kill('SIGKILL'), graceMs)
    active.once('exit', () => { clearTimeout(force); resolve() })
    active.kill('SIGTERM')
  })
}

async function restart() {
  if (stopping || preparing) return
  preparing = true
  restartRequested = false
  const regenerate = generateRequested
  generateRequested = false
  try {
    if (api) {
      console.log('API: обновляем сервер после изменений…')
      await stopProcess(api, shutdownMs + 5000)
    }
    if (stopping) return
    const env = readEnvironment()
    await runPrisma(['migrate', 'deploy'], env)
    if (regenerate && !stopping) await runPrisma(['generate'], env)
    // An edit during preparation needs its own schema check before API boot.
    if (!stopping && !restartRequested) launch(env)
  } catch (error) {
    generateRequested ||= regenerate
    if (!stopping) console.error('API ожидает успешной подготовки базы:', error.message)
  } finally {
    preparing = false
    if (restartRequested) schedule()
  }
}

function schedule(regenerate = false) {
  if (stopping) return
  restartRequested = true
  generateRequested ||= regenerate
  clearTimeout(timer)
  timer = setTimeout(() => { void restart() }, 700)
}

for (const directory of watched.filter(directory => existsSync(path.join(root, directory)))) {
  watchers.push(watch(path.join(root, directory), { recursive: true }, (_event, name) => {
    const file = String(name ?? '')
    if (directory === 'src/server' && file === '.env') schedule(true)
    else if (!file || file.endsWith('.ts') && !/(?:^|[/\\])(?:generated|node_modules)[/\\]/.test(file)) schedule()
  }))
}
watchers.push(watch(path.join(root, 'prisma'), { recursive: true }, (_event, name) => {
  const file = String(name ?? '').split(path.sep)
  if (!file[0] || file[0] === 'schema.prisma') schedule(true)
  else if (file[0] === 'migrations') schedule()
}))
watchers.push(watch(root, (_event, name) => { if (name === prismaConfig) schedule(true) }))

async function stop() {
  if (stopping) return
  stopping = true
  clearTimeout(timer)
  watchers.forEach(watcher => watcher.close())
  await Promise.all([stopProcess(api, shutdownMs + 5000), stopProcess(prisma, 5000)])
}

process.on('SIGINT', () => { void stop() })
process.on('SIGTERM', () => { void stop() })
void restart()
