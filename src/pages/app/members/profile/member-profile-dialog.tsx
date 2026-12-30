import { BackChevron } from '../../../../component/ui/back-chevron.tsx'
import ProfileSkeleton from './profile-skeleton.tsx'
import { AvailabilityIcon } from '../../schedule/availability/availability-elements.tsx'
import { useSubscription } from '../../../../app/subscriptions/context.ts'
import { WorkTimeTotals, WorkTimeRulesButton } from '../../schedule/time/work-time-totals.tsx'
import MemberPersonnel from './member-personnel.tsx'
import { AccessIcon } from '../../settings/access/access-elements.tsx'
import AsyncPanel from '../../../../component/ui/async-panel.tsx'
import ShiftDetailsDialog from '../../schedule/time/shift-details-dialog.tsx'
import { accountedTimeLabel } from '../../../../app/schedule/time/time-correction.ts'
import TimeCorrectionAction from '../../schedule/time/time-correction-action.tsx'
import { lazy, Suspense } from 'react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../../../app/auth/auth-context.tsx'
import { useMemberProfileData } from '../../../../app/member-profile/queries.ts'
import type { ProfileSection } from '../../../../app/member-profile/types.ts'
import { useLocations } from '../../../../app/organizations/queries.ts'
import type { OrganizationSummary } from '../../../../app/organizations/types.ts'
import type { ShiftDetails } from '../../../../app/schedule/types.ts'
import { confirmedDuration, formatTime, zonedDateAndTime } from '../../../../app/schedule/date-utils.ts'
import Avatar from '../../../../component/ui/avatar/avatar.tsx'
import RoleBadge from '../../../../component/ui/role-badge/role-badge.tsx'
import Select from '../../../../component/ui/select/select.tsx'
import SegmentedNav from '../../../../component/ui/segmented-nav/segmented-nav.tsx'
import MonthPicker from '../../../../component/ui/month-picker/month-picker.tsx'
import ModuleIcon from '../../../../component/ui/module-icon.tsx'
import AnimatedOverlay from '../../../../component/ui/modal/animated-overlay.tsx'
import DocumentDialog from '../../../../component/ui/modal/document-dialog.tsx'
import { ProfileAbout, ProfileUpcoming, ProfileEmpty } from './member-profile-summary.tsx'
import { profileDate } from '../../../../app/member-profile/presentation.ts'
import './member-profile.scss'

const MemberPositions = lazy(() => import('../organization-members.tsx').then(module => ({ default: module.MemberPositions })))
const MemberAccessDialog = lazy(() => import('../../settings/access/access-settings.tsx').then(module => ({ default: module.MemberAccessDialog })))

