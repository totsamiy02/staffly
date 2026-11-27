import { captureWorkerFailure } from './support/diagnostics.ts'
import { safeError } from './security/safe-error.ts'
type Options = {
  name: string
  intervalMs: number
  run: (shouldContinue: () => boolean) => Promise<unknown>
  retryExpiredTransaction?: boolean
}

type TaskState = { name:string; intervalMs:number; startedAt:number; runStartedAt:number; finishedAt:number; lastSuccessAt:number|null; failures:number; runs:number; running:boolean; error:ReturnType<typeof safeError>|null }
const states = new Set<TaskState>()
export function backgroundTaskSnapshot() {
  return [...states].map(({name,intervalMs,runStartedAt,finishedAt,lastSuccessAt,failures,runs,running,error})=>({name,intervalMs,startedAt:new Date(runStartedAt).toISOString(),finishedAt:runs?new Date(finishedAt).toISOString():null,lastSuccessAt:lastSuccessAt?new Date(lastSuccessAt).toISOString():null,failures,runs,running,durationMs:Math.max(0,(running?Date.now():finishedAt)-runStartedAt),error}))
}
export function backgroundTasksHealthy(now = Date.now()) {
  return [...states].every(state => state.failures < 3 && now - (state.running ? state.startedAt : state.finishedAt) < Math.max(300000, state.intervalMs * 3))
}

export async function retryExpiredTransaction<T>(name: string, run: () => Promise<T>, canRetry = () => true): Promise<T> {
  try {
    return await run()
  } catch (error) {
    // P2028 also covers closed or unknown transactions with no safe retry guarantee.
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'P2028' || !canRetry()) throw error
    if (!error.message.includes('cannot be executed on an expired transaction.') &&
      !error.message.includes('Unable to start a transaction in the given time.')) throw error
    console.warn(`${name}: transaction timed out; retrying with a fresh transaction.`)
    return run()
  }
}

export function startBackgroundTask({ name, intervalMs, run, retryExpiredTransaction: retryCycle = false }: Options) {
  let stopped = false
  const state:TaskState = { name,intervalMs,startedAt:Date.now(),runStartedAt:Date.now(),finishedAt:Date.now(),lastSuccessAt:null,failures:0,runs:0,running:false,error:null }
  states.add(state)
  let current: Promise<void> | undefined
  const tick = () => {
    if (stopped || current) return
    state.running = true; state.startedAt = state.runStartedAt = Date.now()
    current = Promise.resolve().then(async () => {
      if (stopped) return
      const shouldContinue = () => { state.startedAt = Date.now(); return !stopped }
      if (retryCycle) await retryExpiredTransaction(name, () => run(shouldContinue), () => !stopped)
      else await run(shouldContinue)
    }).then(() => { state.failures = 0; state.error=null; state.lastSuccessAt=Date.now() }).catch(error => { state.failures++;state.error=safeError(error);if(name!=='Operations telemetry')captureWorkerFailure(name,error);console.error(`${name} failed:`, state.error) }).finally(() => { state.running = false; state.finishedAt = Date.now();state.runs++;current = undefined })
  }
  const timer = setInterval(tick, intervalMs)
  timer.unref()
  tick()
  return () => {
    stopped = true
    states.delete(state)
    clearInterval(timer)
    return current ?? Promise.resolve()
  }
}
