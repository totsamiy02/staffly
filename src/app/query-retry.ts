import type { QueryClient } from '@tanstack/react-query'

type Failure = Error & { status?: number; retryAfterMs?: number }
export function retryQuery(count: number, error: Failure) {
  if (error.status && error.status >= 400 && error.status < 500 && error.status !== 429) return false
  return count < ([429, 503, 504].includes(error.status ?? 0) ? 3 : 1)
}
export function queryRetryDelay(attempt: number, error: Failure) {
  return Math.min(30000, Math.max(error.retryAfterMs ?? 0, 1000 * 2 ** attempt)) + Math.random() * 500
}

// Keep the error visible between attempts. Never replay mutations or reload forms.
export function watchFailedReads(client: QueryClient, available = () => !document.hidden && navigator.onLine) {
  const cache = client.getQueryCache()
  const pending = new Map<string, ReturnType<typeof setTimeout>>()
  const unsubscribe = cache.subscribe(({ type, query }) => {
    if (type !== 'updated' && type !== 'removed' && type !== 'observerRemoved' && type !== 'observerAdded') return
    const key = query.queryHash
    const { error, fetchStatus, status } = query.state
    const failure = error as Failure | null
    const code = failure?.status ?? 0
    if (type === 'removed' || !query.isActive() || status !== 'error' || fetchStatus !== 'idle' || code < 500 || code >= 600) {
      clearTimeout(pending.get(key))
      pending.delete(key)
      return
    }
    if (pending.has(key)) return
    function retry() {
      if (!available()) {
        pending.set(key, setTimeout(retry, 30_000))
        return
      }
      pending.delete(key)
      void client.refetchQueries({ type: 'active', predicate: candidate => candidate === query }, { cancelRefetch: false })
    }
    pending.set(key, setTimeout(retry, Math.max(30_000, failure?.retryAfterMs ?? 0)))
  })
  return () => {
    unsubscribe()
    pending.forEach(timer => clearTimeout(timer))
    pending.clear()
  }
}
