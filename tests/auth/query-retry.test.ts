import assert from 'node:assert/strict'
import test from 'node:test'
import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { watchFailedReads } from '../../src/app/query-retry.ts'

const settle = () => new Promise<void>(resolve => setImmediate(resolve))

for (const status of [403, 500, 501, 503]) {
  test(`recovery of active reads after HTTP ${status}`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const client = new QueryClient()
    let available = status !== 500
    let calls = 0
    const stop = watchFailedReads(client, () => available)
    const observer = new QueryObserver(client, {
      queryKey: ['read'], retry: false, gcTime: Infinity,
      queryFn: async () => {
        if (++calls === 1) throw Object.assign(new Error(), { status, retryAfterMs: status === 503 ? 45000 : 0 })
        return 'ok'
      },
    })
    const unsubscribe = observer.subscribe(() => {})
    await settle()
    t.mock.timers.tick(29999)
    assert.equal(calls, 1)
    t.mock.timers.tick(1)
    if (!available || status === 503) {
      assert.equal(calls, 1)
      available = true
      t.mock.timers.tick(status === 503 ? 15000 : 30000)
    }
    await settle()
    t.mock.timers.tick(60000)
    assert.equal(calls, status === 403 ? 1 : 2)
    assert.equal(observer.getCurrentResult().status, status === 403 ? 'error' : 'success')
    unsubscribe()
    stop()
    client.clear()
  })
}

test('recovery skips mutations and reads after navigation', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const client = new QueryClient()
  const stop = watchFailedReads(client, () => true)
  let calls = 0
  const fail = async () => {
    calls++
    throw Object.assign(new Error(), { status: 500 })
  }
  const observer = new QueryObserver(client, { queryKey: ['read'], queryFn: fail, retry: false })
  const unsubscribe = observer.subscribe(() => {})
  await settle()
  unsubscribe()
  await assert.rejects(client.getMutationCache().build(client, { mutationFn: fail }).execute(undefined))
  t.mock.timers.tick(60000)
  await settle()
  assert.equal(calls, 2)
  stop()
  client.clear()
})
