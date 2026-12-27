import { isTransactionConflict, ApiError } from '../api-error.ts'

// Retry only an entire, rolled-back, database-only session transaction. Cookies
// and JWTs are issued by the caller after the successful commit.
export async function sessionTransaction<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await work() }
    catch (error) {
      if (!isTransactionConflict(error)) throw error
      if (attempt >= 6) throw new ApiError(503, 'AUTH_BUSY', 'Сервис входа занят. Повторите попытку немного позже.')
      await new Promise(resolve => setTimeout(resolve, Math.min(200, 10 * 2 ** attempt) + Math.random() * 30))
    }
  }
}

// Wait for earlier logins from this browser before occupying a pool slot.
// PostgreSQL's advisory lock remains authoritative across API processes.
const browserLogins = new Map<string, Promise<void>>()
export async function serializeBrowserLogin<T>(key: string, work: () => Promise<T>): Promise<T> {
  const previous = browserLogins.get(key)
  let release!: () => void
  const promise = new Promise<void>(resolve => { release = resolve })
  browserLogins.set(key, promise)
  try {
    await previous
    return await work()
  } finally {
    if (browserLogins.get(key) === promise) browserLogins.delete(key)
    release()
  }
}
