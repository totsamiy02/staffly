import PagedList from '../../../component/ui/paged-list.tsx'
import { pointCountWord } from '../../../app/organizations/format.ts'
import Skeleton from '../../../component/ui/skeleton.tsx'
import AttentionPanel from './attention-panel.tsx'
import TimeCorrectionAction from '../schedule/time/time-correction-action.tsx'
import MemberProfileLink from '../../../component/ui/member-profile-link.tsx'
import MemberAvatar from '../../../component/ui/member-avatar.tsx'
import ActionSurface from '../../../component/ui/action-surface.tsx'
import DraftInbox from '../schedule/planning/draft-inbox.tsx'
import { canAccess } from '../../../app/access/catalog.ts'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import type { OrganizationLocation } from '../../../app/organizations/types.ts'
import DocumentDialog from '../../../component/ui/modal/document-dialog.tsx'
import AnimatedOverlay from '../../../component/ui/modal/animated-overlay.tsx'
import { formatTime } from '../../../app/schedule/date-utils.ts'
import DashboardOverview from './dashboard-overview.tsx'
import { useLocationAccent } from '../../../app/organizations/location-tones.ts'
import { useState } from 'react'
import type { OrganizationSummary } from '../../../app/organizations/types.ts'
import { formatRussianPhone } from '../../../app/profile/phone.ts'
import { useAuth } from '../../../app/auth/auth-context.tsx'