type ProfileTab = ProfileSection | 'personnel'
const sectionLabels: Record<ProfileTab, string> = { overview: 'Обзор', time: 'Рабочее время', documents: 'Документы', requests: 'Заявки', personnel: 'Кадровые данные' }
const requestLabels: Record<string, string> = { DRAFT: 'Черновик', RETURNED: 'Возвращена', PENDING: 'На рассмотрении', REGISTERED: 'Зарегистрирована', APPROVED: 'Согласована', REJECTED: 'Отклонена', CANCELLED: 'Отменена', EXPIRED: 'Срок истёк', INVALID: 'Неактуальна' }
const absenceLabels: Record<string, string> = { VACATION: 'Отпуск', DAY_OFF: 'Выходной', SICK: 'Отсутствие', SICK_LEAVE: 'Больничный', ABSENCE: 'Отсутствие' }
function dateLabel(value: string, timezone?: string) { return new Date(value).toLocaleDateString('ru-RU', { ...(timezone ? { timeZone: timezone } : { timeZone: 'UTC' }), day: 'numeric', month: 'long' }) }
function Pager({ page, pages, change }: { page: number; pages: number; change: (page: number) => void }) { return pages > 1 ? <div className="member-profile-pagination"><button className="app-secondary" disabled={page <= 1} onClick={() => change(page - 1)}>Назад</button><span>{page} / {pages}</span><button className="app-secondary" disabled={page >= pages} onClick={() => change(page + 1)}>Далее</button></div> : null }
export default function MemberProfileDialog({ organization, memberId, initialLocationId, initialSection, onClose,mobile=false }: { mobile?:boolean; organization: OrganizationSummary; memberId: string; initialLocationId: string; initialSection: ProfileSection; onClose: () => void }) {
  const subscription = useSubscription()
  // A direct Documents entry first discovers the allowed document kind in the public overview.
  const gesture=useRef<{x:number;y:number}|null>(null)
  const [section, setSection] = useState<ProfileTab>(initialSection === 'documents' ? 'overview' : initialSection), [pointId, setPointId] = useState(initialLocationId), [month, setMonth] = useState(zonedDateAndTime(new Date().toISOString(), organization.timezone).date.slice(0, 7)), [page, setPage] = useState(1)
  const [kind, setKind] = useState<'personal' | 'acknowledgements'>('personal'), [requestState, setRequestState] = useState<'all' | 'pending'>('all'), [manage, setManage] = useState<'positions' | 'access' | null>(null)
  const [shiftId, setShiftId] = useState<string | null>(null), [shiftPage, setShiftPage] = useState(1)
  const workspace = useRef<HTMLDivElement | null>(null)
  const activeTab = useRef<HTMLButtonElement | null>(null), restoreTabFocus = useRef(false)
  const managementTrigger = useRef<HTMLButtonElement | null>(null), managementWasOpen = useRef(false)
  useEffect(() => {
    if (manage) managementWasOpen.current = true
    else if (managementWasOpen.current) {
      managementWasOpen.current = false
      // MemberPositions also restores its directory trigger. Keep nested profile focus in this window.
      if (managementTrigger.current?.isConnected) managementTrigger.current.focus()
      else activeTab.current?.focus()
    }
  }, [manage])
  const query = useMemberProfileData(organization.id, memberId, { month, locationId: pointId, section: section === 'personnel' ? 'overview' : section, page, kind, requestState },mobile), points = useLocations(organization.id)
  const { apiRequest } = useAuth(), navigate = useNavigate()
  const data = query.data, member = data?.member
  const entryApplied = useRef(false)
  useEffect(() => {
    if (entryApplied.current || !data || query.isPlaceholderData) return
    entryApplied.current = true
    if (initialSection === 'documents') setSection('overview')
  }, [data, initialSection, query.isPlaceholderData])
  const sectionLoading = query.isPending || query.isPlaceholderData
  useLayoutEffect(() => { if (workspace.current) workspace.current.scrollTop = 0 }, [section, pointId, month])
  const selectedOrganization = { ...organization, locationId: pointId, timezone: data?.location.timezone ?? organization.timezone }
  const shift = useQuery({ queryKey: ['shift-details', organization.id, shiftId, 'profile', pointId, shiftPage], enabled: !!shiftId, queryFn: () => apiRequest<{ shift: ShiftDetails }>(`/organizations/${organization.id}/shifts/${shiftId}?locationId=${pointId}&page=${shiftPage}`) })
  useEffect(() => { if (!sectionLoading && query.isSuccess && restoreTabFocus.current && activeTab.current) { activeTab.current.focus({ preventScroll: true }); restoreTabFocus.current = false } }, [query.isSuccess, sectionLoading, section, pointId, month, page])
  const selectSection = (value: ProfileTab) => { restoreTabFocus.current = true; setSection(value); setPage(1); setKind(data?.capabilities.personalDocuments ? 'personal' : 'acknowledgements') }
  const timeZone = data?.location.timezone ?? organization.timezone
  const availableSections = (Object.keys(sectionLabels) as ProfileTab[]).filter(key => key !== 'documents' && (key === 'overview' || data?.capabilities[key]))
  const compact = !!data && !data.capabilities.time && availableSections.length === 1
  const showMonth = section === 'time' && data?.capabilities.time
  const locationOptions = points.data?.locations.filter(point => !point.archivedAt) ?? []
  const showPoint = !!data && (section !== 'overview' || (locationOptions.length > 1 &&
    (data.capabilities.schedule || data.capabilities.availability || data.capabilities.absences || data.capabilities.requests)))
  useEffect(() => {
    if (section === 'personnel' && data && !sectionLoading && !data.capabilities.personnel) setSection('overview')
  }, [section, data, sectionLoading])
  const openShift = (id: string) => { setShiftPage(1); setShiftId(id) }
  const openSchedule = () => { const nextMonth = data?.overview?.upcoming?.[0] ? zonedDateAndTime(data.overview.upcoming[0].scheduledStartAt, timeZone).date.slice(0, 7) : zonedDateAndTime(new Date().toISOString(), timeZone).date.slice(0, 7); onClose(); navigate(`/app/organizations/${organization.id}/schedule?${new URLSearchParams({ location: pointId, month: nextMonth, ...(data?.own ? { view: 'mine' } : {}) })}`) }
  const openRequest = (id: string, status: string) => { if(!mobile)onClose(); navigate(`/app/organizations/${organization.id}/requests?tab=${data?.own ? 'mine' : status === 'PENDING' ? 'incoming' : 'history'}&request=${id}${mobile?'&location='+pointId:''}`) }
  const period=data?.overview?.period
  const actions=data&&(data.capabilities.managePositions||data.capabilities.manageAccess)?(<div className="member-profile-management-actions">{data.capabilities.managePositions && <button type="button" className="app-secondary" onClick={event => { managementTrigger.current = event.currentTarget; event.currentTarget.focus(); setManage('positions') }}><AccessIcon name="briefcase" />Должности</button>}{data.capabilities.manageAccess && <button type="button" className="app-secondary" onClick={event => { managementTrigger.current = event.currentTarget; event.currentTarget.focus(); setManage('access') }}><AccessIcon name="shield" />Доступ</button>}</div>):null
  return <AnimatedOverlay variant="modal" className="member-profile-overlay" dismissible={!shiftId && !manage} onClose={onClose}>{close => <DocumentDialog headerContent={mobile?<div className="profile-bar">
        <button type="button" onClick={close} aria-label="Назад"><BackChevron /></button>
        <strong>{member?.displayName??'Профиль'}</strong>
        {actions&&<details><summary aria-label="Действия сотрудника">•••</summary>{actions}</details>}
      </div>:undefined} title="Профиль сотрудника" eyebrow={organization.name} className={`member-profile-dialog${compact ? ' member-profile-dialog--compact' : ''}`} onClose={close} onEscape={shiftId || manage ? undefined : close}>
    {query.isPending && !data ? <ProfileSkeleton /> : query.isError || !data || !member ? <div className="app-state" role="alert"><p>{query.error?.message ?? 'Профиль недоступен.'}</p><button className="app-secondary" onClick={() => section === 'overview' ? void query.refetch() : selectSection('overview')}>{section === 'overview' ? 'Повторить' : 'Вернуться к обзору'}</button></div> : <>
      {!mobile&&<div className="member-profile-heading"><Avatar url={member.avatarUrl} name={member.displayName} className="app-avatar" /><div className="member-profile-identity"><h3>{member.displayName}{data.own && <small>это вы</small>}</h3><div className="member-profile-role">{!!member.positions?.length && <span>{member.positions.map(position => position.name).join(', ')}</span>}<RoleBadge role={member.role} name={member.roleName ?? undefined} /></div><p className={`member-profile-presence${member.online && !member.leftAt ? ' is-online' : ''}`} title="Присутствие на сайте, не отметка о выходе на смену"><i aria-hidden="true" />{member.leftAt ? 'Бывший сотрудник' : member.online ? 'Сейчас в сети' : member.lastSeenAt ? `Был в сети ${new Date(member.lastSeenAt).toLocaleString('ru-RU', { timeZone, dateStyle: 'short', timeStyle: 'short' })}` : 'Недавно не появлялся'}</p></div>{(data.capabilities.managePositions || data.capabilities.manageAccess) && <div className="member-profile-management-actions">{data.capabilities.managePositions && <button type="button" className="app-secondary" onClick={event => { managementTrigger.current = event.currentTarget; event.currentTarget.focus(); setManage('positions') }}><AccessIcon name="briefcase" />Должности</button>}{data.capabilities.manageAccess && <button type="button" className="app-secondary" onClick={event => { managementTrigger.current = event.currentTarget; event.currentTarget.focus(); setManage('access') }}><AccessIcon name="shield" />Доступ</button>}</div>}</div>}
      {availableSections.length > 1 && <SegmentedNav label="Разделы профиля">{availableSections.map(key => <button type="button" className={section === key ? 'active' : ''} aria-pressed={section === key} ref={section === key ? activeTab : undefined} key={key} onClick={() => selectSection(key)}>{mobile&&key==='time'?'Время':mobile&&key==='personnel'?'Кадры':sectionLabels[key]}</button>)}</SegmentedNav>}
      <div className="member-profile-workspace" ref={workspace}
       onTouchStart={e=>{
         const t=e.touches[0]
         gesture.current=mobile&&e.touches.length===1&&t.clientX>28&&t.clientX<innerWidth-28&&!(e.target as Element).closest('input,button,select,textarea,[contenteditable]')?{x:t.clientX,y:t.clientY}:null
       }}
       onTouchEnd={e=>{
         const start=gesture.current
         gesture.current=null
         if(!start||e.touches.length||sectionLoading)return
         const dx=e.changedTouches[0].clientX-start.x,dy=e.changedTouches[0].clientY-start.y
         const next=availableSections[availableSections.indexOf(section)-Math.sign(dx)]
         if(next&&Math.abs(dx)>64&&Math.abs(dx)>Math.abs(dy)*1.6)selectSection(next)
       }}>
      {mobile&&section==='overview'&&<div className="profile-intro">
        <div className="member-profile-heading">
          <Avatar url={member.avatarUrl} name={member.displayName} className="app-avatar" initials />
          <h3>{member.displayName}</h3>
          <span>{member.positions?.map(p=>p.name).join(' · ')||'Без должности'}</span>
          <small>{member.leftAt?'В архиве':member.online?'Сейчас в сети':'Не в сети'}</small>
        </div>
        {(member.phone||member.email)&&<div className="profile-links">
          {member.phone&&<a href={'tel:'+member.phone}>Позвонить</a>}
          {member.email&&<a href={'mailto:'+member.email}>Написать</a>}
        </div>}
        {data.overview&&(period||data.overview.pendingRequests!=null)&&<>
          <p>{new Date(month+'-01T12:00:00').toLocaleDateString('ru-RU',{month:'long',year:'numeric'})} · {data.location.name}</p>
          <div className="profile-metrics">
            {period&&data.capabilities.time&&<>
              <button onClick={()=>selectSection('time')}><b>{period.plannedShifts}</b>Смены</button>
              <button onClick={()=>selectSection('time')}><b>{confirmedDuration(period.workedMinutes,period.confirmedShifts)}</b>Подтверждено</button>
            </>}
            {data.capabilities.requests&&data.overview.pendingRequests!=null&&<button onClick={()=>{selectSection('requests');setRequestState('pending')}}><b>{data.overview.pendingRequests}</b>На рассмотрении</button>}
          </div>
        </>}
        <p>Роли и точки</p>
        <div className="profile-roles">
          <div>Роль <RoleBadge role={member.role} name={member.roleName??undefined}/></div>
          {member.locations.map(point=><div key={point.id}>{point.name}<strong>{member.accessAssignments?.find(a=>a.locationId===point.id)?.roleName}</strong></div>)}
        </div>
      </div>}
      {section === 'overview' && <ProfileAbout data={data} />}
      <main className="member-profile-content" aria-busy={sectionLoading}>{(showMonth || showPoint) && <div className="member-profile-filters">{showMonth && <MonthPicker label="Период профиля" value={month} currentMonth={zonedDateAndTime(new Date().toISOString(), timeZone).date.slice(0, 7)} onChange={value => { setMonth(value); setPage(1) }} />}{showPoint && <div className="member-profile-point"><ModuleIcon section="location" /><Select aria-label="Точка профиля" value={pointId} onChange={event => { setPointId(event.target.value); setPage(1) }}>{!locationOptions.some(point => point.id === pointId) && <option value={pointId}>{data.location.name}</option>}{locationOptions.map(point => <option key={point.id} value={point.id}>{point.name}</option>)}</Select></div>}</div>}
      <AsyncPanel pending={sectionLoading} identity={`${section}:${kind}:${requestState}:${pointId}:${month}:${page}`} minHeight={compact ? 0 : 160}><div className="member-profile-panel">
      {section === 'overview' && data.overview && <>{data.capabilities.availability && <button className="availability-profile-shortcut" onClick={() => {
        if (!mobile && !subscription.available('availability')) { subscription.request({ feature: 'availability' }); return }
        if(!mobile)onClose()
        navigate(`/app/organizations/${organization.id}/schedule?location=${pointId}&availability=${memberId}`)
      }}><AvailabilityIcon /><span><strong>{data.own ? 'Моя доступность' : 'Доступность сотрудника'}</strong><small>{data.own ? 'Когда я могу выходить на смены' : 'Дни, часы и исключения'}</small></span><AccessIcon name="chevron" /></button>}<ProfileUpcoming data={data} timezone={timeZone} onOpen={openShift} onSchedule={openSchedule} />
      {!!data.overview.pendingRequests && data.capabilities.requests && (
        <section className="member-profile-block member-profile-attention" aria-label="Заявки">
          <button type="button" className="member-profile-row" onClick={() => { selectSection('requests'); setRequestState('pending') }}>
            <ModuleIcon section="requests" /><strong>Заявки</strong>
            <span className="member-profile-status is-pending"><AccessIcon name="history" />На рассмотрении: {data.overview.pendingRequests}</span>
            <AccessIcon name="chevron" />
          </button>
        </section>
      )}
      {data.overview.nextAbsence && <section className="member-profile-absence"><AccessIcon name="absence" /><div><span>Следующее отсутствие</span><strong>{dateLabel(data.overview.nextAbsence.startDate)}–{dateLabel(data.overview.nextAbsence.endDate)}</strong><small>{absenceLabels[data.overview.nextAbsence.type] ?? 'Отсутствие'}</small></div></section>}</>}
      {section === 'personnel' && data.capabilities.personnel && <MemberPersonnel organizationId={organization.id} memberId={memberId} locationId={pointId} own={data.own} />}
      {section === 'time' && data.time && <>
        <WorkTimeTotals metrics={data.time.period} />
        {mobile && <WorkTimeRulesButton />}
        {data.time.history.length ? <div className="member-profile-table-scroll"><table className="member-profile-table"><thead><tr><th>Дата</th><th>Смена по плану</th><th>Расчёт и состояние</th><th>Источник</th><th><span className="member-profile-sr-only">Действия со сменой</span></th></tr></thead><tbody>{data.time.history.map(item => <tr key={item.id}>
          <td data-label="Дата"><strong>{dateLabel(item.scheduledStartAt, timeZone)}</strong><small>{new Date(item.scheduledStartAt).toLocaleDateString('ru-RU', { timeZone, weekday: 'long' })}</small></td>
          <td data-label="Смена по плану">{formatTime(item.scheduledStartAt, timeZone)}–{formatTime(item.scheduledEndAt, timeZone)}</td>
          <td data-label="Расчёт и состояние"><strong className={item.status === 'CANCELLED' || item.attendance === 'NO_SHOW' ? 'member-profile-value--muted' : undefined}>{item.status === 'CANCELLED' ? 'Отменена' : item.attendance === 'NO_SHOW' ? 'Неявка' : accountedTimeLabel(item, timeZone)}</strong></td>
          <td data-label="Источник"><span className="member-profile-source">{item.adjusted || item.actualStartAt ? 'Правка' : 'Расписание'}</span></td>
          <td className="member-profile-table__actions"><div className="member-profile-time-actions"><TimeCorrectionAction shift={item} locationId={pointId} />{data.capabilities.schedule && <button type="button" className="member-profile-details-action" aria-label={`Открыть смену ${profileDate(item.scheduledStartAt, timeZone)}`} onClick={() => openShift(item.id)}>Подробнее<AccessIcon name="chevron" /></button>}</div></td>
        </tr>)}</tbody></table></div> : <div className="member-profile-block"><ProfileEmpty icon="schedule" title="В этом месяце смен нет" description="Выберите другой месяц или точку, чтобы посмотреть историю." /></div>}
        <Pager page={page} pages={data.time.pagination.pages} change={setPage} />
      </>}

      {section === 'requests' && data.requests && <>
        <SegmentedNav label="Состояние заявок"><button className={requestState === 'all' ? 'active' : ''} onClick={() => { setRequestState('all'); setPage(1) }}>Все</button><button className={requestState === 'pending' ? 'active' : ''} onClick={() => { setRequestState('pending'); setPage(1) }}>На рассмотрении</button></SegmentedNav>
        <div className="member-profile-block">{data.requests.requests.length ? data.requests.requests.map(item => <button type="button" className="member-profile-row member-profile-record" key={item.id} onClick={() => openRequest(item.id, item.status)}><span className="member-profile-record__icon"><ModuleIcon section="requests" /></span><span className="member-profile-record__text"><strong>{item.typeNameSnapshot}</strong><small>{profileDate(item.createdAt, timeZone)}</small></span><span className={`member-profile-status ${item.status === 'PENDING' ? 'is-pending' : ['APPROVED', 'REGISTERED'].includes(item.status) ? 'is-success' : ''}`}>{requestLabels[item.status] ?? item.status}</span><AccessIcon name="chevron" /></button>) : <ProfileEmpty icon="requests" title={requestState === 'pending' ? 'Нет заявок на рассмотрении' : 'Заявок пока нет'} description={requestState === 'pending' ? 'Все обращения обработаны или ещё не отправлены.' : 'Обращения сотрудника появятся в этом разделе.'} />}</div>
        <Pager page={page} pages={data.requests.pagination.pages} change={setPage} />
      </>}
      </div></AsyncPanel>
      </main></div>
    </>}
    {manage && member && createPortal(<div className="member-profile-management"><Suspense fallback={<div className="schedule-modal"><div className="request-modal"><ProfileSkeleton /></div></div>}>{manage === 'positions' ? <MemberPositions organization={selectedOrganization} member={{ ...member, locations: member.locations.map(point => ({ locationId: point.id, role: 'MEMBER' as const })) }} onClose={() => setManage(null)} onSaved={() => { setManage(null); void query.refetch() }} /> : <MemberAccessDialog org={organization.id} memberId={member.id} onClose={() => { setManage(null); void query.refetch() }} />}</Suspense></div>, document.body)}

    {shiftId && createPortal(<AnimatedOverlay variant="modal" className="member-profile-child-overlay" onClose={() => setShiftId(null)}>{childClose => <ShiftDetailsDialog shift={shift.data?.shift} pending={shift.isPending} error={shift.error?.message} onRetry={() => void shift.refetch()} timezone={timeZone} locationId={pointId} page={shiftPage} onPage={setShiftPage} onClose={childClose} />}</AnimatedOverlay>, document.body)}
  </DocumentDialog>}</AnimatedOverlay>
}
