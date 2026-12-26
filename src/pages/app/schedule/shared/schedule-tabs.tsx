import ModuleIcon from '../../../../component/ui/module-icon.tsx'
import { useDrafts, useTeamSettings } from '../../../../app/schedule/planning/team-planning.ts'
import { canAccess } from '../../../../app/access/catalog.ts'
import { useSubscription } from '../../../../app/subscriptions/context.ts'
import { LockBadge } from '../../subscriptions/plan-ui.tsx'
import SegmentedNav from '../../../../component/ui/segmented-nav/segmented-nav.tsx'
import { NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import type { OrganizationSummary } from '../../../../app/organizations/types.ts'
import '../schedule.scss'
import '../schedule-redesign.scss'
import './schedule-tabs.scss'

export default function ScheduleTabs({ organization, showTools = true }: { organization: OrganizationSummary; showTools?: boolean }) {
  const subscription = useSubscription()
  const base = `/app/organizations/${organization.id}/schedule`
  const [params] = useSearchParams()
  const timesheetParams = new URLSearchParams()
  if (params.get('month')) timesheetParams.set('month', params.get('month')!)
  if (organization.locationId) timesheetParams.set('location', organization.locationId)
  const timesheetHref = `${base}/timesheet${timesheetParams.size ? `?${timesheetParams}` : ''}`
  const canViewTimesheet = canAccess(organization, 'timesheets.view')
  const canPreviewReport = canAccess(organization, 'reports.preview')
  const timesheetAvailable = canViewTimesheet && subscription.available('timesheets')
    || canPreviewReport && subscription.available('reports')
  return <div className="schedule-navigation"><SegmentedNav className="schedule-module-tabs" label="Разделы расписания" continuityKey={`schedule:${organization.id}:${organization.locationId}`}>
    {(canAccess(organization,'schedule.view') || canAccess(organization,'schedule.own') || canAccess(organization,'coverage.view')) && <NavLink end to={`${base}${timesheetParams.size ? `?${timesheetParams}` : ''}`} title="Календарь"><ModuleIcon section="schedule" /><span className="schedule-tab-label">Календарь</span></NavLink>}
    {canAccess(organization,'statistics.own') && <NavLink to={`${base}/work-time${timesheetParams.size ? `?${timesheetParams}` : ''}`} title="Рабочее время"><ModuleIcon section="time" /><span className="schedule-tab-label">Рабочее время</span></NavLink>}
    {canAccess(organization,'statistics.view') && <NavLink to={`${base}/statistics${timesheetParams.size ? `?${timesheetParams}` : ''}`} title="Статистика"><ModuleIcon section="statistics" /><span className="schedule-tab-label">Статистика</span></NavLink>}

    {canAccess(organization,'schedule.history') && <NavLink to={`${base}/history`} title="История смен"><ModuleIcon section="history" /><span className="schedule-tab-label">История смен</span></NavLink>}
    {(canViewTimesheet || canPreviewReport) && (timesheetAvailable
      ? <NavLink to={timesheetHref} title="Табель"><ModuleIcon section="timesheet" /><span className="schedule-tab-label">Табель</span></NavLink>
      : <button type="button" disabled={subscription.pending} onClick={() => subscription.request({ feature: canPreviewReport ? 'reports' : 'timesheets' })} title="Табель"><ModuleIcon section="timesheet" /><span className="schedule-tab-label">Табель</span><LockBadge plan={canPreviewReport ? 'TEAM' : 'BUSINESS'} /></button>)}
    {showTools && <ScheduleTools organization={organization} />}
  </SegmentedNav></div>
}

function ScheduleTools({ organization }: { organization: OrganizationSummary }) {
  // The two discovery reads only matter when permissions alone do not expose this tab.
  const discover = !canAccess(organization, 'drafts.view')
  const drafts = useDrafts(organization.id, discover), settings = useTeamSettings(organization.id, discover), subscription = useSubscription(), navigate = useNavigate()
  const base = `/app/organizations/${organization.id}/schedule`
  const { pathname, search } = useLocation()
  const params = new URLSearchParams()
  if (organization.locationId) params.set('location', organization.locationId)
  const month = new URLSearchParams(search).get('month')
  if (month) params.set('month', month)
  const draftActive = pathname === `${base}/drafts` || pathname.startsWith(`${base}/drafts/`)
  const planning = subscription.available('planning')
  if (!((settings.data?.discussionEnabled || drafts.data?.drafts.length) || canAccess(organization, 'drafts.view') || canAccess(organization, 'coverage.view'))) return null
  return <>
    {((settings.data?.discussionEnabled || !!drafts.data?.drafts.length) || canAccess(organization,'drafts.view')) && <button type="button" aria-pressed={draftActive} className={draftActive ? 'active' : undefined} aria-current={draftActive ? 'page' : undefined} disabled={subscription.pending} onClick={() => planning ? navigate(`${base}/drafts?${params}`) : subscription.request({ feature: 'planning', discussion: true })} title="Согласование графика"><ModuleIcon section="approval" /><span className="schedule-tab-label">Согласование графика</span>{!planning && <LockBadge plan="BUSINESS" />}</button>}
    {canAccess(organization,'coverage.view') && <button type="button" aria-pressed={pathname === `${base}/demand`} className={pathname === `${base}/demand` ? 'active' : undefined} aria-current={pathname === `${base}/demand` ? 'page' : undefined} disabled={subscription.pending} onClick={() => planning ? navigate(`${base}/demand?${params}`) : subscription.request({ feature: 'planning' })} title="Потребность"><ModuleIcon section="employees" /><span className="schedule-tab-label">Потребность</span>{!planning && <LockBadge plan="BUSINESS" />}</button>}
  </>
}