export default function OrganizationDashboard({ organization }: { organization: OrganizationSummary }) {
  const locationAccent = useLocationAccent()
  const { apiRequest } = useAuth()
  type Point = OrganizationLocation & { today: string; todayMemberCount: number; shifts: Array<{ id: string; memberId: string; name: string; avatarUrl: string | null; startAt: string; endAt: string; position: string | null }> }
  const dashboard = organization.owner || !!organization.permissionLocations?.['dashboard.view']?.length
  const overview = useQuery({ enabled:dashboard, queryKey: ['locations-overview', organization.id], queryFn: () => apiRequest<{ locations: Point[] }>(`/organizations/${organization.id}/locations/overview`), refetchInterval: 30000 })
  const [pointSearch, setPointSearch] = useState(''), [pointPage, setPointPage] = useState(1)
  const pointList = overview.data?.locations ?? []
  const filteredPoints = pointList.filter(p => `${p.name} ${p.city ?? ''} ${p.address ?? ''}`.toLocaleLowerCase().includes(pointSearch.toLocaleLowerCase()))
  const pointPages = Math.max(1, Math.ceil(filteredPoints.length / 6)), visiblePage = Math.min(pointPage, pointPages)
  const visiblePoints = filteredPoints.slice((visiblePage - 1) * 6, visiblePage * 6)
  const [todayPointId, setTodayPointId] = useState<string | null>(null)
  const todayPoint = overview.data?.locations.find(point => point.id === todayPointId)
  return <div className="workspace-dashboard dashboard-home">{dashboard ? <DashboardOverview organization={organization} /> : <header><h1>{organization.name}</h1><p>Доступные разделы находятся в меню организации.</p></header>}
    <DraftInbox organization={organization}/>
    {!dashboard && <AttentionPanel organizationId={organization.id} />}
    {dashboard && <section className="location-overview"><div className="location-overview__heading"><div><h2>Сегодня по точкам</h2><p>{pointList.length} {pointCountWord(pointList.length)} организации</p></div>{pointList.length > 6 && <input type="search" aria-label="Найти точку на главной" placeholder="Найти по названию или адресу" value={pointSearch} onChange={e => { setPointSearch(e.target.value); setPointPage(1) }} />}</div>{overview.isLoading ? <Skeleton label="Загружаем смены…" variant="text" /> : overview.isError ? <p role="alert">Не удалось загрузить смены. <button className="app-secondary" onClick={() => void overview.refetch()}>Повторить</button></p> : <div className="location-overview__grid">{visiblePoints.map(point => {
      return <ActionSurface type="button" className="location-today-card" {...locationAccent(point.id)} key={point.id} onClick={() => setTodayPointId(point.id)} aria-label={`${point.name}: сегодня на смене ${point.todayMemberCount}. Посмотреть сотрудников`}>
        <span className="location-today-card__heading"><PointMark /><span className="location-today-card__title"><strong>{point.name}</strong><span className="location-today-card__address">{point.kind==='REMOTE'?'Удалённая точка':[point.city, point.address].filter(Boolean).join(', ') || 'Адрес не указан'}</span></span></span>
        {point.shifts.length ? <><span className="location-today-card__metric"><strong>{point.todayMemberCount}</strong><span>{staffCount(point.todayMemberCount)} на смене<small>{point.memberCount} в составе точки</small></span></span><span className="location-today-card__people">{point.shifts.slice(0, 2).map(shift => <TodayShift key={shift.id} shift={shift} locationId={point.id} timezone={point.timezone} />)}{point.shifts.length > 2 && <span className="location-today-card__more">Ещё {point.shifts.length - 2} смен · Смотреть всех</span>}</span></> : <TodayEmpty />}
      </ActionSurface>
    })}</div>}{!overview.isLoading && !overview.isError && filteredPoints.length === 0 && <p className="app-empty">Нет подходящих точек.</p>}{pointPages > 1 && <nav className="point-pagination" aria-label="Страницы точек"><button className="app-secondary" disabled={visiblePage === 1} onClick={() => setPointPage(visiblePage - 1)}>Назад</button><span>{visiblePage} / {pointPages}</span><button className="app-secondary" disabled={visiblePage === pointPages} onClick={() => setPointPage(visiblePage + 1)}>Далее</button></nav>}</section>}
    {todayPoint && <AnimatedOverlay variant="modal" onClose={() => setTodayPointId(null)}>{close => <DocumentDialog className="location-today-dialog" title="Сегодня на смене" onClose={close} headerContent={<header {...locationAccent(todayPoint.id)}><PointMark /><div><p className="app-eyebrow">{todayPoint.name}</p><h2>Сегодня на смене</h2><p className="location-today-dialog__count">{todayPoint.todayMemberCount} {staffCount(todayPoint.todayMemberCount)} · {todayPoint.memberCount} в составе точки</p></div><button type="button" aria-label="Закрыть" onClick={close}>×</button></header>}><div className="location-today-dialog__list">{todayPoint.shifts.length ? <PagedList key={todayPoint.id} label="Сегодня на смене" items={todayPoint.shifts}>{rows => rows.map(shift => <TodayShift key={shift.id} shift={shift} locationId={todayPoint.id} timezone={todayPoint.timezone} />)}</PagedList> : <TodayEmpty />}</div><footer><button className="app-secondary" onClick={close}>Закрыть</button>{canAccess(organization,'schedule.view') || canAccess(organization,'schedule.own') ? <Link className="app-primary" to={`/app/organizations/${organization.id}/schedule?location=${todayPoint.id}&month=${todayPoint.today.slice(0, 7)}&day=${todayPoint.today}`}>Открыть день в расписании</Link> : null}</footer></DocumentDialog>}</AnimatedOverlay>}
    {(organization.contactEmail || organization.phone || organization.website || organization.address) && <section className="organization-public-card"><div><p className="app-eyebrow">Контакты</p><h2>Профиль организации</h2></div><dl>{organization.contactEmail && <div><dt>Почта</dt><dd><a href={`mailto:${organization.contactEmail}`}>{organization.contactEmail}</a></dd></div>}{organization.phone && <div><dt>Телефон</dt><dd><a href={`tel:${organization.phone}`}>{formatRussianPhone(organization.phone)}</a></dd></div>}{organization.website && <div><dt>Сайт</dt><dd><a href={organization.website} target="_blank" rel="noreferrer">{organization.website.replace(/^https?:\/\//, '')}</a></dd></div>}{organization.address && <div><dt>Адрес</dt><dd>{organization.address}</dd></div>}</dl></section>}

  </div>
}

function staffCount(count: number) {
  const last = count % 10, hundred = count % 100
  return hundred >= 11 && hundred <= 14 ? 'сотрудников' : last === 1 ? 'сотрудник' : last >= 2 && last <= 4 ? 'сотрудника' : 'сотрудников'
}
function PointMark() { return <span className="location-mark"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2.5" /></svg></span> }
function TodayEmpty() { return <span className="location-today-empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18" /></svg><span>Сегодня сотрудников нет<small>Смены не назначены</small></span></span> }
function TodayShift({ shift, timezone, locationId }: { locationId: string; shift: { id: string; memberId: string; name: string; avatarUrl: string | null; startAt: string; endAt: string; position: string | null }; timezone: string }) {
  return <span className="location-today-person"><MemberAvatar memberId={shift.memberId} locationId={locationId} url={shift.avatarUrl} name={shift.name} className="app-avatar" /><span className="location-today-person__name"><strong><MemberProfileLink memberId={shift.memberId} locationId={locationId}>{shift.name}</MemberProfileLink></strong><small>{shift.position || 'Должность не указана'}</small></span><span className="location-today-person__time"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l4 2" /></svg>{formatTime(shift.startAt, timezone)} — {formatTime(shift.endAt, timezone)}</span><TimeCorrectionAction shift={{ id: shift.id, scheduledStartAt: shift.startAt, status: 'SCHEDULED' }} locationId={locationId} /></span>
}
