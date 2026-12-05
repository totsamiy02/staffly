import assert from 'node:assert/strict'
import { it, type TestContext } from 'node:test'
import { setImmediate as turn } from 'node:timers/promises'
import { startLiveStream } from '../../src/app/live-stream.ts'

function browserLifecycle(t: TestContext) {
  const page = new EventTarget()
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  const navigator = { onLine: true }
  for (const [name, value] of Object.entries({ window: page, document, navigator })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { value, configurable: true })
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous)
      else Reflect.deleteProperty(globalThis, name)
    })
  }
  return { page, document, navigator }
}

function readyStream(onCancel = () => {}) {
  return new Response(new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode('event: ready\ndata: {}\n\n')) },
    cancel: onCancel,
  }), { headers: { 'Content-Type': 'text/event-stream' } })
}

it('waits while offline and rebuilds exactly one stream when the network returns', async t => {
  const { page, navigator } = browserLifecycle(t)
  navigator.onLine = false
  const attempts: AbortSignal[] = []
  let ready = 0, closed = 0
  const stop = startLiveStream({
    open: async signal => { attempts.push(signal); return readyStream(() => { closed++ }) },
    onReady: () => { ready++ },
    onChange: () => {},
    onOffline: () => {},
  })
  try {
    assert.equal(attempts.length, 0)
    navigator.onLine = true
    page.dispatchEvent(new Event('online'))
    page.dispatchEvent(new Event('online'))
    await turn()
    assert.equal(attempts.length, 1)
    assert.equal(ready, 1)

    navigator.onLine = false
    page.dispatchEvent(new Event('offline'))
    await turn()
    assert.equal(attempts[0].aborted, true)
    assert.equal(closed, 1)
    navigator.onLine = true
    page.dispatchEvent(new Event('online'))
    await turn()
    assert.equal(attempts.length, 2)
    assert.equal(ready, 2)
  } finally { stop() }
  assert.equal(attempts[1].aborted, true)
})

it('discards the stale connection after a month without heartbeats and ignores its late response', async t => {
  const { page, document } = browserLifecycle(t)
  const originalNow = Date.now()
  let now = originalNow
  t.mock.method(Date, 'now', () => now)
  let completeFirst!: (response: Response) => void
  const first = new Promise<Response>(resolve => { completeFirst = resolve })
  const attempts: AbortSignal[] = []
  let ready = 0, staleClosed = false
  const stop = startLiveStream({
    open: signal => { attempts.push(signal); return attempts.length === 1 ? first : Promise.resolve(readyStream()) },
    onReady: () => { ready++ },
    onChange: () => {},
    onOffline: () => {},
  })
  try {
    now += 31 * 86400_000
    page.dispatchEvent(new Event('pageshow'))
    document.dispatchEvent(new Event('visibilitychange'))
    await turn()
    assert.equal(attempts.length, 2)
    assert.equal(attempts[0].aborted, true)
    assert.equal(ready, 1)
    completeFirst(readyStream(() => { staleClosed = true }))
    await turn()
    assert.equal(ready, 1)
    assert.equal(staleClosed, true)

    page.dispatchEvent(new Event('pagehide'))
    assert.equal(attempts[1].aborted, true)
    document.dispatchEvent(new Event('visibilitychange'))
    assert.equal(attempts.length, 2)
    page.dispatchEvent(new Event('pageshow'))
    await turn()
    assert.equal(attempts.length, 3)
    assert.equal(ready, 2)
  } finally { stop() }
})
