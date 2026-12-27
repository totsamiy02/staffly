import { useState } from 'react'
import { Link } from 'react-router-dom'
import './components/legal-document.scss'

export default function EmailUnsubscribePage() {
  const token = window.location.hash.slice(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  async function unsubscribe() {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/public/email/unsubscribe', {
        method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, confirm: true }),
      })
      if (!response.ok) {
        const result = await response.json().catch(() => null)
        throw new Error(result?.message ?? 'Не удалось отключить письма.')
      }
      window.history.replaceState(window.history.state, '', window.location.pathname)
      setDone(true)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Не удалось отключить письма.')
    } finally { setBusy(false) }
  }
  return <main className="legal-document">
    <div className="container legal-document__container">
      <header className="legal-document__header"><h1>{done ? 'Рабочие письма отключены' : 'Отключить рабочие письма?'}</h1></header>
      <div className="legal-card account-data-lifecycle">
        <p role={done ? 'status' : undefined}>Уведомления останутся в Staffly. Коды подтверждения и сообщения о безопасности продолжат приходить.</p>
        {!done && (token ? <p><button className="app-primary" type="button" disabled={busy} onClick={() => void unsubscribe()}>{busy ? 'Отключаем…' : 'Отключить рабочие письма'}</button></p> : <p role="alert">Откройте ссылку из рабочего письма или войдите в настройки.</p>)}
        {error && <p className="form-inline-error" role="alert">{error}</p>}
        <p><Link to="/app/settings?section=notifications">Настройки уведомлений</Link></p>
      </div>
    </div>
  </main>
}
