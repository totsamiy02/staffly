import { createContext, useContext, useRef, useState } from 'react'
import { messageOf, codeOf } from '../../platform/android'

export const Exit = createContext<(notice: string) => void>(() => {})
export function useAction() {
  const exit = useContext(Exit),
    lock = useRef(false)
  const [busy, setBusy] = useState(false),
    [error, set] = useState('')
  async function run(fn: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    set('')
    try {
      await fn()
    } catch (e) {
      if (codeOf(e) === '401') exit('Сессия завершена. Войдите снова.')
      else set(messageOf(e))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return { busy, run, error: error && <p role="alert">{error}</p> }
}
