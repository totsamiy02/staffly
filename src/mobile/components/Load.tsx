import { Exit } from '../hooks/useAction'
import { useContext, useState, useEffect, type ReactNode } from 'react'
import { messageOf, codeOf } from '../../platform/android'

export function Skeleton() {
  return (
    <div className="shimmer" role="status" aria-label="Загрузка">
      <i />
      <i />
      <i />
    </div>
  )
}
export function Load<T>({ get, children }: { get: () => Promise<T>; children: (data: T) => ReactNode }) {
  const [fetch] = useState(() => get),
    [result, set] = useState<T>(),
    [attempt, retry] = useState(0),
    [error, fail] = useState('')
  const exit = useContext(Exit)
  useEffect(() => {
    let alive = true
    fetch().then(
      (data) => {
        if (alive) set(data)
      },
      (e) => {
        if (!alive) return
        if (codeOf(e) === '401') exit('Сессия завершена. Войдите снова.')
        else fail(messageOf(e))
      },
    )
    return () => {
      alive = false
    }
  }, [fetch, attempt, exit])
  if (error)
    return (
      <div role="alert">
        {error}
        <button
          className="option"
          onClick={() => {
            fail('')
            retry(attempt + 1)
          }}
        >
          Повторить
        </button>
      </div>
    )
  return result === undefined ? <Skeleton /> : children(result)
}
