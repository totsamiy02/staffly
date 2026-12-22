import AnimatedOverlay from '../../../../component/ui/modal/animated-overlay.tsx'
import DocumentDialog from '../../../../component/ui/modal/document-dialog.tsx'
import { ActionIcon } from './planning-icon.tsx'
import Skeleton from '../../../../component/ui/skeleton.tsx'
import { useFormSafety } from '../../../../app/forms/use-form-safety.ts'
import { useFormSafetyContext } from '../../../../app/forms/form-safety-context.ts'
import AsyncPanel from '../../../../component/ui/async-panel.tsx'
import TeamPlanningSettings from './team-planning-settings.tsx'
import { canAccess } from '../../../../app/access/catalog.ts'
import { ShiftOfferSettings } from '../offers/shift-offers.tsx'
import SegmentedNav from '../../../../component/ui/segmented-nav/segmented-nav.tsx'
import { useToastFeedback } from '../../../../component/ui/toast/toast-context.ts'
import { useEffect, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../../app/auth/auth-context.tsx'
import { useSchedulePlanning, type Position, type ShiftTemplate } from '../../../../app/schedule/planning/planning.ts'
import type { OrganizationSummary } from '../../../../app/organizations/types.ts'
import Select from '../../../../component/ui/select/select.tsx'
import { TimeInput } from '../../../../component/ui/date-picker/date-picker.tsx'
import { MemberBulkAction } from '../../shared/member-bulk-dialog.tsx'
import { AccessIcon } from '../../settings/access/access-elements.tsx'
import { useSearchParams } from 'react-router-dom'
import '../../../../component/ui/modal/form-dialog.scss'
import '../schedule.scss'

export default function PlanningSettings({ organization }: { organization: OrganizationSummary }) {
  const globalSettings = !!(organization.owner || organization.organizationPermissions?.includes('schedule.settings'))
  const planning = useSchedulePlanning(organization.id)
  const { apiRequest } = useAuth()
  const queryClient = useQueryClient()
  const [position, setPosition] = useState<Position | null>(null)
  const [assigning, setAssigning] = useState<Position | null>(null)
  const assignAllowed = canAccess(organization, 'members.positions')
  const positionsAllowed = assignAllowed || canAccess(organization, 'positions.manage')
  const [name, setName] = useState('')
  const [template, setTemplate] = useState<ShiftTemplate | null>(null)
  const [templateName, setTemplateName] = useState('')
  const [positionId, setPositionId] = useState('')
  const [startTime, setStartTime] = useState('09:00')
  const [endTime, setEndTime] = useState('18:00')
  const [overnight, setOvernight] = useState(false)
  const [hours, setHours] = useState(''), [hoursDirty, setHoursDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [feedbackScope, setFeedbackScope] = useState('')
  const [params, setParams] = useSearchParams()
  const defaultTab = globalSettings || canAccess(organization, 'schedule.settings') || canAccess(organization, 'coverage.manage') ? 'team' : positionsAllowed ? 'positions' : canAccess(organization, 'offers.settings') ? 'offers' : canAccess(organization, 'schedule.templates') ? 'templates' : 'workload'
  const requestedTab = params.get('planning')
  const tab = requestedTab && ['team', 'positions', 'offers', 'templates', 'workload'].includes(requestedTab) ? requestedTab : defaultTab
  function setTab(value: string) {
    setParams(previous => { previous.set('planning', value); return previous })
  }
  useEffect(() => { if (!message) return; const timer = window.setTimeout(() => setMessage(''), 4500); return () => window.clearTimeout(timer) }, [message])
  function feedback(scope: string) { return feedbackScope === scope ? <>{error && <p className="form-inline-error" role="alert">{error}</p>}</> : null }
  const [error, setError] = useState('')
  useToastFeedback(message, error)
  const canManage = globalSettings || ['coverage.manage','schedule.settings','schedule.templates','positions.manage','members.positions','offers.settings'].some(key=>organization.owner || organization.permissions?.includes(key))
  useEffect(() => { if (!hoursDirty) setHours(planning.data?.monthlyWorkMinutes ? String(planning.data.monthlyWorkMinutes / 60) : '') }, [planning.data?.monthlyWorkMinutes, hoursDirty])
  const guards = useFormSafetyContext()
  const [editing, setEditing] = useState(false)
  const safety = useFormSafety({ scope: 'planning-settings:' + organization.id + ':' + organization.locationId, value: { name, templateName, positionId, startTime, endTime, overnight, hours }, busy, dirty: tab === 'positions' ? name !== (position?.name ?? '') : tab === 'templates' ? templateName !== (template?.name ?? '') || positionId !== (template?.positionId ?? '') || startTime !== (template?.startTime ?? '09:00') || endTime !== (template?.endTime ?? '18:00') || overnight !== Boolean(template?.endDayOffset) : tab === 'workload' && hoursDirty, onDiscard: () => { setName(position?.name ?? ''); editTemplate(template); setHoursDirty(false) } })
  async function save(path: string, body: unknown, method: 'POST' | 'PATCH' | 'PUT' = 'POST') {
    setBusy(true); setError(''); setMessage(''); setFeedbackScope(path.includes('/positions') ? 'positions' : path.includes('/templates') ? 'templates' : 'workload')
    try { await apiRequest('/organizations/' + organization.id + path, { method, body }); await Promise.all([queryClient.invalidateQueries({ queryKey: ['schedule-planning', organization.id] }), queryClient.invalidateQueries({ queryKey: ['organization-members', organization.id] })]); if (path.includes('/monthly-work')) setHoursDirty(false); setMessage(path.includes('/positions') ? 'Должность сохранена' : path.includes('/templates') ? 'Шаблон сохранён' : 'Месячная норма сохранена'); if (!path.includes('/positions') && !path.includes('/templates')) setHoursDirty(false); return true }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Не удалось сохранить.'); return false }
    finally { setBusy(false) }
  }
  function editPosition(value: Position | null) { setPosition(value); setName(value?.name ?? '') }
  function editTemplate(value: ShiftTemplate | null) { setTemplate(value); setTemplateName(value?.name ?? ''); setPositionId(value?.positionId ?? ''); setStartTime(value?.startTime ?? '09:00'); setEndTime(value?.endTime ?? '18:00'); setOvernight(Boolean(value?.endDayOffset)) }
  function openEditor(prepare: () => void) {
    setError('')
    prepare()
    setEditing(true)
  }
  function closeEditor() {
    setEditing(false)
    setError('')
    editPosition(null)
    editTemplate(null)
  }
  function submitPosition(event: FormEvent) { event.preventDefault(); void save('/schedule/positions' + (position ? '/' + position.id : ''), { name, isActive: position?.isActive ?? true }, position ? 'PATCH' : 'POST').then(saved => { if (saved) closeEditor() }) }
  function submitTemplate(event: FormEvent) { event.preventDefault(); void save('/schedule/templates' + (template ? '/' + template.id : ''), { name: templateName, positionId: positionId || null, startTime, endTime, endDayOffset: overnight ? 1 : 0, isActive: template?.isActive ?? true }, template ? 'PATCH' : 'POST').then(saved => { if (saved) closeEditor() }) }
  if (planning.isLoading) return <article className="settings-card"><Skeleton label="Загружаем настройки расписания…" variant="text" /></article>
  if (planning.isError) return <article className="settings-card"><p>Не удалось загрузить настройки расписания.</p><button className="app-secondary" onClick={() => void planning.refetch()}>Повторить</button></article>
  const data = planning.data!
  if (!canManage) return <article className="settings-card"><div><h2>Рабочее время</h2><p>Месячная норма: {data.monthlyWorkMinutes ? data.monthlyWorkMinutes / 60 + ' ч' : 'не задана'}. Должности и шаблоны настраивает администратор.</p></div></article>
  return <article className="planning-settings"><SegmentedNav variant="underline" label="Настройки расписания">{[[ 'team','Планирование команды',canAccess(organization,'schedule.settings')?'schedule.settings':'coverage.manage'],[ 'positions','Должности','positions.manage'],['offers','Передача и обмен','offers.settings'],['templates','Шаблоны смен','schedule.templates'],['workload','Норма часов','schedule.settings']].filter(([tabKey, ,key])=>tabKey==='team'&&globalSettings || key==='positions.manage'&&positionsAllowed || organization.owner || organization.permissions?.includes(key)).map(([key, label]) => <button type="button" key={key} aria-pressed={tab === key} onClick={() => { void guards.confirm([...guards.guards.values()]).then(leave => { if (leave) { setTab(key); setMessage(''); setError('') } }) }}>{label}</button>)}</SegmentedNav>
    <AsyncPanel pending={false} identity={tab} minHeight={260}>{tab === 'team' && <TeamPlanningSettings organization={organization} />}
    {tab === 'offers' && canAccess(organization,'offers.settings') && <ShiftOfferSettings organization={organization} />}
    {tab === 'workload' && canAccess(organization,'schedule.settings') && <section><header><h2>Месячная норма часов</h2><p>Порог предупреждения при планировании, для этой точки. Учитываются часы сотрудника во всех точках организации.</p></header>{feedback('workload')}<form onSubmit={event => { event.preventDefault(); void save('/schedule/workload', { monthlyWorkMinutes: hours ? Math.round(Number(hours) * 60) : null }, 'PUT') }}><label><span>Часов на сотрудника в календарный месяц</span><input type="number" min="1" max="744" step="0.5" value={hours} onChange={event => { setHours(event.target.value); setHoursDirty(true) }} placeholder="Норма не задана" /></label><p>В часовом поясе точки. Сумма отработанных и будущих часов; смена относится к месяцу её начала. Превышение требует подтверждения, а не запрещает сохранение.</p><button className="app-primary" disabled={busy}>Сохранить норму</button></form></section>}
    {tab === 'positions' && positionsAllowed && <section>
      <header className="planning-list-heading"><h2>Должности организации</h2>
        {canAccess(organization, 'positions.manage') && <button type="button" className="planning-add" aria-label="Новая должность" title="Новая должность" disabled={busy} onClick={() => openEditor(() => editPosition(null))}><ActionIcon name="add" /></button>}
      </header>
      {!editing && feedback('positions')}
      <div className="planning-items planning-position-items">
        {data.positions.map(item => <div key={item.id}>
          <div className="planning-item__identity"><strong>{item.name}</strong><small>{item.isActive ? 'Назначено в этой точке: ' + data.assignments.filter(assignment => assignment.positionId === item.id).length : 'Неактивная должность'}</small></div>
          {assignAllowed && item.isActive && <button type="button" className="app-secondary" disabled={busy} onClick={() => setAssigning(item)}><AccessIcon name="people" />Назначить сотрудникам</button>}
          {canAccess(organization, 'positions.manage') && <>
            <button type="button" className="app-secondary" disabled={busy} onClick={() => openEditor(() => editPosition(item))}>Изменить</button>
            <button type="button" className="app-secondary" disabled={busy} onClick={() => void save('/schedule/positions/' + item.id, { name: item.name, isActive: !item.isActive }, 'PATCH')}>{item.isActive ? 'Деактивировать' : 'Восстановить'}</button>
          </>}
        </div>)}
      </div>
      {canAccess(organization, 'positions.manage') && editing && <AnimatedOverlay variant="modal" dismissible={!busy} beforeClose={safety.confirmClose} onClose={closeEditor}>
        {close => <DocumentDialog title={position ? 'Изменить должность' : 'Новая должность'} eyebrow="Расписание" className="planning-editor request-form-dialog" busy={busy} onClose={close}>
          {feedback('positions')}
          <form onSubmit={submitPosition}>
        <label><span>Название должности</span><input value={name} onChange={event => setName(event.target.value)} minLength={2} maxLength={120} required placeholder="Например, бариста" /></label>
        <footer><button type="button" className="app-secondary" disabled={busy} onClick={close}>Отмена</button>
          <button className="app-primary" disabled={busy}>Сохранить</button></footer>
        </form>
        </DocumentDialog>}
      </AnimatedOverlay>}
    </section>}
    {assigning && <MemberBulkAction organizationId={organization.id} target={{ kind: 'POSITION', targetId: assigning.id }} onClose={() => setAssigning(null)} />}
    {tab === 'templates' && canAccess(organization,'schedule.templates') && <section><header className="planning-list-heading"><h2>Шаблоны смен</h2>
        <button type="button" className="planning-add" aria-label="Новый шаблон смены" title="Новый шаблон смены" disabled={busy} onClick={() => openEditor(() => editTemplate(null))}><ActionIcon name="add" /></button>
      </header>{!editing && feedback('templates')}<div className="planning-items">{data.templates.map(item => <div key={item.id}><div className="planning-item__identity"><strong>{item.name}</strong><small>{data.positions.find(position => position.id === item.positionId)?.name ?? 'Для всей точки'}{!item.isActive ? ' · Неактивен' : ''}</small></div><span className="planning-item__time">{item.startTime}–{item.endTime}{item.endDayOffset ? ' · следующий день' : ''}</span><button className="app-secondary" disabled={busy} onClick={() => openEditor(() => editTemplate(item))}>Изменить</button><button className="app-secondary" disabled={busy} onClick={() => void save('/schedule/templates/' + item.id, { ...item, isActive: !item.isActive }, 'PATCH')}>{item.isActive ? 'Деактивировать' : 'Восстановить'}</button></div>)}</div>{editing && <AnimatedOverlay variant="modal" dismissible={!busy} beforeClose={safety.confirmClose} onClose={closeEditor}>
        {close => <DocumentDialog title={template ? 'Изменить шаблон' : 'Новый шаблон смены'} eyebrow="Расписание" className="planning-editor request-form-dialog" busy={busy} onClose={close}>
          {feedback('templates')}
          <form onSubmit={submitTemplate}><label><span>Название шаблона</span><input value={templateName} onChange={event => setTemplateName(event.target.value)} required minLength={2} maxLength={120} /></label><label><span>Для должности</span><Select value={positionId} onChange={event => setPositionId(event.target.value)}><option value="">Общий для точки</option>{data.positions.filter(item => item.isActive).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label><div className="planning-time"><label><span>Начало</span><TimeInput required value={startTime} onChange={event => setStartTime(event.target.value)} /></label><label><span>Окончание</span><TimeInput required value={endTime} onChange={event => setEndTime(event.target.value)} /></label></div><label className="planning-checkbox"><input type="checkbox" checked={overnight} onChange={event => setOvernight(event.target.checked)} /><span>Окончание на следующий день</span></label><footer><button type="button" className="app-secondary" disabled={busy} onClick={close}>Отмена</button>
          <button className="app-primary" disabled={busy}>Сохранить шаблон</button></footer>
        </form>
        </DocumentDialog>}
      </AnimatedOverlay>}</section>}
  </AsyncPanel></article>
}
