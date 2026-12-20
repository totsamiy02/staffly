import PlanningIcon from './planning-icon.tsx'
import MemberProfileLink from '../../../../component/ui/member-profile-link.tsx'
import MemberAvatar from '../../../../component/ui/member-avatar.tsx'
import ActionSurface from '../../../../component/ui/action-surface.tsx'
import { useMemo, useState } from 'react'
import type { WorkShift } from '../../../../app/schedule/types.ts'
import type { DraftProposal } from '../../../../app/schedule/planning/team-planning-types.ts'
import { calendarRange, displayDate, zonedDateAndTime, shiftsByDate, shiftTimeRange } from '../../../../app/schedule/date-utils.ts'
import PlanningMonthCalendar from '../../shared/planning-month-calendar.tsx'
const labels = { KEEP: 'Без изменений', CREATE: 'Новая смена', UPDATE: 'Изменена', CANCEL: 'Будет отменена' }
type Props = { from: string; to: string; timezone: string; date: string; onDate: (date: string) => void; shifts: WorkShift[]; proposals: DraftProposal[]; manager: boolean; canEdit: boolean; onShift: (shift: WorkShift, proposal?: DraftProposal) => void; onAdd: () => void }
export default function DraftCalendarView({from,to,timezone,date,onDate,shifts,proposals,manager,canEdit,onShift,onAdd}:Props) {
  const today = zonedDateAndTime(new Date().toISOString(),timezone).date
  const [month,setMonth] = useState(date.slice(0,7))
  const byDate = useMemo(() => shiftsByDate(shifts, [...calendarRange(month, true).days, date], timezone), [shifts, month, date, timezone])
  const forDay = (day: string) => byDate.get(day) ?? []
  const byShift = useMemo(() => {
    const index = new Map<string,DraftProposal>()
    for(const proposal of proposals) {
      for(const id of [proposal.proposed.id,proposal.sourceShiftId,proposal.appliedShiftId]) {
        if(id && !index.has(id)) index.set(id,proposal)
      }
    }
    return index
  }, [proposals])
  const selected = [...forDay(date)].sort((a,b) => a.scheduledStartAt.localeCompare(b.scheduledStartAt))
  return <div className="draft-month-workspace">
    <div className="planning-card draft-month-calendar">
      <PlanningMonthCalendar currentMonth={today.slice(0,7)} tools={<div className="date-selection month-selection"><strong>{displayDate(date)}</strong></div>} dayClassName={day=>day===today?'staffing-today':''} label={manager?'Предварительный график команды':'Мои смены на согласовании'} dayDescription={day => forDay(day).map(shift => `${shift.memberName} · ${shiftTimeRange(shift.scheduledStartAt, shift.scheduledEndAt, timezone, day)}`).join(', ')} month={month} onMonth={setMonth} min={from} max={to} selected={[date]} onDay={onDate} content={day=>{
        const items=forDay(day)
        const count = new Set(items.map(item => item.memberId)).size
        const first = items.reduce((start,shift)=>shift.scheduledStartAt<start?shift.scheduledStartAt:start,items[0]?.scheduledStartAt)
        const last = items.reduce((end,shift)=>shift.scheduledEndAt>end?shift.scheduledEndAt:end,items[0]?.scheduledEndAt)
        return <span className="demand-day-plan">{items.length
          ? manager ? <span className="peak-window"><strong><PlanningIcon name="people"/>{count}</strong>
            <span>{shiftTimeRange(first,last,timezone,day)}</span></span> : items.map(item => shiftTimeRange(item.scheduledStartAt,item.scheduledEndAt,timezone,day)).join(', ')
          : '—'}</span>
      }}/>

    </div>
    <section className="planning-card draft-day-detail"><header><div><h2>{displayDate(date)}</h2><p>{manager?'Предварительные смены команды':'Мои предлагаемые смены'} · {selected.length}</p></div>{canEdit&&<button className="app-primary" onClick={onAdd}>Добавить смену</button>}</header>
      <div className="draft-day-detail__list">{selected.length?selected.map(shift=>{
        const proposal=byShift.get(shift.id),kind=proposal?.kind??'KEEP'
        return <ActionSurface aria-label={`Открыть предварительную смену ${shift.memberName}`} className="draft-day-shift" key={shift.id} onClick={()=>onShift(shift,proposal)}>
          {manager&&<MemberAvatar memberId={shift.memberId} name={shift.memberName} url={shift.memberAvatarUrl} className="app-avatar draft-person-avatar"/>}
          <span className="draft-day-shift__copy">{manager&&<MemberProfileLink memberId={shift.memberId}><strong>{shift.memberName}</strong></MemberProfileLink>}<b>{shiftTimeRange(shift.scheduledStartAt,shift.scheduledEndAt,timezone,date)}</b><small>{shift.positionName??'Без должности'}</small><span className={`draft-status draft-shift--${kind.toLowerCase()}`}>{labels[kind]}</span></span>
        </ActionSurface>
      }):<p className="planning-empty">{manager?'На эту дату смен пока нет.':'На этот день вам не назначены смены в предварительном графике.'}</p>}</div>
    </section>
  </div>
}
