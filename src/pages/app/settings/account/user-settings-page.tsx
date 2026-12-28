import Skeleton from '../../../../component/ui/skeleton.tsx'
import { AccessIcon } from '../access/access-elements.tsx'
import CopyReference from '../../../../component/ui/copy-reference.tsx'
import SecurityHistory from '../shared/security-history.tsx'
import { useFormSafety } from '../../../../app/forms/use-form-safety.ts'
import DataLifecycleSettings from './data-lifecycle-settings.tsx'
import PasswordField from './password-field.tsx'
import EmailNotificationSettings from './email-notification-settings.tsx'
import LoginMethodsSettings from './login-methods-settings.tsx'
import type { LoginMethods } from '../../../../app/auth/yandex.ts'
import SegmentedNav from '../../../../component/ui/segmented-nav/segmented-nav.tsx'
import PageHeading from '../../../../component/ui/page-heading/page-heading.tsx'
import { useToastFeedback } from '../../../../component/ui/toast/toast-context.ts'
import { liveQueryOptions } from '../../../../app/live-query.ts'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth, type AuthUser } from '../../../../app/auth/auth-context.tsx'
import { passwordRequirements, passwordValidationError } from '../../../../app/auth/password-policy.ts'
import { formatRussianPhone, isCompleteRussianPhone } from '../../../../app/profile/phone.ts'
import AppTopbar from '../../topbar/app-topbar.tsx'
import ImageUpload from '../../../../component/ui/image-upload/image-upload.tsx'
import { useImageDraft } from '../../../../component/ui/image-upload/use-image-draft.ts'
import { ProfileDetails, ProfileEditActions } from '../shared/profile-settings.tsx'
import '../../app.scss'

type ActiveSession = { id: string; device: string; browser: string; kind: 'mobile' | 'desktop'; ipAddress: string | null; createdAt: string; lastUsedAt: string; current: boolean }

