import { canConfigureSchedule } from '../../../app/schedule/planning/access'
import { useFormSafetyContext } from '../../../app/forms/form-safety-context'
import { lazy, useState, useEffect, Suspense } from 'react'
import { useLocation, useNavigate, Navigate } from 'react-router-dom'
import { canAccess } from '../../../app/access/catalog'
import type { OrganizationSummary } from '../../../app/organizations/types'
import { Icon } from '../../components/controls'
import PlanFeatureBoundary from '../../../pages/app/subscriptions/plan-feature-boundary'
import ScheduleTabs from '../../../pages/app/schedule/shared/schedule-tabs'
import TimesheetReports from '../../../pages/app/schedule/timesheets/timesheet-reports'
import { monthKeyInZone } from '../../../app/schedule/date-utils'
import './schedule.css'
const Settings = lazy(() => import('../../../pages/app/schedule/planning/planning-settings'))
const Calendar = lazy(() => import('../../../pages/app/schedule/calendar/schedule-page'))
const Time = lazy(() => import('../../../pages/app/schedule/time/my-work-time-page'))
const Statistics = lazy(() => import('../../../pages/app/schedule/statistics/statistics-page'))
const Timesheet = lazy(() => import('../../../pages/app/schedule/timesheets/timesheet-page'))
const Demand = lazy(() => import('../../../pages/app/schedule/planning/demand-page'))
const Draft = lazy(() => import('../../../pages/app/schedule/planning/draft-page'))
export default function Schedule({ organization: o }: { organization: OrganizationSummary }) {
  const { pathname, search } = useLocation(),
    navigate = useNavigate()
  const base = '/app/organizations/' + o.id + '/schedule'
  const part = pathname.split('/')[5] || ''
  const safety = useFormSafetyContext()
  const titles: Record<string, string> = {
    'work-time': 'Рабочее время',
    statistics: 'Статистика',
    history: 'История смен',
    timesheet: 'Табель',
    drafts: 'Согласование графика',
    demand: 'Потребность',
    settings: 'Настройки расписания',
  }
  const [open, setOpen] = useState(false)
  useEffect(() => {
    setOpen(false)
    document.querySelector('.sc-app')?.closest('.scene')?.scrollTo(0, 0)
  }, [pathname])
  const month = new URLSearchParams(search).get('month')
  const calendar =
    canAccess(o, 'schedule.view') || canAccess(o, 'schedule.own') || canAccess(o, 'coverage.view')
  const first = calendar
    ? ''
    : canAccess(o, 'statistics.own')
      ? 'work-time'
      : canAccess(o, 'statistics.view')
        ? 'statistics'
        : canAccess(o, 'drafts.view')
          ? 'drafts'
          : 'timesheet'
  function content() {
    switch (part) {
      case 'settings':
        return canConfigureSchedule(o) ? (
          <Settings organization={o} />
        ) : (
          <Navigate replace to={base + search} />
        )
      case 'history':
        return canAccess(o, 'schedule.history') ? (
          <Calendar key="history" mobile organization={o} historyMode />
        ) : (
          <Navigate replace to={base + search} />
        )
      case 'work-time':
        return <Time organization={o} />
      case 'statistics':
        return <Statistics organization={o} />
      case 'timesheet':
        return <Timesheet mobile organization={o} />
      case 'demand':
        return (
          <PlanFeatureBoundary organization={o} feature="planning">
            <Demand organization={o} />
          </PlanFeatureBoundary>
        )
      case 'drafts':
        return pathname.split('/')[6] ? (
          <Draft organization={o} />
        ) : (
          <PlanFeatureBoundary organization={o} feature="planning">
            <Draft organization={o} />
          </PlanFeatureBoundary>
        )
      default:
        return first ? (
          <Navigate replace to={base + '/' + first + search} />
        ) : (
          <Calendar key="calendar" mobile organization={o} />
        )
    }
  }
  return (
    <>
      <div className="sc-tools" data-inner={!!part || undefined}>
        {part !== first && (
          <button
            className="sc-back"
            aria-label="Назад"
            onClick={async () => {
              if (await safety.confirm([...safety.guards.values()]))
                navigate(
                  base + (first ? '/' + first : '') + (o.locationId ? '?location=' + o.locationId : ''),
                )
            }}
          >
            <Icon name="back" />
          </button>
        )}
        {part && <strong>{titles[part]}</strong>}
        <button
          className="sc-menu"
          aria-label="Разделы расписания"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Icon name="list" />
        </button>
      </div>
      {open && (
        <div className="sc-links">
          <ScheduleTabs organization={o} />
          {canConfigureSchedule(o) && (
            <button
              className="sc-settings"
              onClick={() => navigate(base + '/settings?section=schedule&location=' + (o.locationId ?? ''))}
            >
              <Icon name="gear" />
              Настройки расписания
            </button>
          )}
          {canAccess(o, 'reports.preview') && (
            <TimesheetReports
              mobile
              onTimesheet={() => navigate(base + '/timesheet' + search)}
              compact
              organization={o}
              month={
                month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month)
                  ? month
                  : monthKeyInZone(new Date(), o.timezone)
              }
            />
          )}
        </div>
      )}
      <Suspense fallback={<p role="status">Загрузка…</p>}>{content()}</Suspense>
    </>
  )
}
