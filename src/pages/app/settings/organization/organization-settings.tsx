import CopyReference from '../../../../component/ui/copy-reference.tsx'
import SecurityHistory from '../shared/security-history.tsx'
import { useFormSafety } from '../../../../app/forms/use-form-safety.ts'
import SubscriptionSettings from '../../subscriptions/subscription-settings.tsx'
import PageHeading from '../../../../component/ui/page-heading/page-heading.tsx'
import { useImageDraft } from '../../../../component/ui/image-upload/use-image-draft.ts'
import AccessSettings from '../access/access-settings.tsx'
import { canAccess } from '../../../../app/access/catalog.ts'
import SegmentedNav from '../../../../component/ui/segmented-nav/segmented-nav.tsx'
import { useToastFeedback } from '../../../../component/ui/toast/toast-context.ts'
import PlanningSettings from '../../schedule/planning/planning-settings.tsx'
import EmployeePicker from '../../shared/employee-picker.tsx'
import { ProfileDetails, ProfileEditActions } from '../shared/profile-settings.tsx'
import Select from '../../../../component/ui/select/select.tsx'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../../app/auth/auth-context.tsx'
import { useOrganizationDirectory } from '../../../../app/organizations/queries.ts'
import type { OrganizationSummary } from '../../../../app/organizations/types.ts'
import { formatRussianPhone, isCompleteRussianPhone } from '../../../../app/profile/phone.ts'
import SensitiveCodeInput from '../../../../component/ui/sensitive-code-input.tsx'
import ImageUpload from '../../../../component/ui/image-upload/image-upload.tsx'
import { RUSSIAN_TIMEZONES } from '../../../../app/organizations/russian-timezones.ts'
import { AccessIcon } from '../access/access-elements.tsx'
import LocationSettings from './location-settings.tsx'
import RequestTypesSettings from '../../requests/types/request-types-settings.tsx'

function OrganizationDescriptionEditor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const resize = () => { const field = ref.current; if (!field) return; field.style.height = 'auto'; field.style.height = `${Math.max(44, Math.min(280, field.scrollHeight + 2))}px` }
  useLayoutEffect(resize, [value])
  useLayoutEffect(() => {
    const field = ref.current
    if (!field) return
    let width = field.clientWidth
    const observer = new ResizeObserver(() => { if (field.clientWidth !== width) { width = field.clientWidth; resize() } })
    observer.observe(field)
    return () => observer.disconnect()
  }, [])
  return <textarea ref={ref} aria-label="Информация для команды" value={value} onChange={event => onChange(event.target.value)} maxLength={1000} rows={1} />
}