const namePattern = /^[\p{L}][\p{L}\p{M}' -]*$/u
const sections = {
  profile: { title: 'Профиль', description: 'Данные, которые видят коллеги в Staffly.' },
  security: { title: 'Безопасность', description: 'Способы входа, устройства и история действий.' },
  notifications: { title: 'Уведомления', description: 'Выберите, какие рабочие уведомления получать на почту.' },
  data: { title: 'Мои данные', description: 'Обращения к оператору и управление доступом к аккаунту.' },
} as const
type Section = keyof typeof sections

function nameError(value: string, label: string) {
  if (!value) return ''
  if (value.length > 80) return `${label}: максимум 80 символов.`
  if (!namePattern.test(value)) return `${label}: используйте буквы, пробел, дефис или апостроф.`
  return ''
}

export default function UserSettingsPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user, apiRequest, updateUser, logout } = useAuth()
  const avatarDraft = useImageDraft('/profile/avatar', user?.avatarUrl ?? null)
  const resetAvatar = avatarDraft.reset
  const [firstName, setFirstName] = useState(user?.firstName ?? '')
  const [lastName, setLastName] = useState(user?.lastName ?? '')
  const [middleName, setMiddleName] = useState(user?.middleName ?? '')
  const [phone, setPhone] = useState(formatRussianPhone(user?.phone ?? ''))
  const [bio, setBio] = useState(user?.bio ?? '')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [expectedProfile, setExpectedProfile] = useState<Partial<AuthUser>>()
  const [profileBusy, setProfileBusy] = useState(false)
  const [profileEditing, setProfileEditing] = useState(false)
  const [focusField, setFocusField] = useState<'phone' | 'bio'>()
  const [imageBusy, setImageBusy] = useState(false)
  const [passwordBusy, setPasswordBusy] = useState(false)
  const [profileError, setProfileError] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [message, setMessage] = useState('')
  const profileSafety = useFormSafety({ scope: 'account-profile', value: { firstName, lastName, middleName, phone, bio }, active: profileEditing, busy: profileBusy || imageBusy, extraDirty: avatarDraft.dirty })
  const passwordSafety = useFormSafety({ scope: 'account-password', value: {}, dirty: !!(currentPassword || newPassword || confirmPassword), busy: passwordBusy, onDiscard: () => { setCurrentPassword(''); setNewPassword(''); setConfirmPassword('') } })
  const requestedSection = new URLSearchParams(location.search).get('section')
  const selectedSection: Section = requestedSection === 'security' || requestedSection === 'notifications' || requestedSection === 'data' ? requestedSection : 'profile'
  const [section, setSection] = useState<Section>(selectedSection)
  useEffect(() => { setSection(selectedSection) }, [selectedSection])
  useEffect(() => { setProfileEditing(false); setProfileError(''); resetAvatar() }, [selectedSection, resetAvatar, user?.id])
  useEffect(() => { setCurrentPassword(''); setNewPassword(''); setConfirmPassword('') }, [user?.id])
  function selectSection(value: Section) { const params = new URLSearchParams(location.search); params.set('section', value); navigate({ pathname: location.pathname, search: params.toString() }, { replace: true, state: location.state }) }
  const loginMethods = useQuery({ queryKey: ['auth-login-methods', user?.id], queryFn: () => apiRequest<LoginMethods>('/auth/yandex/methods'), enabled: section === 'security', staleTime: 30_000 })
  const sessions = useQuery({ ...liveQueryOptions, queryKey: ['auth-sessions'], queryFn: () => apiRequest<{ sessions: ActiveSession[] }>('/auth/sessions'), enabled: section === 'security' })
  const revokeSession = useMutation({ mutationFn: (session: ActiveSession) => apiRequest(`/auth/sessions/${session.id}`, { method: 'DELETE' }), onSuccess: async (_, session) => { if (session.current) { await logout({ sessionRevoked: true }); navigate('/', { replace: true }) } else await queryClient.invalidateQueries({ queryKey: ['auth-sessions'] }) } })
  const revokeOthers = useMutation({ mutationFn: () => apiRequest('/auth/sessions/revoke-others', { method: 'POST', body: {} }), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['auth-sessions'] }) })
  const revokeAll = useMutation({ mutationFn: () => apiRequest('/auth/logout-all', { method: 'POST', body: {} }), onSuccess: async () => { await logout({ sessionRevoked: true }); navigate('/', { replace: true }) } })

  useToastFeedback(message, profileError || passwordError)
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => setMessage(''), 5_000)
    return () => window.clearTimeout(timer)
  }, [message])

  async function saveProfile(event: FormEvent) {
    event.preventDefault()
    if (!profileEditing || profileBusy || imageBusy) return
    setProfileError(''); setMessage('')
    const trimmed = { firstName: firstName.trim(), lastName: lastName.trim(), middleName: middleName.trim(), bio: bio.trim() }
    const invalidName = nameError(trimmed.firstName, 'Имя') || nameError(trimmed.lastName, 'Фамилия') || nameError(trimmed.middleName, 'Отчество')
    if (invalidName) { setProfileError(invalidName); return }
    if (!isCompleteRussianPhone(phone)) { setProfileError('Введите российский номер полностью: +7 (999) 123-45-67.'); return }
    if (trimmed.bio.length > 500) { setProfileError('Описание должно содержать не больше 500 символов.'); return }
    setProfileBusy(true)
    try {
      const avatarUploadId = await avatarDraft.prepare()
      const result = await apiRequest<{ user: AuthUser }>('/profile', { method: 'PATCH', body: { ...trimmed, phone, avatarUploadId, expectedProfile } })
      updateUser(result.user)
      profileSafety.markSaved()
      avatarDraft.reset()
      setFirstName(result.user.firstName ?? ''); setLastName(result.user.lastName ?? ''); setMiddleName(result.user.middleName ?? ''); setPhone(formatRussianPhone(result.user.phone ?? '')); setBio(result.user.bio ?? '')
      setMessage('Профиль сохранён.')
      setProfileEditing(false)
    } catch (failure) { setProfileError(failure instanceof Error ? failure.message : 'Не удалось сохранить профиль.') }
    finally { setProfileBusy(false) }
  }

  function editProfile(editing: boolean, field?: 'phone' | 'bio') {
    if (editing && user) {
      const { firstName, lastName, middleName, phone, bio, avatarUrl } = user
      setExpectedProfile({ firstName, lastName, middleName, phone, bio, avatarUrl })
    }
    setFocusField(field)
    avatarDraft.reset()
    setFirstName(user?.firstName ?? ''); setLastName(user?.lastName ?? ''); setMiddleName(user?.middleName ?? '')
    setPhone(formatRussianPhone(user?.phone ?? '')); setBio(user?.bio ?? '')
    setProfileError(''); setMessage(''); setProfileEditing(editing)
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault(); setPasswordError(''); setMessage('')
    const validationError = passwordValidationError(newPassword)
    if (validationError) { setPasswordError(validationError); return }
    if (newPassword !== confirmPassword) { setPasswordError('Новые пароли не совпадают.'); return }
    if (currentPassword === newPassword) { setPasswordError('Новый пароль должен отличаться от текущего.'); return }
    setPasswordBusy(true)
    try {
      const result = await apiRequest<{ message: string }>('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } })
      passwordSafety.markSaved(); setCurrentPassword(''); setNewPassword(''); setConfirmPassword(''); setMessage(result.message)
    } catch (failure) { setPasswordError(failure instanceof Error ? failure.message : 'Не удалось изменить пароль.') }
    finally { setPasswordBusy(false) }
  }

  const initial = user?.displayName.slice(0, 1).toUpperCase() ?? ''
  const requestedReturn = (location.state as { returnTo?: unknown } | null)?.returnTo
  const requestedOrganizationId = (location.state as { organizationId?: unknown } | null)?.organizationId ?? new URLSearchParams(location.search).get('organization')
  const organizationId = typeof requestedOrganizationId === 'string' && /^[0-9a-f-]{36}$/i.test(requestedOrganizationId) ? requestedOrganizationId : typeof requestedReturn === 'string' ? requestedReturn.match(/^\/app\/organizations\/([0-9a-f-]{36})/i)?.[1] : undefined
  const returnTo = typeof requestedReturn === 'string' && requestedReturn.startsWith('/app/') && requestedReturn !== '/app/settings' ? requestedReturn : organizationId ? `/app/organizations/${organizationId}` : '/app'
  const returnLabel = returnTo.startsWith('/app/organizations/') ? 'Вернуться в организацию' : 'К организациям'
  const fullName = [user?.lastName, user?.firstName, user?.middleName].filter(Boolean).join(' ') || user?.displayName
  const emailLink = <Link className="app-secondary app-compact-action" to="/app/settings?section=security">Изменить почту</Link>
  return <div className="app-page"><AppTopbar /><main className="account-settings-page">
    <Link className="app-back" to={returnTo}>{returnLabel}</Link>
    <PageHeading title="Настройки" description="Личные данные, безопасность и уведомления аккаунта." />
    <SegmentedNav label="Разделы настроек">{(Object.keys(sections) as Section[]).map(key => <button key={key} type="button" aria-pressed={section === key} onClick={() => selectSection(key)}>{sections[key].title}</button>)}</SegmentedNav>
    {section !== 'profile' && <PageHeading level={2} className="account-settings-section-heading" {...sections[section]} />}
    <div className="account-settings-content">
    {section === 'data' && <DataLifecycleSettings />}
    {section === 'notifications' && <EmailNotificationSettings />}
    {section === 'profile' && <section className={`settings-profile-card profile-editor${profileEditing ? '' : ' profile-editor--view'}`}>
      <header className="settings-profile-head account-settings-section-heading">
        <div className="settings-profile-avatar">
          <ImageUpload
            floatingControls
            endpoint="/profile/avatar"
            imageUrl={avatarDraft.url}
            onDraftChange={avatarDraft.change}
            name={user?.displayName ?? initial}
            avatarClassName="settings-profile-avatar__preview settings-profile-avatar__preview--round"
            disabled={!profileEditing || profileBusy}
            onBusyChange={setImageBusy}
            onChange={avatarUrl => {
              if (user) updateUser({ ...user, avatarUrl })
              void queryClient.invalidateQueries({ queryKey: ['organization-members'] })
            }}
            onMessage={setMessage}
            onError={setProfileError}
          />
        </div>
        <div className="settings-profile-identity">
          <h2 aria-label="Профиль" aria-description={fullName}>{fullName}</h2>
          {user?.publicId && <div className="settings-profile-meta">
            <CopyReference value={String(user.publicId)} label="ID пользователя" />
          </div>}
        </div>
        {!profileEditing && <ProfileEditActions editing={false} onEdit={() => editProfile(true)} onCancel={() => editProfile(false)} />}
      </header>
      {!profileEditing ? <div className="profile-details-groups settings-profile-summary">
        <section>
          <h3>Контакты</h3>
          <dl className="settings-profile-contacts">
            <div>
              <dt>Электронная почта</dt>
              <dd>{user?.email && <CopyReference hideLabel label="электронную почту" value={user.email} />}</dd>
            </div>
            {user?.phone && <div>
              <dt>Телефон</dt>
              <dd><CopyReference hideLabel label="телефон" value={formatRussianPhone(user.phone)} /></dd>
            </div>}
          </dl>
          <div className="settings-profile-actions">
            {!user?.phone && <button className="app-secondary app-compact-action" type="button" onClick={() => editProfile(true, 'phone')}>Добавить телефон</button>}
            {emailLink}
          </div>
        </section>
        <section>
          <h3>О себе</h3>
          {user?.bio ? <p className="settings-profile-description">{user.bio}</p> : <>
            <p>Расскажите коллегам, чем вы занимаетесь и по каким вопросам к вам обращаться.</p>
            <button className="app-secondary app-compact-action" type="button" onClick={() => editProfile(true, 'bio')}>Добавить описание</button>
          </>}
        </section>
      </div> : <form className="settings-profile-form" onSubmit={saveProfile} noValidate>
        <fieldset className="profile-edit-fields" disabled={profileBusy || imageBusy}><div className="profile-details-groups">
          <ProfileDetails title="Основная информация" icon="people" columns={3} editing items={[
            { label: 'Фамилия', value: user?.lastName, editor: <input aria-label="Фамилия" value={lastName} onChange={e => setLastName(e.target.value)} maxLength={80} autoComplete="family-name" /> },
            { label: 'Имя', value: user?.firstName, editor: <input aria-label="Имя" value={firstName} onChange={e => setFirstName(e.target.value)} maxLength={80} autoComplete="given-name" /> },
            { label: 'Отчество', value: user?.middleName, editor: <input aria-label="Отчество" value={middleName} onChange={e => setMiddleName(e.target.value)} maxLength={80} autoComplete="additional-name" /> },
          ]} />
          <ProfileDetails title="Контакты" icon="mail" editing items={[
            { label: 'Электронная почта', value: user?.email, editor: <input aria-label="Электронная почта" value={user?.email ?? ''} readOnly aria-readonly="true" /> },
            { label: 'Телефон', value: formatRussianPhone(user?.phone ?? ''), editor: <input autoFocus={focusField === 'phone'} aria-label="Телефон" type="tel" inputMode="tel" value={phone} onChange={e => setPhone(formatRussianPhone(e.target.value))} maxLength={18} autoComplete="tel" /> },
          ]} />
          <ProfileDetails title="О себе" icon="info" columns={1} prose editing items={[
            { label: 'Информация для коллег', value: user?.bio, editor: <textarea autoFocus={focusField === 'bio'} aria-label="Информация для коллег" value={bio} onChange={e => setBio(e.target.value)} maxLength={500} rows={4} /> },
          ]} />
          {emailLink}
        </div></fieldset>

        {profileError && <p className="form-inline-error" role="alert">{profileError}</p>}
        <ProfileEditActions editing busy={profileBusy || imageBusy} onEdit={() => editProfile(true)} onCancel={() => void profileSafety.close(() => editProfile(false))} />
      </form>}
      <footer className="settings-profile-privacy">
        <AccessIcon name="people" />
        Имя и фото отображаются в списке сотрудников ваших организаций.
      </footer>
    </section>}

    {section === 'security' && <><LoginMethodsSettings methods={loginMethods.data} pending={loginMethods.isPending} failed={loginMethods.isError} onReload={() => { void queryClient.invalidateQueries({ queryKey: ['auth-login-methods'] }); void queryClient.invalidateQueries({ queryKey: ['auth-sessions'] }) }} />{loginMethods.data?.hasPassword && <section className="password-editor"><div><p className="app-eyebrow">Безопасность</p><h2>Изменить пароль</h2><p>Введите текущий пароль и придумайте новый. После сохранения остальные сеансы будут завершены, а на почту придёт уведомление.</p></div><form onSubmit={changePassword}><PasswordField label="Текущий пароль" value={currentPassword} onChange={setCurrentPassword} autoComplete="current-password" /><PasswordField label="Новый пароль" value={newPassword} onChange={setNewPassword} autoComplete="new-password" /><PasswordField label="Повторите новый пароль" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" />{newPassword && <div className="password-requirements" aria-label="Требования к паролю">{passwordRequirements.map((requirement) => <span className={requirement.test(newPassword) ? 'password-requirement password-requirement--valid' : 'password-requirement'} key={requirement.label}>{requirement.label}</span>)}</div>}{passwordError && <p className="form-inline-error" role="alert">{passwordError}</p>}<button className="app-primary" disabled={passwordBusy || !currentPassword || !newPassword || !confirmPassword}>{passwordBusy ? 'Обновляем…' : 'Изменить пароль'}</button></form></section>}
      <section className="sessions-editor"><header><div><p className="app-eyebrow">Устройства</p><h2>Активные сеансы</h2><p>Устройства, на которых выполнен вход в ваш аккаунт.</p></div><div><button className="app-secondary" disabled={revokeOthers.isPending} onClick={() => revokeOthers.mutate()}>Выйти везде, кроме этого устройства</button><button className="sessions-editor__danger" disabled={revokeAll.isPending} onClick={() => revokeAll.mutate()}>Завершить все сеансы</button></div></header>{sessions.isLoading ? <Skeleton label="Загружаем устройства…" /> : sessions.isError ? <div className="app-state">Не удалось загрузить активные сеансы.</div> : <div className="sessions-list">{sessions.data?.sessions.map((session) => <article key={session.id}><span className={`session-device-icon session-device-icon--${session.kind}`}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x={session.kind === 'mobile' ? '7' : '3'} y={session.kind === 'mobile' ? '2' : '4'} width={session.kind === 'mobile' ? '10' : '18'} height={session.kind === 'mobile' ? '20' : '13'} rx="2" />{session.kind === 'desktop' && <path d="M8 21h8M12 17v4" />}</svg></span><div><strong>{session.device} · {session.browser}</strong><span className={session.current ? 'session-current' : ''}><i />{session.current ? 'Это устройство · активно сейчас' : `Последняя активность ${new Date(session.lastUsedAt).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}`}</span><small>{session.ipAddress ? `IP: ${session.ipAddress}` : 'IP не определён'} · вход {new Date(session.createdAt).toLocaleDateString('ru-RU')}</small></div><button disabled={revokeSession.isPending} onClick={() => revokeSession.mutate(session)}>{session.current ? 'Выйти' : 'Отключить'}</button></article>)}</div>}</section><SecurityHistory /><p><Link className="staffly-text-link" to="/app/settings?section=data">Хранение данных и удаление аккаунта</Link></p></>}
    </div>
  </main></div>
}
