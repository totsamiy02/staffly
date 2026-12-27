import Skeleton from '../../component/ui/skeleton.tsx'
import { useState, type FormEvent } from 'react'
import { useAdmin, useAdminData } from './admin-data.tsx'
import Select from '../../component/ui/select/select.tsx'
import { privacyServices, type LegalOperator } from '../../shared/legal.ts'
import { privacyRequestLabels, privacyStatusLabels, type PrivacyRequestItem } from '../../shared/privacy-requests.ts'
import './privacy-page.scss'

type AdminItem = PrivacyRequestItem & { userId: string }
type Queue = { requests: AdminItem[]; hasMore: boolean; operator: LegalOperator; cleanupEnabled: boolean }
type Decision = 'IN_REVIEW' | 'RESOLVED' | 'DECLINED'

export default function PrivacyPage() {
  const { request } = useAdmin()
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<AdminItem | null>(null)
  const [status, setStatus] = useState<Decision>('IN_REVIEW')
  const [result, setResult] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const queue = useAdminData<Queue>(`/privacy?page=${page}`)

  function select(item: AdminItem) {
    setSelected(item)
    setResult(item.result ?? '')
    setStatus(item.status === 'RECEIVED' ? 'IN_REVIEW' : 'RESOLVED')
    setError('')
    setNotice('')
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await request(`/privacy/${selected.id}`, { method: 'PATCH', body: { status, result, expectedUpdatedAt: selected.updatedAt } })
      setSelected(null)
      setNotice('Статус обращения сохранён.')
      queue.refresh()
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Не удалось сохранить статус.') }
    finally { setBusy(false) }
  }

  return <section className="admin-privacy">
    <header><h1>Персональные данные</h1><p>Сведения об операторе, сервисах и обращениях пользователей.</p></header>
    {!queue.data && !queue.error ? <Skeleton label="Загрузка…" variant="text" /> : queue.error ? <p role="alert">{queue.error.message} <button type="button" className="admin-btn" onClick={queue.refresh}>Повторить</button></p> : queue.data && <>
      <div className="admin-privacy__summary">
        <section><h2>Документы</h2><p>{queue.data.operator.name ?? 'Реквизиты требуют подтверждения'}</p><a href="/contacts" target="_blank" rel="noopener">Контакты и реквизиты</a></section>
        <section><h2>Размещение данных</h2><p>Договоры, регионы и схема передачи требуют подтверждения оператора.</p></section>
        <section><h2>Уведомление в РКН</h2><p>Статус требует подтверждения оператора.</p></section>
      </div>
      <section><h2>Сервисы и данные</h2>
        <div className="admin-privacy__services">{privacyServices.map(service => <article key={service.name}>
          <h3>{service.name}</h3><p>{service.purpose}</p><p>{service.data}</p><small>{service.verification}</small>
        </article>)}</div>
      </section>
      <section><h2>Обращения</h2>
        <p>Пользователь видит ответ в «Моих данных». Укажите результат обработки и основание сохранения сведений, когда оно применимо.</p>
        {queue.data.requests.length === 0 && <p>Обращений пока нет.</p>}
        <ul className="admin-privacy__requests">{queue.data.requests.map(item => <li key={item.id}>
          <div><h3>{privacyRequestLabels[item.kind]}</h3><small>{new Date(item.createdAt).toLocaleDateString('ru-RU')} · {privacyStatusLabels[item.status]}</small></div>
          <div><p>ID аккаунта {item.userId}</p>{item.comment && <p>{item.comment}</p>}{item.result && <p>Ответ: {item.result}</p>}</div>
          {['RECEIVED', 'IN_REVIEW'].includes(item.status) && <button className="admin-btn" type="button" disabled={busy} onClick={() => select(item)}>Рассмотреть</button>}
          {selected?.id === item.id && <form onSubmit={save}>
            <label htmlFor="privacy-decision-status">Статус</label>
            <Select id="privacy-decision-status" aria-label="Статус" value={status} onChange={event => setStatus(event.target.value as Decision)}>
              <option value="IN_REVIEW">На проверке</option><option value="RESOLVED">Рассмотрено</option><option value="DECLINED">Отказано</option>
            </Select>
            <label>Ответ пользователю<textarea rows={3} maxLength={1000} value={result} onChange={event => setResult(event.target.value)} required={status !== 'IN_REVIEW'} /></label>
            <div className="account-data-lifecycle__actions"><button className="admin-btn" type="button" disabled={busy} onClick={() => setSelected(null)}>Отмена</button><button className="admin-btn admin-btn--primary" disabled={busy}>Сохранить</button></div>
            {error && <p role="alert">{error}</p>}
          </form>}
        </li>)}</ul>
        {notice && <p role="status">{notice}</p>}
        {(page > 1 || queue.data.hasMore) && <div className="account-data-lifecycle__actions">
          <button type="button" className="admin-btn" disabled={page === 1 || busy} onClick={() => { setSelected(null); setPage(page - 1) }}>Назад</button>
          <button type="button" className="admin-btn" disabled={!queue.data.hasMore || busy} onClick={() => { setSelected(null); setPage(page + 1) }}>Далее</button>
        </div>}
      </section>
      <section><h2>Окончательная очистка</h2><p>{queue.data.cleanupEnabled ? 'Фоновая очистка включена.' : 'Фоновая очистка выключена.'} Закрытие доступа и обработка запроса учитываются отдельно.</p></section>
    </>}
  </section>
}
