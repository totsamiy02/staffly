import Skeleton from '../../../../component/ui/skeleton.tsx'
import { useId, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../../app/auth/auth-context.tsx'
import AnimatedOverlay from '../../../../component/ui/modal/animated-overlay.tsx'
import DocumentDialog from '../../../../component/ui/modal/document-dialog.tsx'
import Select from '../../../../component/ui/select/select.tsx'
import SensitiveCodeInput from '../../../../component/ui/sensitive-code-input.tsx'
import { privacyRequestKinds, privacyRequestLabels, privacyStatusLabels, type PrivacyRequestItem, type PrivacyRequestKind } from '../../../../shared/privacy-requests.ts'
import './data-lifecycle-settings.scss'

type Lifecycle = { cleanupEnabled: boolean; ownedOrganizations: number; policy: { departure: string; account: string; archives: string } }
type RequestList = { requests: PrivacyRequestItem[]; hasMore: boolean }
type Challenge = { challengeId: string; expiresAt: string }
const date = (value: string) => new Date(value).toLocaleDateString('ru-RU')

export default function DataLifecycleSettings() {
  const { apiRequest, logout, user } = useAuth()
  const commentId = useId()
  const commentHelpId = useId()
  const [page, setPage] = useState(1)
  const status = useQuery({ queryKey: ['data-lifecycle', user?.id], queryFn: () => apiRequest<Lifecycle>('/profile/data-lifecycle') })
  const requests = useQuery({ queryKey: ['privacy-requests', user?.id, page], queryFn: () => apiRequest<RequestList>(`/profile/privacy-requests?page=${page}`) })
  const [kind, setKind] = useState<PrivacyRequestKind>('ACCESS')
  const [comment, setComment] = useState('')
  const [submissionKey, setSubmissionKey] = useState(() => crypto.randomUUID())
  const [sending, setSending] = useState(false)
  const [requestError, setRequestError] = useState('')
  const [notice, setNotice] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [challenge, setChallenge] = useState<Challenge | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSending(true)
    setRequestError('')
    setNotice('')
    try {
      await apiRequest('/profile/privacy-requests', { method: 'POST', body: { kind, comment, submissionKey } })
      setComment('')
      setSubmissionKey(crypto.randomUUID())
      setNotice('Обращение принято. Статус появится в списке ниже.')
      if (page === 1) await requests.refetch()
      else setPage(1)
    } catch (failure) { setRequestError(failure instanceof Error ? failure.message : 'Не удалось отправить обращение.') }
    finally { setSending(false) }
  }

  function closeDeletion() {
    setDeleting(false)
    setError('')
    setChallenge(null)
    setCode('')
  }

  async function requestCode() {
    setBusy(true)
    setError('')
    try {
      setChallenge(await apiRequest('/profile/delete/request', { method: 'POST', body: { confirm: true } }))
      setCode('')
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Не удалось запросить код.') }
    finally { setBusy(false) }
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!challenge || code.length !== 6) return
    setBusy(true)
    setError('')
    try {
      await apiRequest('/profile/delete/confirm', { method: 'POST', body: { challengeId: challenge.challengeId, code, confirm: true } })
      await logout({ sessionRevoked: true })
      window.location.replace('/contacts#account-closed')
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Не удалось закрыть аккаунт.') }
    finally { setBusy(false) }
  }

  return <section className="account-data-lifecycle" aria-label="Мои данные">
    <div className="account-data-lifecycle__grid">
      <div>
        <section className="settings-card account-data-lifecycle__card">
          <h3>Обращение по данным</h3>
          <form className="organization-profile-fields account-data-lifecycle__form" onSubmit={submit}>
            <label><span>Что нужно сделать</span>
              <Select value={kind} disabled={sending} onChange={event => { setKind(event.target.value as PrivacyRequestKind); setSubmissionKey(crypto.randomUUID()) }}>
                {privacyRequestKinds.map(value => <option key={value} value={value}>{privacyRequestLabels[value]}</option>)}
              </Select>
            </label>
            <div className="account-data-lifecycle__comment">
              <div className="account-data-lifecycle__field-heading">
                <label htmlFor={commentId}><span>Комментарий</span></label>
                <small>Необязательно</small>
              </div>
              <textarea id={commentId} aria-describedby={commentHelpId} value={comment} disabled={sending} maxLength={1000} rows={3}
                placeholder="Кратко опишите, какие сведения нужно проверить"
                onChange={event => { setComment(event.target.value); setSubmissionKey(crypto.randomUUID()) }} />
              <small id={commentHelpId} className="account-data-lifecycle__field-help">Паспортные и медицинские данные указывать не нужно.</small>
            </div>
            <div className="account-data-lifecycle__actions">
              <button type="submit" className="app-primary" disabled={sending}>{sending ? 'Отправляем…' : 'Отправить обращение'}</button>
            </div>
          </form>
          {requestError && <p className="form-inline-error" role="alert">{requestError}</p>}
          {notice && <p role="status">{notice}</p>}
        </section>
        <section className="settings-card account-data-lifecycle__card">
          <h3>Мои обращения</h3>
          {requests.isPending ? <Skeleton label="Загрузка…" variant="text" /> : requests.isError ? <p role="alert">Не удалось загрузить обращения. <button className="app-secondary" onClick={() => void requests.refetch()}>Повторить</button></p> : <>
            {requests.data.requests.length === 0 && <p>У вас пока нет обращений. После отправки здесь появится статус.</p>}
            {requests.data.requests.map(item => <article className="account-data-lifecycle__request" key={item.id}>
              <strong>{privacyRequestLabels[item.kind]}</strong>
              <small>{date(item.createdAt)} · {privacyStatusLabels[item.status]}</small>
              {item.result && <p>{item.result}</p>}
            </article>)}
            {(page > 1 || requests.data.hasMore) && <div className="account-data-lifecycle__actions">
              <button type="button" className="app-secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Назад</button>
              <button type="button" className="app-secondary" disabled={!requests.data.hasMore} onClick={() => setPage(page + 1)}>Далее</button>
            </div>}
          </>}
        </section>
      </div>
      <div>
        <section className="settings-card account-data-lifecycle__card">
          <h3>Как хранятся данные</h3>
          <p>Личный профиль и кадровые записи организации обрабатываются отдельно.</p>
          <p><Link to="/privacy-policy">Политика обработки данных</Link></p>
        </section>
        <section className="settings-card settings-card--danger account-data-lifecycle__card">
          <h3>Удаление аккаунта</h3>
          <p>После подтверждения доступ закрывается, а все сеансы завершаются.</p>
          {status.data && !status.data.cleanupEnabled && <p className="profile-settings-note">Окончательная очистка пока выключена.</p>}
          {status.isPending ? <Skeleton label="Проверяем условия…" variant="text" /> : status.isError ? <p role="alert">Не удалось проверить условия. <button className="app-secondary" onClick={() => void status.refetch()}>Повторить</button></p> : status.data.ownedOrganizations > 0 ? <p>Перед удалением передайте владение действующими организациями или закройте их.</p> : <button className="app-secondary" onClick={() => setDeleting(true)}>Начать удаление</button>}
        </section>
      </div>
    </div>
    {deleting && <AnimatedOverlay variant="modal" dismissible={!busy} onClose={closeDeletion}>{close => <DocumentDialog title="Удалить аккаунт?" eyebrow="Мои данные" busy={busy} onClose={close} className="account-deletion-dialog" scrollBody>
      <form className="account-deletion-dialog__form" onSubmit={confirm}>
        <p><strong>Закрытие доступа.</strong> Staffly завершит все сеансы и отключит доступ к организациям.</p>
        <p><strong>Рабочие записи.</strong> Смены, документы и другие сведения могут храниться по обязанностям вашей организации.</p>
        <p><strong>Окончательная очистка.</strong> {status.data?.cleanupEnabled ? 'Учётная запись будет поставлена в очередь обработки. Итог зависит от оснований и сроков хранения.' : 'Автоматическая очистка сейчас выключена. Обратитесь к оператору за сведениями о результате.'}</p>
        {challenge && <><p>Код отправлен на почту аккаунта и действует 10 минут.</p><SensitiveCodeInput value={code} onChange={setCode} label="Код удаления аккаунта" /></>}
        {error && <p className="form-inline-error" role="alert">{error}</p>}
        <div className="account-data-lifecycle__actions">
          <button type="button" className="app-secondary" disabled={busy} onClick={close}>Отмена</button>
          {challenge ? <button type="submit" className="app-danger" disabled={busy || code.length !== 6}>{busy ? 'Подтверждаем…' : 'Подтвердить удаление'}</button> : <button type="button" className="app-danger" disabled={busy} onClick={() => void requestCode()}>{busy ? 'Отправляем…' : 'Получить код удаления'}</button>}
        </div>
      </form>
    </DocumentDialog>}</AnimatedOverlay>}
  </section>
}
