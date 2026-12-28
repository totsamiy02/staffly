import { useEffect, useId, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import Skeleton from '../../../component/ui/skeleton.tsx'
import DocumentDialog from '../../../component/ui/modal/document-dialog.tsx'
import AnimatedOverlay from '../../../component/ui/modal/animated-overlay.tsx'
import { useToastFeedback } from '../../../component/ui/toast/toast-context.ts'
import { useAuth } from '../../../app/auth/auth-context.tsx'
import { locationAccent } from '../../../app/organizations/format.ts'
import { useInvitationClock } from '../../../app/organizations/invitation-time.ts'
import {useFormSafety} from '../../../app/forms/use-form-safety.ts'
import { withLocationScope } from '../../../app/organizations/location-scope.ts'
import { activeOrganizationInvitationsKey, useActiveOrganizationInvitations, useLocations } from '../../../app/organizations/queries.ts'
import type { ActiveOrganizationInvitation, OrganizationSummary } from '../../../app/organizations/types.ts'
import './member-invitations.scss'

const methods = ['email', 'code'] as const
type InviteMethod = typeof methods[number]

export default function MemberInvitations({ organization, onClose }: { organization: OrganizationSummary; onClose: () => void }) {
  const { apiRequest } = useAuth()
  const queryClient = useQueryClient()
  const id = useId()
  const locations = useLocations(organization.id)
  const owner = (organization.organizationRole ?? organization.role) === 'OWNER'
  const manageable = locations.data?.locations.filter(point => !point.archivedAt && (owner || point.permissions?.includes('members.invite'))) ?? []
  const [chosenPointId, setChosenPointId] = useState(organization.locationId)
  const selectedPoint = manageable.find(point => point.id === chosenPointId) ?? manageable[0]
  const pointId = selectedPoint?.id
  const canInvite = Boolean(pointId)
  const canRevoke = owner || Boolean(selectedPoint?.permissions?.includes('members.invites.revoke'))
  const timezone = selectedPoint?.timezone ?? organization.timezone
  const activeInvitations = useActiveOrganizationInvitations(organization.id, canInvite, pointId)
  const invitationsKey = activeOrganizationInvitationsKey(organization.id, pointId)
  const invitationPath = (suffix: string) => withLocationScope(`/organizations/${organization.id}/invitations${suffix}`, pointId)
  const now = useInvitationClock()
  const [method, setMethod] = useState<InviteMethod>('email')
  const [email, setEmail] = useState('')
  const [inviteMessage, setInviteMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const invitations = canInvite ? (activeInvitations.data?.invitations ?? []).filter(item => Date.parse(item.expiresAt) > now) : []
  const currentCode = invitations.find(item => item.type === 'CODE' && item.code)
  const code = currentCode?.code
  const listedInvitations = method === 'code' ? invitations.filter(item => item.id !== currentCode?.id) : invitations

  useToastFeedback(inviteMessage, error)
  useEffect(() => {
    if (!inviteMessage) return
    const timer = window.setTimeout(() => setInviteMessage(''), 4_000)
    return () => window.clearTimeout(timer)
  }, [inviteMessage])

  function expiresAtLabel(value: string) {
    return new Date(value).toLocaleString('ru-RU', { timeZone: timezone, day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
  }

  function changeMethod(event: KeyboardEvent<HTMLButtonElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = event.key === 'Home' ? 'email' : event.key === 'End' ? 'code' : method === 'email' ? 'code' : 'email'
    setMethod(next)
    document.getElementById(`${id}-${next}-tab`)?.focus()
  }

  async function invite(event: FormEvent) {
    event.preventDefault()
    if (!canInvite || busy) return
    setBusy(true); setError(''); setInviteMessage('')
    try {
      const result = await apiRequest<{ emailDelivered: boolean }>(invitationPath('/email'), { method: 'POST', body: { email } })
      setInviteMessage(result.emailDelivered ? 'Приглашение отправлено.' : 'Приглашение создано, но письмо отправить не удалось.')
      setEmail('')
      await activeInvitations.refetch()
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Не удалось отправить приглашение.') }
    finally { setBusy(false) }
  }

  async function createCode() {
    if (!canInvite || busy) return
    setBusy(true); setError('')
    try {
      const result = await apiRequest<{ invitationId: string; code: string; expiresAt: string }>(invitationPath('/code'), { method: 'POST', body: {} })
      await queryClient.cancelQueries({ queryKey: invitationsKey, exact: true })
      const invitation: ActiveOrganizationInvitation = {
        id: result.invitationId,
        code: result.code,
        expiresAt: result.expiresAt,
        createdAt: new Date().toISOString(),
        type: 'CODE',
        invitedEmail: null,
      }
      queryClient.setQueryData<{ invitations: ActiveOrganizationInvitation[] }>(invitationsKey, current => ({
        invitations: [invitation, ...(current?.invitations ?? []).filter(item => item.id !== invitation.id)],
      }))
      await activeInvitations.refetch()
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Не удалось создать код.') }
    finally { setBusy(false) }
  }

  async function resendInvitation(invitationId: string) {
    if (!canInvite || busy) return
    setBusy(true); setError(''); setInviteMessage('')
    try {
      const result = await apiRequest<{ emailDelivered: boolean }>(invitationPath(`/${invitationId}/resend`), { method: 'POST', body: {} })
      setInviteMessage(result.emailDelivered ? 'Приглашение отправлено повторно. Действует ссылка из последнего письма.' : 'Письмо отправить не удалось. Повторите попытку позже.')
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Не удалось отправить приглашение.') }
    finally { setBusy(false) }
  }

  async function revokeInvitation(invitationId: string) {
    if (!canInvite || !canRevoke || busy) return
    setBusy(true); setError(''); setInviteMessage('')
    try {
      await apiRequest(invitationPath(`/${invitationId}`), { method: 'DELETE' })
      await queryClient.cancelQueries({ queryKey: invitationsKey, exact: true })
      queryClient.setQueryData<{ invitations: ActiveOrganizationInvitation[] }>(invitationsKey, current => current && ({
        invitations: current.invitations.filter(item => item.id !== invitationId),
      }))
      setInviteMessage('Приглашение отозвано.')
      await activeInvitations.refetch()
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Не удалось отозвать приглашение.') }
    finally { setBusy(false) }
  }

  async function copyCode(code: string) {
    setError(''); setInviteMessage('')
    try {
      await navigator.clipboard.writeText(code)
      setInviteMessage('Код скопирован.')
    } catch { setError('Не удалось скопировать код. Выделите и скопируйте его вручную.') }
  }

  const safety=useFormSafety({scope:'invite:'+organization.id,value:email,dirty:!!email.trim(),busy})
  return <AnimatedOverlay variant="modal" beforeClose={safety.confirmClose} dismissible={!busy} onClose={onClose}>{close => <DocumentDialog
    className="members-dialog members-invite-dialog"
    title="Пригласить сотрудника"
    eyebrow="Сотрудники"
    busy={busy}
    onClose={close}
    scrollBody
  >
    <div className="member-invitations-content">
      <div className="invite-methods" role="tablist" aria-label="Способ приглашения">
        {methods.map(value => <button
          key={value}
          id={`${id}-${value}-tab`}
          type="button"
          role="tab"
          aria-selected={method === value}
          aria-controls={`${id}-${value}-panel`}
          tabIndex={method === value ? 0 : -1}
          onClick={() => setMethod(value)}
          onKeyDown={changeMethod}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            {value === 'email' ? <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m3 7 9 6 9-6" /></> : <path d="m8 7-5 5 5 5m8-10 5 5-5 5m-3-14-2 18" />}
          </svg>
          {value === 'email' ? 'По почте' : 'По коду'}
        </button>)}
      </div>
      <fieldset className="invite-points" disabled={busy}>
        <legend>Точка приглашения</legend>
        {locations.isLoading ? <Skeleton label="Загружаем точки…" /> : locations.isError && !locations.data
          ? <p role="alert">Не удалось загрузить точки. <button className="app-secondary" onClick={() => void locations.refetch()}>Повторить</button></p>
          : !manageable.length ? <p className="invite-meta">Нет точек, доступных для приглашения.</p>
            : <div className="invite-point-list">
              {manageable.map(point => <label className="invite-point" key={point.id} {...locationAccent(point.id, point.color)}>
                <input type="radio" name={`${id}-point`} value={point.id} checked={pointId === point.id} onChange={() => {
                  setChosenPointId(point.id)
                  setError('')
                  setInviteMessage('')
                }} />
                <span className="invite-point__row">
                  <i aria-hidden="true" />
                  <span>{point.name}</span>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg>
                </span>
              </label>)}
            </div>}
      </fieldset>
      <div className="invite-panel" id={`${id}-email-panel`} role="tabpanel" aria-labelledby={`${id}-email-tab`} hidden={method !== 'email'}>
        <form onSubmit={invite}>
          <label>
            <span>Электронная почта</span>
            <input type="email" name="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="name@example.com" maxLength={254} disabled={busy || !canInvite} required />
          </label>
          <button type="submit" className="app-primary" disabled={busy || !canInvite}>Отправить приглашение</button>
        </form>
      </div>
      <div className="invite-panel" id={`${id}-code-panel`} role="tabpanel" aria-labelledby={`${id}-code-tab`} hidden={method !== 'code'}>
        {method === 'code' && (activeInvitations.isLoading ? <Skeleton label="Загружаем приглашения…" /> : currentCode && code ? <>
          <div className="invite-code-card">
            <code className="generated-code">{code}</code>
            <small className="invite-meta">До {expiresAtLabel(currentCode.expiresAt)} · одноразовый</small>
          </div>
          <div className="invite-code-actions">
            <button type="button" className="app-primary" disabled={busy} onClick={() => void copyCode(code)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></svg>
              Скопировать код
            </button>
            {canRevoke && <button type="button" className="app-secondary invite-revoke" aria-label="Отозвать код" disabled={busy} onClick={() => void revokeInvitation(currentCode.id)}>Отозвать</button>}
          </div>
        </> : <button type="button" className="app-primary" disabled={busy || !canInvite} onClick={() => void createCode()}>Создать код</button>)}
      </div>
      {error && <p className="app-alert app-alert--error" role="alert">{error}</p>}
      {activeInvitations.isError && <p className="invite-meta" role="alert">Не удалось загрузить приглашения. <button className="app-secondary" onClick={() => void activeInvitations.refetch()}>Повторить</button></p>}
      {!!listedInvitations.length && <details className="active-invitations" key={`${pointId}-${method}`}>
        <summary>{method === 'code' && currentCode ? 'Другие приглашения' : 'Активные приглашения'} <span>{listedInvitations.length}</span></summary>
        <div className="active-invitations__list">
          {listedInvitations.map(invitation => <div className="active-invitation" key={invitation.id}>
            <div>
              <strong>{invitation.type === 'EMAIL' ? invitation.invitedEmail : invitation.code ?? 'Одноразовый код'}</strong>
              <small className="invite-meta">До {expiresAtLabel(invitation.expiresAt)}</small>
            </div>
            <div className="active-invitation__actions">
              {invitation.type === 'EMAIL' && <button type="button" disabled={busy} onClick={() => void resendInvitation(invitation.id)}>Отправить снова</button>}
              {canRevoke && <button type="button" className="invite-revoke" disabled={busy} onClick={() => void revokeInvitation(invitation.id)}>Отозвать</button>}
            </div>
          </div>)}
        </div>
      </details>}
      <a className="invite-privacy-link" href="/privacy-policy#employees" target="_blank" rel="noopener">Обработка данных сотрудников</a>
    </div>
  </DocumentDialog>}</AnimatedOverlay>
}
