import AvailabilityWorkspace from '../schedule/availability/availability-workspace.tsx'
import SelfExitWorkspace from '../organizations/self-exit-work.tsx'
import { writeTabValue } from '../../../app/workspace/tab-storage.ts'
import { rememberModuleRoute, moduleRoute } from '../../../app/workspace/module-route.ts'
import SubscriptionProvider from '../subscriptions/subscription-provider.tsx'
import { PlanBadge } from '../subscriptions/plan-ui.tsx'
import PlanFeatureBoundary from '../subscriptions/plan-feature-boundary.tsx'
import NavigationIcon from '../../../component/ui/module-icon.tsx'
import TimeCorrectionProvider from '../schedule/time/time-correction-provider.tsx'
import MemberProfileProvider from '../members/profile/member-profile-provider.tsx'
import { canAccess, type Permission } from '../../../app/access/catalog.ts'
import { LocationColorsContext } from '../../../app/organizations/location-tones.ts'
import { locationTone } from '../../../app/organizations/format.ts'
import { useAuth } from '../../../app/auth/auth-context.tsx'
import LocationSwitcher from '../../../component/ui/location-switcher/location-switcher.tsx'
import { Navigate, Link, NavLink, Route, Routes, useLocation, useParams, useNavigate, useNavigationType } from 'react-router-dom'
import { lazy, Suspense, useMemo, useState, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { useOrganization, useLocations } from '../../../app/organizations/queries.ts'
import AppTopbar from '../topbar/app-topbar.tsx'
import ModuleErrorBoundary from './module-error-boundary.tsx'
import GuideIcon from '../../guide/guide-icon.tsx'
import Avatar from '../../../component/ui/avatar/avatar.tsx'
import RoleBadge from '../../../component/ui/role-badge/role-badge.tsx'
import OrganizationInfoDialog from '../organizations/organization-info-dialog.tsx'
import AnimatedOverlay from '../../../component/ui/modal/animated-overlay.tsx'
import { useDocuments } from '../../../app/documents/queries.ts'
import '../app.scss'
import RequestErrorMessage from '../../../component/ui/request-error-message.tsx'

const DraftPage = lazy(() => import('../schedule/planning/draft-page.tsx'))
const DemandPage = lazy(() => import('../schedule/planning/demand-page.tsx'))

const OrganizationDashboard = lazy(() => import('../dashboard/organization-dashboard.tsx'))
const OrganizationMembers = lazy(() => import('../members/organization-members.tsx'))
const OrganizationSettings = lazy(() => import('../settings/organization/organization-settings.tsx'))
const SchedulePage = lazy(() => import('../schedule/calendar/schedule-page.tsx'))
const TimesheetPage = lazy(() => import('../schedule/timesheets/timesheet-page.tsx'))
const StatisticsPage = lazy(() => import('../schedule/statistics/statistics-page.tsx'))
const MyWorkTimePage = lazy(() => import('../schedule/time/my-work-time-page.tsx'))
const DocumentsPage = lazy(() => import('../documents/documents-page.tsx'))
const RequestsPage = lazy(() => import('../requests/requests-page.tsx'))
const EventsPage = lazy(() => import('../events/events-page.tsx'))

const modulePermissions:Record<string,Permission[]> = {employees:['members.view'],schedule:['timesheets.view','coverage.view','drafts.view','schedule.own','schedule.view','statistics.own','statistics.view','reports.preview','reports.export'],requests:['offers.accept','offers.approve','offers.transfer','offers.swap','vacations.view','vacations.collect','requests.own','requests.view','staffing.respond','staffing.create'],documents:['documents.view'],events:['events.view','events.create','events.edit','events.cancel'],settings:['members.positions','members.assign','coverage.manage','organization.edit','schedule.settings','schedule.templates','positions.manage','offers.settings','locations.edit','locations.create','requestTypes.manage']}
const navigation = [
  ['', 'Главная'], ['employees', 'Сотрудники'], ['schedule', 'Расписание'], ['requests', 'Заявки'], ['events', 'События'], ['documents', 'Документы'], ['settings', 'Настройки'],
] as const

function CollapseIcon({ collapsed }: { collapsed: boolean }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d={collapsed ? 'm9 6 6 6-6 6' : 'm15 6-6 6 6 6'} /></svg>
}

function DocumentNavBadge({ organizationId }: { organizationId: string }) {
  const required = useDocuments(organizationId, { scope: 'required', pageSize: 1 })
  const count = required.data?.pagination.total ?? 0
  return count > 0 ? <span className="workspace-nav-badge" aria-label={`Требуют ознакомления: ${count}`}>{count > 99 ? '99+' : count}</span> : null
}

function ModuleNotFound({ organizationPath }: { organizationPath: string }) {
  return <section className="workspace-problem">
    <p className="app-eyebrow">Страница не найдена</p>
    <h1>Такого раздела нет</h1>
    <p>Адрес мог устареть или сформироваться некорректно. Вы можете безопасно вернуться в рабочее пространство.</p>
    <div><Link className="app-primary" to={organizationPath}>На главную организации</Link><Link className="app-secondary" to="/app">Все организации</Link></div>
  </section>
}

function WorkspaceLoadError({ retry, notFound, organizationId,error }: { retry: () => void; notFound: boolean; organizationId?: string;error?:unknown }) {
  return <div className="app-page"><AppTopbar notificationOrganizationId={organizationId} /><main className="workspace-load-error" role="alert">
    <p className="app-eyebrow">{notFound ? 'Организация не найдена' : 'Не удалось открыть организацию'}</p>
    <h1>{notFound ? 'Нет доступа или организация удалена' : 'Страница временно недоступна'}</h1>
    <p>{notFound ? 'Проверьте адрес или вернитесь к доступным организациям.' : 'Проверьте подключение и попробуйте ещё раз.'}</p>
    {error!=null&&<p><RequestErrorMessage error={error}/></p>}
    <div>{!notFound && <button className="app-primary" type="button" onClick={retry}>Повторить</button>}<Link className="app-secondary" to="/app">Все организации</Link></div>
  </main></div>
}

export default function OrganizationLayout() {
  const { organizationId } = useParams()
  const location = useLocation()
  const navigationType = useNavigationType(), previousPath = useRef(location.pathname)
  useLayoutEffect(() => { if (previousPath.current !== location.pathname && navigationType !== 'POP') window.scrollTo({ top: 0, behavior: 'instant' }); previousPath.current = location.pathname }, [location.pathname, navigationType])
  const query = useOrganization(organizationId)
  const locations = useLocations(organizationId)
  const locationColors = useMemo(() => new Map(locations.data?.locations.map(point => [point.id, point.color])), [locations.data])
  const { user, locationId: requestedLocationId } = useAuth()
  const navigate = useNavigate()
  const selectedId = query.data?.organization.locationId
  useEffect(() => { if (user && organizationId) rememberModuleRoute(user.id, organizationId, location.pathname.split('/')[4] ?? '', location.search) }, [user, organizationId, location.pathname, location.search])
  const sectionParams = new URLSearchParams(location.search)
  useEffect(() => {
    if (selectedId) writeTabValue(`staffly:location:${user?.id}:${organizationId}`, selectedId)
  }, [selectedId, user?.id, organizationId])
  const [compactPoints, setCompactPoints] = useState(() => window.matchMedia('(max-height:850px)').matches)
  useEffect(() => { const media = window.matchMedia('(max-height:850px)'), update = () => setCompactPoints(media.matches); media.addEventListener('change', update); return () => media.removeEventListener('change', update) }, [])
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => { try { return window.localStorage.getItem('staffly:sidebar-collapsed') === 'true' } catch { return false } })
  const [infoOrganizationId, setInfoOrganizationId] = useState<string | null>(null)
  useEffect(() => { setInfoOrganizationId(null) }, [organizationId])
  if (query.isLoading) return <main className="app-loading"><span /></main>
  if (query.isError || !query.data) return <WorkspaceLoadError error={query.error} organizationId={organizationId} retry={() => void query.refetch()} notFound={Boolean(query.error && 'status' in query.error && query.error.status === 404)} />
  const organization = query.data.organization
  const organizationPath = `/app/organizations/${organization.id}`
  const currentSegment = location.pathname.slice(organizationPath.length).split('/').filter(Boolean)[0] ?? ''
  const points = locations.data?.locations ?? (organization.location ? [organization.location] : [])
  const locationAddress = organization.location?.kind==='REMOTE'?'Удалённая точка':[organization.location?.city, organization.location?.address].filter(Boolean).join(' · ')
  const allowed = location.pathname.startsWith(organizationPath+'/schedule/drafts') || !currentSegment || currentSegment==='settings' && (organization.owner || sectionParams.get('section') === 'subscription') || (modulePermissions[currentSegment]??[]).some(p=>canAccess(organization,p))
  const module = (content: ReactNode) => !allowed ? <section className="workspace-problem"><h1>Раздел недоступен</h1><p>Владелец может изменить вашу роль и доступ к этой точке.</p><Link className="app-secondary" to={organizationPath}>На главную</Link></section> : <ModuleErrorBoundary key={location.pathname + organization.locationId} organizationPath={organizationPath}><Suspense fallback={<section className="route-loading" role="status">Загрузка раздела…</section>}>{content}</Suspense></ModuleErrorBoundary>
  function toggleSidebar() {
    setSidebarCollapsed((value) => {
      try { window.localStorage.setItem('staffly:sidebar-collapsed', String(!value)) } catch { /* Keep the current preference in memory. */ }
      return !value
    })
  }
  return <LocationColorsContext.Provider value={locationColors}><SubscriptionProvider key={organization.id} organization={organization}><TimeCorrectionProvider key={organization.id + organization.locationId} organization={organization}><MemberProfileProvider organization={organization}><div className="app-page"><AppTopbar key={organization.locationId} organization={organization} /><div className={`workspace-shell${sidebarCollapsed ? ' workspace-shell--collapsed' : ''}`}>
    <aside className="workspace-sidebar" aria-label="Навигация организации">
      <button className="workspace-sidebar__organization workspace-organization-card" type="button" onClick={() => setInfoOrganizationId(organization.id)} aria-label={`Об организации: ${organization.name}`} aria-describedby="workspace-organization-meta" aria-haspopup="dialog" aria-expanded={infoOrganizationId === organization.id}>
        <Avatar url={organization.logoUrl} name={organization.name} className="workspace-sidebar__organization-avatar" eager />
        <strong className="workspace-organization-card__name">{organization.name}</strong>
        <span className="organization-card__meta workspace-organization-card__meta" id="workspace-organization-meta">
          {organization.subscription && <PlanBadge plan={organization.subscription.effectivePlan} trial={organization.subscription.phase === 'trial'} />}
          <RoleBadge role={organization.organizationRole ?? organization.role} />
        </span>
      </button>
      <LocationSwitcher compact={compactPoints} onOpen={() => { if (sidebarCollapsed) toggleSidebar() }} points={points} value={requestedLocationId ?? organization.locationId ?? ''} onChange={pointId => { const next = new URLSearchParams(sectionParams); next.set('location', pointId); for (const key of ['request', 'event', 'document', 'changeShift', 'dayOffShift', 'reportAbsence', 'proposeShift', 'staffing']) next.delete(key); navigate({ pathname: location.pathname, search: `?${next}` }) }} />
      <button className="workspace-sidebar__collapse" type="button" onClick={toggleSidebar} aria-label={sidebarCollapsed ? 'Развернуть меню' : 'Свернуть меню'}><CollapseIcon collapsed={sidebarCollapsed} /><span>{sidebarCollapsed ? '' : 'Свернуть меню'}</span></button>
      <nav aria-label="Разделы организации">{navigation.filter(([path]) => !path || path === 'settings' && organization.owner || (modulePermissions[path] ?? []).some(p => canAccess(organization,p))).map(([path, label]) => <NavLink end title={sidebarCollapsed ? label : undefined} to={moduleRoute(user?.id ?? '', organization.id, path, organization.locationId)} key={label}><NavigationIcon section={path} /><span>{label}</span>{path === 'documents' && <DocumentNavBadge organizationId={organization.id} />}</NavLink>)}</nav>
      <div className="workspace-sidebar__footer"><NavLink className="workspace-sidebar__back" title={sidebarCollapsed ? 'Все организации' : undefined} to="/app"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m10 6-6 6 6 6M4 12h16" /></svg><span>Все организации</span></NavLink><Link className="workspace-sidebar__guide" to="/guide" title="Справочник" aria-label="Справочник"><GuideIcon name="book" /><span>Справочник</span></Link></div>
    </aside>
    <main className="workspace-content" key={currentSegment ? organization.locationId : organization.id}>
      {currentSegment && <div className="workspace-location-banner" data-tone={locationTone(organization.locationId ?? '', organization.location?.color)}>
        <span className="workspace-location-banner__organization" title={organization.name}>{organization.name}</span>
        <NavigationIcon section="location" />
        <span className="workspace-location-banner__label">Рабочая точка:</span>
        <strong title={organization.location?.name}>{organization.location?.name}</strong>
        {locationAddress && <span className="workspace-location-banner__address" title={locationAddress}>{locationAddress}</span>}
      </div>}
      {query.isPlaceholderData ? <section className="route-loading" role="status">Переключаем точку…</section> : <Routes>
        <Route index element={module(<OrganizationDashboard organization={organization} />)} />
        <Route path="employees" element={module(<OrganizationMembers organization={organization} />)} />
        <Route path="schedule" element={module(<>{!canAccess(organization,'schedule.view') && !canAccess(organization,'schedule.own') && !canAccess(organization,'coverage.view') ? <Navigate to={organizationPath + (canAccess(organization,'statistics.own') ? '/schedule/work-time' : '/schedule/statistics') + location.search} replace/> : <SchedulePage key="calendar" organization={organization}/>}</>)} />
        <Route path="schedule/demand" element={module(<PlanFeatureBoundary organization={organization} feature="planning"><DemandPage organization={organization} /></PlanFeatureBoundary>)} />
        <Route path="schedule/drafts" element={module(<PlanFeatureBoundary organization={organization} feature="planning"><DraftPage organization={organization} /></PlanFeatureBoundary>)} />
        <Route path="schedule/drafts/:draftId" element={module(<DraftPage organization={organization} />)} />
        <Route path="schedule/history" element={!canAccess(organization, 'schedule.history') ? <Navigate to={`/app/organizations/${organization.id}/schedule`} replace /> : module(<SchedulePage key="history" organization={organization} historyMode />)} />
        <Route path="schedule/timesheet" element={module(<TimesheetPage organization={organization} />)} />
        <Route path="schedule/statistics" element={module(<StatisticsPage organization={organization} />)} />
        <Route path="schedule/work-time" element={module(<MyWorkTimePage organization={organization} />)} />
        <Route path="requests" element={module(<RequestsPage organization={organization} />)} />
        <Route path="settings" element={module(<OrganizationSettings organization={organization} />)} />
        <Route path="events" element={module(<EventsPage organization={organization} />)} />
        <Route path="documents" element={module(<DocumentsPage organization={organization} />)} />
        <Route path="*" element={<ModuleNotFound organizationPath={organizationPath} />} />
      </Routes>}
    <AvailabilityWorkspace organization={organization} /><SelfExitWorkspace organization={organization} /></main>
  </div></div>{infoOrganizationId === organization.id && <AnimatedOverlay variant="modal" onClose={() => setInfoOrganizationId(null)}>{close => <OrganizationInfoDialog key={organization.id} organization={organization} onClose={close} />}</AnimatedOverlay>}</MemberProfileProvider></TimeCorrectionProvider></SubscriptionProvider></LocationColorsContext.Provider>
}
