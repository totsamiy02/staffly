import { plans } from '../../../app/subscriptions/plans.ts'
import { isSidebarCollapsed } from '../../../app/workspace/sidebar.ts'
import RequestsRoute from '../requests/requests-route.tsx'
import Skeleton from '../../../component/ui/skeleton.tsx'
import { PageSkeleton } from '../../../component/ui/skeleton.tsx'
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
import { locationAccent } from '../../../app/organizations/format.ts'
import { useAuth } from '../../../app/auth/auth-context.tsx'
import LocationSwitcher from '../../../component/ui/location-switcher/location-switcher.tsx'
import { Navigate, Link, NavLink, Route, Routes, useLocation, useParams, useNavigate, useNavigationType } from 'react-router-dom'
import { lazy, memo, Suspense, useMemo, useState, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import type { OrganizationSummary } from '../../../app/organizations/types.ts'
import type { useOrganization, useLocations } from '../../../app/organizations/queries.ts'
import AppTopbar from '../topbar/app-topbar.tsx'
import ModuleErrorBoundary from './module-error-boundary.tsx'
import GuideIcon from '../../guide/guide-icon.tsx'
import Avatar from '../../../component/ui/avatar/avatar.tsx'
import RoleBadge from '../../../component/ui/role-badge/role-badge.tsx'
import OrganizationInfoDialog from '../organizations/organization-info-dialog.tsx'
import AnimatedOverlay from '../../../component/ui/modal/animated-overlay.tsx'
import { useDocuments } from '../../../app/documents/queries.ts'
import '../app.scss'
import DocumentActionsMenu from '../documents/document-actions-menu.tsx'
import { useFloatingMessages } from '../../../component/ui/toast/toast-context.ts'
import { useHasOpenDialogs } from '../../../component/ui/modal/dialog-focus.ts'
import './workspace-mobile.scss'
import RequestErrorMessage from '../../../component/ui/request-error-message.tsx'

const AvailabilityWorkspace = lazy(() => import('../schedule/availability/availability-workspace.tsx'))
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
const EventsPage = lazy(() => import('../events/events-page.tsx'))

const modulePermissions:Record<string,Permission[]> = {employees:['members.view'],schedule:['timesheets.view','coverage.view','drafts.view','schedule.own','schedule.view','statistics.own','statistics.view','reports.preview','reports.export'],requests:['offers.accept','offers.approve','offers.transfer','offers.swap','vacations.view','vacations.collect','requests.own','requests.view','staffing.respond','staffing.create'],documents:['documents.view'],events:['events.view','events.create','events.edit','events.cancel'],settings:['members.positions','members.assign','coverage.manage','organization.edit','schedule.settings','schedule.templates','positions.manage','offers.settings','locations.edit','locations.create','requestTypes.manage']}
const navigation = [
  ['', 'Главная'], ['employees', 'Сотрудники'], ['schedule', 'Расписание'], ['requests', 'Заявки'], ['events', 'События'], ['documents', 'Документы'], ['settings', 'Настройки'],
] as const

const mobilePrimary = new Set(['', 'schedule', 'requests'])
const workspaceMode = () => window.innerWidth < 768 ? 'mobile' : window.innerWidth < 1200 ? 'rail' : 'desktop'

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

export default function OrganizationLayout({ query, locations }: {
  query: ReturnType<typeof useOrganization>
  locations: ReturnType<typeof useLocations>
}) {
  const { organizationId } = useParams()
  const location = useLocation()
  const navigationType = useNavigationType(), previousPath = useRef(location.pathname)
  useLayoutEffect(() => { if (previousPath.current !== location.pathname && navigationType !== 'POP') window.scrollTo({ top: 0, behavior: 'instant' }); previousPath.current = location.pathname }, [location.pathname, navigationType])
  const locationColors = useMemo(() => new Map(locations.data?.locations.map(point => [point.id, point.color])), [locations.data])
  const { user, locationId: requestedLocationId } = useAuth()
  const navigate = useNavigate()
  const selectedId = query.data?.organization.locationId
  useEffect(() => { if (user && organizationId) rememberModuleRoute(user.id, organizationId, location.pathname.split('/')[4] ?? '', location.search) }, [user, organizationId, location.pathname, location.search])
  useEffect(() => {
    if (selectedId) writeTabValue(`staffly:location:${user?.id}:${organizationId}`, selectedId)
  }, [selectedId, user?.id, organizationId])
  const [compactPoints, setCompactPoints] = useState(() => window.matchMedia('(max-height:850px)').matches)
  useEffect(() => { const media = window.matchMedia('(max-height:850px)'), update = () => setCompactPoints(media.matches); media.addEventListener('change', update); return () => media.removeEventListener('change', update) }, [])
  const [mode, setMode] = useState(workspaceMode)
  const mobile = mode === 'mobile'
  const rail = mode === 'rail'
  useEffect(() => {
    const update = () => setMode(workspaceMode())
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  const dialogOpen = useHasOpenDialogs()
  const { setNavigationOpen } = useFloatingMessages()
  const [collapsedPreference, setSidebarCollapsed] = useState(isSidebarCollapsed)
  const sidebarCollapsed = rail || collapsedPreference
  const shell = useRef<HTMLDivElement>(null)
  const previousLeft = useRef<number | null>(null)
  useLayoutEffect(() => {
    const main = shell.current?.querySelector('main')
    const sidebar = shell.current?.querySelector('aside')
    const left = previousLeft.current
    previousLeft.current = null
    if (!main || !sidebar || left === null || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // Commit the grid width once. Only move the painted content during the transition.
    const delta = left - main.getBoundingClientRect().left
    if (!delta) return
    const timing = { id: 'sidebar-slide', duration: 230, easing: 'cubic-bezier(.22,.7,.25,1)' }
    main.animate([{ transform: 'translateX(' + delta + 'px)' }, { transform: 'none' }], timing)
    if (!sidebarCollapsed) sidebar.animate([{ clipPath: 'inset(0 ' + -delta + 'px 0 0)' }, { clipPath: 'inset(0)' }], timing)
    for (const item of sidebar.querySelectorAll('nav, .workspace-organization-card, .location-switcher')) {
      item.animate([{ opacity: .65 }, { opacity: 1 }], timing)
    }
  }, [sidebarCollapsed])
  const [infoOrganizationId, setInfoOrganizationId] = useState<string | null>(null)
  useEffect(() => { setInfoOrganizationId(null) }, [organizationId])
  if (query.isLoading) return <PageSkeleton sidebar label="Загружаем организацию…" />
  if (query.isError || !query.data) return <WorkspaceLoadError error={query.error} organizationId={organizationId} retry={() => void query.refetch()} notFound={Boolean(query.error && 'status' in query.error && query.error.status === 404)} />
  const organization = query.data.organization
  const organizationPath = `/app/organizations/${organization.id}`
  // Persisting the server-selected default can change the query key from
  // unscoped to scoped without changing the displayed point.
  const switchingPoint = query.isPlaceholderData && requestedLocationId !== organization.locationId
  const currentSegment = location.pathname.slice(organizationPath.length).split('/').filter(Boolean)[0] ?? ''
  const points = locations.data?.locations ?? (organization.location ? [organization.location] : [])
  const selectablePoints = points.map(point => ({
    ...point,
    address: point.kind === 'REMOTE' ? 'Удалённая точка' : [point.city, point.address].filter(Boolean).join(', '),
  }))
  function toggleSidebar() {
    const main = shell.current?.querySelector('main')
    previousLeft.current = main?.getBoundingClientRect().left ?? null
    main?.getAnimations().filter(animation => animation.id === 'sidebar-slide').forEach(animation => animation.cancel())
    setSidebarCollapsed((value) => {
      try { window.localStorage.setItem('staffly:sidebar-collapsed', String(!value)) } catch { /* Keep the current preference in memory. */ }
      return !value
    })
  }
  const visibleNavigation = navigation.filter(([path]) => !path || path === 'settings' && organization.owner || (modulePermissions[path] ?? []).some(p => canAccess(organization, p)))
  const renderLinks = (items: typeof visibleNavigation) => items.map(([path, label]) => {
    const target = moduleRoute(user?.id ?? '', organization.id, path, organization.locationId)
    const content = <><NavigationIcon section={path} /><span>{label}</span>{path === 'documents' && <DocumentNavBadge organizationId={organization.id} />}</>
    return mobile
      ? <Link to={target} key={label} aria-current={currentSegment === path ? 'page' : undefined}>{content}</Link>
      : <NavLink end={path !== 'schedule'} to={target} key={label} aria-label={sidebarCollapsed ? label : undefined} title={sidebarCollapsed ? label : undefined}>{content}</NavLink>
  })
  const footerLinks = <>
    <NavLink end className="workspace-sidebar__back" title={sidebarCollapsed ? 'Все организации' : undefined} to="/app">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m10 6-6 6 6 6M4 12h16" /></svg><span>Все организации</span>
    </NavLink>
    <Link className="workspace-sidebar__guide" to="/guide" title="Справочник" aria-label="Справочник"><GuideIcon name="book" /><span>Справочник</span></Link>
  </>
  const moreLinks = visibleNavigation.filter(([path]) => !mobilePrimary.has(path))
  function selectLocation(pointId: string) {
    const next = new URLSearchParams(location.search)
    next.set('location', pointId)
    for (const key of ['request', 'event', 'document', 'changeShift', 'dayOffShift', 'reportAbsence', 'proposeShift', 'staffing']) next.delete(key)
    navigate({ pathname: location.pathname, search: `?${next}` })
  }

  const locationControl = <LocationSwitcher variant={mobile || rail ? 'workspace' : undefined}
        compact={compactPoints} onOpen={() => { if (mode === 'desktop' && sidebarCollapsed) toggleSidebar() }}
        points={selectablePoints} value={requestedLocationId ?? organization.locationId ?? ''} onChange={selectLocation} />
  return <LocationColorsContext.Provider value={locationColors}><SubscriptionProvider key={organization.id} organization={organization}><MemberProfileProvider organization={organization}><div className={mobile ? "app-page app-page--mobile-workspace" : "app-page"}><AppTopbar organization={organization} /><div ref={shell} className={`workspace-shell${!mobile && sidebarCollapsed ? ' workspace-shell--collapsed' : ''}`}>
    <aside className="workspace-sidebar" aria-label="Навигация организации">
      <button className="workspace-sidebar__organization workspace-organization-card" type="button" onClick={() => setInfoOrganizationId(organization.id)} aria-label={`Об организации: ${organization.name}`} aria-describedby="workspace-organization-meta" aria-haspopup="dialog" aria-expanded={infoOrganizationId === organization.id}>
        <Avatar url={organization.logoUrl} name={organization.name} className="workspace-sidebar__organization-avatar" eager />
        <strong className="workspace-organization-card__name">{organization.name}</strong>
        <span title={organization.subscription ? plans[organization.subscription.effectivePlan].name : undefined} className="workspace-organization-card__meta" id="workspace-organization-meta">
          {organization.subscription && <PlanBadge plan={organization.subscription.effectivePlan} trial={organization.subscription.phase === 'trial'} />}
          <RoleBadge role={organization.organizationRole ?? organization.role} />
        </span>
      </button>
      {!rail && locationControl}
      {mobile ? <nav className="workspace-mobile-nav" hidden={dialogOpen} aria-label="Разделы организации">
        {renderLinks(visibleNavigation.filter(([path]) => mobilePrimary.has(path)))}
        <DocumentActionsMenu key={currentSegment} label="Ещё" closeOnMouseLeave={false}
          onOpenChange={setNavigationOpen}
          className={`workspace-mobile-more${moreLinks.some(([path]) => currentSegment === path) ? ' is-current' : ''}`}
          trigger={<><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="19" cy="12" r="1.4" /></svg><span>Ещё</span></>}>
          {renderLinks(moreLinks)}
          {footerLinks}
        </DocumentActionsMenu>
      </nav> : <>
        <button className="workspace-sidebar__collapse" type="button" onClick={toggleSidebar} aria-label={sidebarCollapsed ? 'Развернуть меню' : 'Свернуть меню'}>
          <CollapseIcon collapsed={sidebarCollapsed} /><span>Свернуть меню</span>
        </button>
        <nav aria-label="Разделы организации">{renderLinks(visibleNavigation)}</nav>
        <div className="workspace-sidebar__footer">{footerLinks}</div>
      </>}
    </aside>
    {rail && <section className="workspace-rail-context" aria-label="Рабочая организация">
      <strong title={organization.name}>{organization.name}</strong>
      {locationControl}
      <div className="workspace-organization-card__meta">
        {organization.subscription && <PlanBadge plan={organization.subscription.effectivePlan} trial={organization.subscription.phase === 'trial'} />}
        <RoleBadge role={organization.organizationRole ?? organization.role} />
      </div>
    </section>}
    <WorkspaceContent organization={organization} currentSegment={currentSegment} switchingPoint={switchingPoint} />
  </div></div>{infoOrganizationId === organization.id && <AnimatedOverlay variant="modal" onClose={() => setInfoOrganizationId(null)}>{close => <OrganizationInfoDialog key={organization.id} organization={organization} onClose={close} />}</AnimatedOverlay>}</MemberProfileProvider></SubscriptionProvider></LocationColorsContext.Provider>
}

// Sidebar state should not rerender the active calendar, table or open editor.
const WorkspaceContent = memo(function WorkspaceContent({ organization, currentSegment, switchingPoint }: {
  organization: OrganizationSummary
  currentSegment: string
  switchingPoint: boolean
}) {
  const location = useLocation()
  const sectionParams = new URLSearchParams(location.search)
  const organizationPath = `/app/organizations/${organization.id}`
  const locationAddress = organization.location?.kind==='REMOTE'?'Удалённая точка':[organization.location?.city, organization.location?.address].filter(Boolean).join(' · ')
  const allowed = location.pathname.startsWith(organizationPath+'/schedule/drafts') || !currentSegment || currentSegment==='settings' && (organization.owner || sectionParams.get('section') === 'subscription') || (modulePermissions[currentSegment]??[]).some(p=>canAccess(organization,p))
  const module = (content: ReactNode) => !allowed ? <section className="workspace-problem"><h1>Раздел недоступен</h1><p>Владелец может изменить вашу роль и доступ к этой точке.</p><Link className="app-secondary" to={organizationPath}>На главную</Link></section> : <ModuleErrorBoundary key={location.pathname + organization.locationId} organizationPath={organizationPath}><Suspense fallback={<Skeleton label="Загрузка раздела…" variant="page" className="route-loading" />}>{content}</Suspense></ModuleErrorBoundary>
  return (
    <TimeCorrectionProvider key={organization.id + organization.locationId} organization={organization}><main className="workspace-content" key={currentSegment ? organization.locationId : organization.id}>
      {currentSegment && <div className="workspace-location-banner" {...locationAccent(organization.locationId ?? '', organization.location?.color)}>
        <span className="workspace-location-banner__organization" title={organization.name}>{organization.name}</span>
        <NavigationIcon section="location" />
        <span className="workspace-location-banner__label">Рабочая точка:</span>
        <strong title={organization.location?.name}>{organization.location?.name}</strong>
        {locationAddress && <span className="workspace-location-banner__address" title={locationAddress}>{locationAddress}</span>}
      </div>}
      {switchingPoint ? <Skeleton label="Переключаем точку…" variant="page" className="route-loading" /> : <Routes>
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
        <Route path="requests" element={module(<RequestsRoute organization={organization} />)} />
        <Route path="settings" element={module(<OrganizationSettings organization={organization} />)} />
        <Route path="events" element={module(<EventsPage organization={organization} />)} />
        <Route path="documents" element={module(<DocumentsPage organization={organization} />)} />
        <Route path="*" element={<ModuleNotFound organizationPath={organizationPath} />} />
      </Routes>}
    {sectionParams.get('availability') && <Suspense fallback={<Skeleton label="Загружаем доступность…" variant="text" />}>
      <AvailabilityWorkspace organization={organization} />
    </Suspense>}
    <SelfExitWorkspace organization={organization} /></main></TimeCorrectionProvider>
  )
})
