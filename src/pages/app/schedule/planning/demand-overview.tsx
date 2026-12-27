import PlanningIcon from './planning-icon.tsx'
import { useSchedule } from '../../../../app/schedule/queries.ts'
import { addDays, shiftTimeRange, shiftsByDate } from '../../../../app/schedule/date-utils.ts'
import { demandSegments } from '../../../../app/schedule/planning/planning-presentation.ts'
import type { DemandInterval } from '../../../../app/schedule/planning/team-planning-types.ts'
import MemberAvatar from '../../../../component/ui/member-avatar.tsx'

const clock = (minutes: number) => [Math.floor(minutes / 60) % 24, minutes % 60]
  .map(value => String(value).padStart(2, '0')).join(':') + (minutes >= 1440 ? ' (+1)' : '')

export function DemandOverview({ intervals, positions }: {
  intervals: DemandInterval[]
  positions: { id: string; name: string }[]
}) {
  const segments = demandSegments(intervals)
  if (!segments.length) return null
  return <section className="staffing-overview">
    <h3>Сколько нужно одновременно</h3>
    <p>Сумма по должностям для смен, начинающихся в этот день.</p>
    {segments.map(segment => <article key={segment.start}>
      <strong>{clock(segment.start)}–{clock(segment.end)}</strong>
      <b>{segment.total} чел.</b>
      <span>{segment.positions.map(row => (positions.find(p => p.id === row.positionId)?.name
        ?? 'Без должности') + ' × ' + row.needed).join(' · ') || 'Перерыв'}</span>
    </article>)}
  </section>
}

export function DemandTeam({ organizationId, date, off }: { organizationId: string; date: string; off: boolean }) {
  const query = useSchedule(organizationId, date, addDays(date, 1))
  if (query.isPending || query.isPlaceholderData) return <p role="status">Загружаем смены…</p>
  if (query.isError) return <button className="app-secondary" onClick={() => void query.refetch()}>Повторить загрузку смен</button>
  const { timezone, shifts } = query.data
  const items = shiftsByDate(shifts.filter(shift => shift.status !== 'CANCELLED'), [date], timezone).get(date) ?? []
  if (!items.length) return null
  return <section className="staffing-overview">
    <h3>Смены в рабочем расписании · {items.length}</h3>
    {off && !!items.length && <p role="status">На выходной назначены смены. Изменение потребности их не отменяет.</p>}
    <div className="staffing-team">{items.map(shift => <div key={shift.id} className="staffing-person">
      <MemberAvatar memberId={shift.memberId} name={shift.memberName} url={shift.memberAvatarUrl} className="app-avatar" />
      <div><strong>{shift.memberName}</strong><small>{shift.positionName ?? 'Без должности'}</small>
        <b>{shiftTimeRange(shift.scheduledStartAt, shift.scheduledEndAt, timezone, date)}</b></div>
    </div>)}</div>
  </section>
}


export function PeakWindow({ rows }: { rows: DemandInterval[] }) {
  const segments = demandSegments(rows)
  const peak = segments.reduce((best, item) => item.total > best.total ? item : best, segments[0])
  if (!peak) return <>—</>
  return <span className="peak-window">
    <strong><PlanningIcon name="people"/>{peak.total}</strong>
    <span>{clock(peak.start)}–{clock(peak.end)}</span>
  </span>
}