export default function OrganizationSettings({ organization }: { organization: OrganizationSummary }) {
  const { apiRequest } = useAuth()
  const queryClient = useQueryClient()
  const logoDraft = useImageDraft(`/organizations/${organization.id}/logo`, organization.logoUrl)
  const resetLogo = logoDraft.reset
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const section =  ['profile', 'locations', 'schedule', 'requests', 'roles', 'access', 'subscription'].includes(params.get('section') ?? '') ? params.get('section')! : 'profile'
  const lifecycle = useQuery({ queryKey: ['data-lifecycle'], queryFn: () => apiRequest<{ cleanupEnabled: boolean }>('/profile/data-lifecycle'), enabled: organization.owner && section === 'access' })
  const members = useOrganizationDirectory(organization.id, organization.owner && section === 'access')
  function changeSection(value: string) { setMessage(''); setError(''); setParams(previous => { previous.set('section', value); return previous }, { replace: true }) }
  const [targetMemberId, setTargetMemberId] = useState('')
  const [transferCode, setTransferCode] = useState('')
  const [deleteCode, setDeleteCode] = useState('')
  const [transferRequested, setTransferRequested] = useState(false)
  const [deleteRequested, setDeleteRequested] = useState(false)
  const [busy, setBusy] = useState(false)
  const [profileEditing, setProfileEditing] = useState(false)
  const [imageBusy, setImageBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [name, setName] = useState(organization.name)
  const [industry,setIndustry]=useState(organization.industry??'')
  const [expectedRevision,setExpectedRevision]=useState(organization.profileRevision)
  const [description, setDescription] = useState(organization.description ?? '')
  const [timezone, setTimezone] = useState(organization.organizationTimezone ?? organization.timezone)
  const [contactEmail, setContactEmail] = useState(organization.contactEmail ?? '')
  const [phone, setPhone] = useState(formatRussianPhone(organization.phone ?? ''))
  const [website, setWebsite] = useState(organization.website ?? '')
  const [address, setAddress] = useState(organization.address ?? '')
  const planningAllowed = organization.organizationPermissions?.includes('schedule.settings') || ['coverage.manage','schedule.settings','schedule.templates','positions.manage','members.positions','offers.settings'].some(key=>organization.owner || organization.permissions?.includes(key))
  const canEditProfile = canAccess(organization, 'organization.edit')
  const editing = profileEditing && canEditProfile
  const profileSafety = useFormSafety({ scope: 'organization-profile:' + organization.id, value: { name, description, industry, timezone, contactEmail, phone, website, address }, active: editing, busy: busy || imageBusy, extraDirty: logoDraft.dirty })
  useEffect(() => { setProfileEditing(false); resetLogo() }, [section, organization.id, canEditProfile, resetLogo])

  const focusField = useRef<string | null>(null)
  const form = useRef<HTMLFormElement>(null)
  useLayoutEffect(() => {
    if (editing && focusField.current) {
      form.current?.querySelector<HTMLElement>(`[aria-label="${focusField.current}"]`)?.focus()
    }
    focusField.current = null
  }, [editing])

  function editProfile(value: boolean) {
    logoDraft.reset()
    setExpectedRevision(organization.profileRevision);setIndustry(organization.industry??'');setName(organization.name); setDescription(organization.description ?? '')
    setTimezone(organization.organizationTimezone ?? organization.timezone)
    setContactEmail(organization.contactEmail ?? ''); setPhone(formatRussianPhone(organization.phone ?? ''))
    setWebsite(organization.website ?? ''); setAddress(organization.address ?? '')
    setError(''); setMessage(''); setProfileEditing(value)
  }

  useToastFeedback(message, error)
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => setMessage(''), 5_000)
    return () => window.clearTimeout(timer)
  }, [message])

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(''); setMessage('')
    try { await action() } catch (failure) { setError(failure instanceof Error ? failure.message : 'Не удалось выполнить действие.') }
    finally { setBusy(false) }
  }

  function requestTransfer(event: FormEvent) {
    event.preventDefault()
    if (busy || !candidates.some(member => member.id === targetMemberId)) return
    void run(async () => { await apiRequest(`/organizations/${organization.id}/ownership-transfer/request`, { method: 'POST', body: { targetMemberId } }); setTransferRequested(true); setMessage('Код отправлен на почту владельца.') })
  }

  function confirmTransfer(event: FormEvent) {
    event.preventDefault()
    void run(async () => {
      await apiRequest(`/organizations/${organization.id}/ownership-transfer/confirm`, { method: 'POST', body: { code: transferCode } })
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['organization', organization.id] }), queryClient.invalidateQueries({ queryKey: ['organization-members', organization.id] }), queryClient.invalidateQueries({ queryKey: ['organizations'] })])
      setTransferRequested(false); setMessage('Владение организацией передано.')
    })
  }

  function requestDeletion() {
    void run(async () => { await apiRequest(`/organizations/${organization.id}/delete/request`, { method: 'POST', body: {} }); setDeleteRequested(true); setMessage('Код удаления отправлен на вашу почту.') })
  }

  function confirmDeletion(event: FormEvent) {
    event.preventDefault()
    void run(async () => { await apiRequest(`/organizations/${organization.id}/delete/confirm`, { method: 'POST', body: { code: deleteCode } }); await queryClient.invalidateQueries({ queryKey: ['organizations'] }); navigate('/app', { replace: true }) })
  }

  function saveOrganization(event: FormEvent) {
    event.preventDefault()
    if (!editing || busy || imageBusy) return
    void run(async () => {
      if (name.trim().length < 2) throw new Error('Название должно содержать не менее двух символов.')
      if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) throw new Error('Укажите корректную рабочую почту.')
      if (!isCompleteRussianPhone(phone)) throw new Error('Введите российский номер полностью: +7 (999) 123-45-67.')
      if (website && !/^https?:\/\/[^\s]+$/i.test(website)) throw new Error('Адрес сайта должен начинаться с http:// или https://.')
      const logoUploadId = await logoDraft.prepare()
      await apiRequest(`/organizations/${organization.id}`, { method: 'PATCH', body: { name, description, industry, timezone, contactEmail, phone, website, address, logoUploadId,profileRevision:expectedRevision } })
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['organization', organization.id] }), queryClient.invalidateQueries({ queryKey: ['organizations'] })])
      profileSafety.markSaved(); logoDraft.reset()
      setMessage('Профиль организации сохранён.')
      setProfileEditing(false)
    })
  }

  const candidates = members.data?.members.filter((member) => member.role !== 'OWNER') ?? []

  const zone = organization.organizationTimezone ?? organization.timezone
  const zoneLabel = RUSSIAN_TIMEZONES.find(item => item.value === zone)?.label ?? zone
  const contacts = [
    { label: 'Рабочая почта', copyLabel: 'рабочую почту', value: organization.contactEmail },
    { label: 'Телефон', value: formatRussianPhone(organization.phone ?? '') },
    { label: 'Сайт', value: organization.website },
    { label: 'Адрес', value: organization.address },
  ]
  const missingContact = contacts.find(item => !item.value)
  const addField = (label: string, text: string) => canEditProfile && !editing && (
    <button type="button" className="app-secondary app-compact-action" onClick={() => {
      focusField.current = label
      editProfile(true)
    }}>{text}</button>
  )

  return <section className="settings-page"><PageHeading title="Настройки" description={canEditProfile ? 'Профиль организации и управление настройками.' : 'Сведения об организации для команды.'}/>
    <SegmentedNav label="Разделы настроек">{[['profile', 'Профиль организации'], ['locations', 'Точки'], ['subscription', 'Тариф'], ...(planningAllowed ? [['schedule','Расписание']] : []), ...(canAccess(organization,'requestTypes.manage') ? [['requests','Типы заявок']] : []), ...(organization.owner ? [['roles','Роли и доступ'],['access','Владение']] : [])].map(([key, label]) => <button key={key} type="button" aria-pressed={section === key} onClick={() => changeSection(key)}>{label}</button>)}</SegmentedNav>
    {section !== 'schedule' && error && <p className="app-alert app-alert--error">{error}</p>}
    {section === 'subscription' && <SubscriptionSettings organization={organization} />}
    {section === 'roles' && organization.role === 'OWNER' && <AccessSettings organization={organization} />}
    {section === 'profile' && <article className="organization-profile-editor settings-profile-card">
      <header className="settings-profile-head">
        <div className="settings-profile-avatar"><ImageUpload floatingControls endpoint={`/organizations/${organization.id}/logo`} imageUrl={logoDraft.url} onDraftChange={logoDraft.change} name={organization.name} avatarClassName="settings-profile-avatar__preview" disabled={!editing || busy} onBusyChange={setImageBusy} onChange={async () => { await Promise.all([queryClient.invalidateQueries({ queryKey: ['organization', organization.id] }), queryClient.invalidateQueries({ queryKey: ['organizations'] })]) }} onMessage={setMessage} onError={setError} /></div>
        <div className="settings-profile-identity">
          <h2 aria-label="Профиль организации" aria-description={organization.name}>{organization.name}</h2>
          <div className="settings-profile-meta">
            {organization.industry || editing ? <span>{organization.industry || 'Сфера не указана'}</span> : addField('Сфера деятельности', 'Указать сферу деятельности')}
            {organization.owner && organization.publicId && <CopyReference value={String(organization.publicId)} label="ID организации" />}
          </div>
        </div>
        {canEditProfile && !editing && <ProfileEditActions editing={false} onEdit={() => editProfile(true)} onCancel={() => editProfile(false)} />}
      </header>
      {!editing ? <div className="profile-details-groups settings-profile-summary">
        <section>
          <h3>Контакты и адрес</h3>
          {contacts.some(item => item.value) ? <>
            <dl className="settings-profile-contacts">
              {contacts.map(({ label, value, copyLabel = label }) => value && <div key={label}>
                <dt>{label}</dt>
                <dd><CopyReference hideLabel label={copyLabel} value={value} /></dd>
              </div>)}
            </dl>
            {missingContact && addField(missingContact.label, 'Дополнить контакты')}
          </> : <>
            <p>Контактные данные пока не указаны.</p>
            {addField('Рабочая почта', 'Добавить контакты')}
          </>}
        </section>
        <section>
          <h3>Информация для команды</h3>
          {organization.description ? <p className="settings-profile-description">{organization.description}</p> : <>
            <p>Описание организации пока не добавлено.</p>
            {addField('Информация для команды', 'Добавить описание')}
          </>}
          <div className="settings-profile-zone">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" /><path d="M12 6v6l4 2" />
            </svg>
            <dl><dt>Часовой пояс организации</dt><dd>{zoneLabel}</dd></dl>
          </div>
        </section>
      </div> : <form ref={form} onSubmit={saveOrganization} className="organization-profile-form settings-profile-form"><fieldset className="profile-edit-fields" disabled={busy || imageBusy}><div className="profile-details-groups">
        <ProfileDetails title="Об организации" icon="building" editing items={[
          { label: 'Название', value: organization.name, editor: <input aria-label="Название" value={name} onChange={e => setName(e.target.value)} minLength={2} maxLength={120} required /> },
          { label:'Сфера деятельности',value:organization.industry,editor:<input aria-label="Сфера деятельности" maxLength={120} value={industry} onChange={e=>setIndustry(e.target.value)}/> },
          { label: 'Часовой пояс', value: zoneLabel, editor: <Select aria-label="Часовой пояс" disabled={busy || imageBusy} value={timezone} onChange={e => setTimezone(e.target.value)}>{RUSSIAN_TIMEZONES.map(item => <option value={item.value} key={item.value}>{item.label}</option>)}</Select> },
        ]} />
        <ProfileDetails title="Контакты и адрес" icon="mail" editing items={[
          { label: 'Рабочая почта', value: organization.contactEmail, editor: <input aria-label="Рабочая почта" type="email" value={contactEmail} onChange={e => setContactEmail(e.target.value)} maxLength={254} /> },
          { label: 'Телефон', value: formatRussianPhone(organization.phone ?? ''), editor: <input aria-label="Телефон" type="tel" value={phone} onChange={e => setPhone(formatRussianPhone(e.target.value))} maxLength={18} /> },
          { label: 'Сайт', value: organization.website, editor: <input aria-label="Сайт" type="url" value={website} onChange={e => setWebsite(e.target.value)} maxLength={2048} placeholder="https://company.ru" /> },
          { label: 'Адрес', value: organization.address, editor: <input aria-label="Адрес" value={address} onChange={e => setAddress(e.target.value)} maxLength={300} /> },
        ]} />
        <ProfileDetails title="Описание" icon="info" columns={1} prose editing items={[
          { label: 'Информация для команды', value: organization.description, editor: <OrganizationDescriptionEditor value={description} onChange={setDescription} /> },
        ]} />
      </div></fieldset><ProfileEditActions editing busy={busy || imageBusy} onEdit={() => editProfile(true)} onCancel={() => void profileSafety.close(() => editProfile(false))} /></form>}
      <footer className="settings-profile-privacy">
        <AccessIcon name="lock" />
        Эти данные доступны участникам организации и не публикуются на сайте автоматически.
      </footer>
    </article>}
    {section === 'schedule' && planningAllowed && <PlanningSettings organization={organization} />}
    {section === 'locations' && <LocationSettings organization={organization} />}
    {section === 'requests' && canAccess(organization,'requestTypes.manage') && <RequestTypesSettings organization={organization} onMessage={setMessage} onError={setError} />}
    {section === 'access' && organization.role === 'OWNER' && <><article className="settings-card"><div><h2>Передать владение</h2><p>Вы станете администратором, а выбранный участник — новым владельцем.</p></div>{transferRequested ? <form onSubmit={confirmTransfer} className="sensitive-form"><SensitiveCodeInput value={transferCode} onChange={setTransferCode} label="Код подтверждения передачи владения" /><button className="app-primary" disabled={busy || transferCode.length !== 6}>Подтвердить передачу</button><button className="app-secondary" type="button" onClick={() => setTransferRequested(false)}>Отмена</button></form> : <form onSubmit={requestTransfer} className="sensitive-form ownership-transfer-form"><EmployeePicker label="Новый владелец" emptyLabel={members.isLoading ? 'Загружаем сотрудников…' : 'Выберите сотрудника'} members={candidates} value={targetMemberId} onChange={setTargetMemberId} disabled={busy || members.isLoading || members.isError || !candidates.length} /><button className="app-primary" disabled={busy || members.isLoading || members.isError || !candidates.some(member => member.id === targetMemberId)}>Получить код</button>{members.isError ? <p className="form-inline-error" role="alert">Не удалось загрузить сотрудников. <button className="app-secondary" type="button" onClick={() => void members.refetch()}>Повторить</button></p> : !members.isLoading && !candidates.length && <p className="profile-settings-note">Для передачи владения нужен другой сотрудник организации.</p>}</form>}</article>
    <article className="settings-card settings-card--danger"><div><h2>Удалить организацию</h2><p>Доступ закроется всем участникам, приглашения будут отозваны. Окончательная очистка данных и файлов запланирована через 30 дней. {lifecycle.data ? lifecycle.data.cleanupEnabled ? 'Очистка включена.' : 'Очистка выключена, данные сохраняются.' : 'Статус очистки загружается.'} Сроки обязательных архивов нужно определить до её включения.</p></div>{deleteRequested ? <form onSubmit={confirmDeletion} className="sensitive-form"><SensitiveCodeInput value={deleteCode} onChange={setDeleteCode} label="Код подтверждения удаления организации" /><button className="app-danger" disabled={busy || deleteCode.length !== 6}>Удалить организацию</button><button className="app-secondary" type="button" onClick={() => setDeleteRequested(false)}>Отмена</button></form> : <button className="app-danger" disabled={busy} onClick={requestDeletion}>Получить код удаления</button>}</article><SecurityHistory organizationId={organization.id} /></>}
  </section>
}
