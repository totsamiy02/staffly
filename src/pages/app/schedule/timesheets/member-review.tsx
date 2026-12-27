import { useMemo, useState } from 'react'
import { calendarRange, displayDate, formatDuration, zonedDateAndTime } from '../../../../app/schedule/date-utils.ts'
import type { OrganizationSummary } from '../../../../app/organizations/types.ts'
import { absenceNames, type TimesheetMember, type TimesheetData, type TimesheetShift } from '../../../../app/schedule/timesheets/types.ts'
import Select from '../../../../component/ui/select/select.tsx'
import TimesheetDay from './timesheet-day.tsx'
import './member-review.scss'

function Identity({member}: {member: TimesheetMember}) {
  const initials = member.name.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('')
  return <span className="sheet-person">
    <span className="app-avatar" aria-hidden="true" data-color={member.id.charCodeAt(0)%5}>{initials}</span>
    <span><strong>{member.name}</strong><small>{member.positions || 'Без должности'}</small>
      {(member.number || member.former) && <small>{member.number && '№ '+member.number} {member.former && '· Бывший'}</small>}
    </span>
  </span>
}

function cellText(items: TimesheetShift[], zone: string) {
  if (!items.length) return 'Нет смены'
  if (items.length > 1) return 'Смен: '+items.length
  const s = items[0]
  if (s.attendance === 'NO_SHOW') return 'Не вышел'
  const start = zonedDateAndTime(s.actualStart || s.scheduledStart,zone)
  const end = zonedDateAndTime(s.actualEnd || s.scheduledEnd,zone)
  return start.time+'–'+end.time+(end.date!==start.date?' +1':'')
}

export default function MemberReview({organization,data,busy,onConfirm,onReady}: {
  organization: OrganizationSummary
  data: TimesheetData
  busy: boolean
  onReady: ()=>void
  onConfirm: (id:string, next:()=>void)=>void
}) {
  const {members, shifts, absences, timezone, month}=data.snapshot
  const [selected,select]=useState('')
  const [search,setSearch]=useState('')
  const [filter,setFilter]=useState('all')
  const [expanded,setExpanded]=useState(false)
  const [date,setDate]=useState('')
  const pending = members.filter(m=>m.unconfirmedShifts)
  const initial = pending[0] ?? members[0]
  const member = members.find(m=>m.id===selected) ?? initial
  const differences = useMemo(()=>new Set(shifts.filter(s=>s.attendance!=='UNCONFIRMED' && (s.actualMinutes!==s.plannedMinutes || s.actualStart!==s.scheduledStart || s.actualEnd!==s.scheduledEnd)).map(s=>s.memberId)),[shifts])
  if (!member) return <div className="sheet-blank"><strong>Нет данных за месяц</strong><span>В этой точке нет сотрудников для сверки. Выберите другой месяц или точку.</span></div>
  const visible = members.filter(m=>{
    if (filter==='pending' && !m.unconfirmedShifts || filter==='different' && !differences.has(m.id)) return false
    const text = [m.name,m.number,m.positions].join(' ').toLowerCase()
    return search.trim().toLowerCase().split(/\s+/).every(word=>text.includes(word))
  })
  const personal = shifts.filter(s=>s.memberId===member.id)
  const away = absences.filter(a=>a.memberId===member.id)
  const unconfirmed = personal.filter(s=>s.attendance==='UNCONFIRMED')
  const blocked = unconfirmed.filter(s=>s.actualStart || s.actualEnd || Date.parse(s.scheduledEnd)>Date.now())
  const next = pending.find(m=>m.id!==member.id)
  function pick(id:string) {
    select(id)
    setDate('')
    setExpanded(false)
  }
  function advance() {
    if(next) pick(next.id)
    else pick(member.id)
    setSearch('')
    setFilter('all')
    requestAnimationFrame(()=>document.querySelector('.sheet-directory [aria-pressed=true]')?.scrollIntoView({block:'nearest'}))
  }
  return <div className="member-review">
    <section className="sheet-directory">
      <header><h2>Сотрудники · {visible.length}</h2><button className="app-secondary" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'Скрыть':'Выбрать'}</button></header>
      <div className={expanded?'is-open':''}>
        <input type="search" className="staffly-control" aria-label="Поиск сотрудника" placeholder="Имя, номер или должность" value={search}
          onChange={event=>setSearch(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&visible.length===1)pick(visible[0].id)}}/>
        <Select value={filter} aria-label="Статус сверки" onChange={event=>setFilter(event.target.value)}>
          <option value="all">Все сотрудники</option><option value="pending">Осталось сверить</option><option value="different">Есть расхождения</option>
        </Select>
        <div className="sheet-roster">
          {visible.map(m=><button type="button" disabled={busy} key={m.id} aria-pressed={member.id===m.id} onClick={()=>pick(m.id)}>
            <Identity member={m}/>
            <small>{m.unconfirmedShifts?'К сверке · '+m.unconfirmedShifts:!m.workedShifts&&!m.noShows?'Нет смен':differences.has(m.id)?'Подтверждено с изменениями':'✓ Подтверждено'}</small>
          </button>)}
          {!visible.length&&<button onClick={()=>{setSearch('');setFilter('all')}}>Нет совпадений · Сбросить</button>}
        </div>
      </div>
    </section>
    <section className="sheet-personal">
      <header><Identity member={member}/><span className="timesheet-badge">{unconfirmed.length?'На сверке':personal.length?'Подтверждено':'Нет смен'}</span></header>
      <div className="sheet-figures">
        <div>Смены<strong>{personal.length}</strong></div>
        <div>План<strong>{formatDuration(member.plannedMinutes)}</strong></div>
        <div>Подтверждено<strong>{member.confirmedShifts===0?'—':formatDuration(member.actualMinutes)}</strong></div>
        <div>Отсутствия<strong>{member.vacationDays+member.sickDays+member.otherAbsenceDays} дн.</strong></div>
      </div>
      <div className="sheet-days">
        {['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(d=><span key={d}>{d}</span>)}
        {calendarRange(month).days.map(day=>{
          if(!day.startsWith(month)) return <span key={day}/>
          const items=personal.filter(s=>s.date===day)
          const absent=away.find(a=>a.overlapStart<=day && day<=a.overlapEnd)
          const outstanding=items.some(s=>s.attendance==='UNCONFIRMED')
          const description=items.length?cellText(items,timezone):absent?absenceNames[absent.type]??'Отсутствие':'Нет смены'
          const short=items.length?outstanding?'?':formatDuration(items.reduce((sum,s)=>sum+s.actualMinutes,0)):absent?description.slice(0,3):'—'
          return <button key={day} disabled={busy} aria-label={displayDate(day)+' · '+description+(outstanding?' · подтвердите факт':'')}
            data-kind={outstanding||items.length&&absent?'warning':absent?'away':items.length?'shift':'free'}
            onClick={()=>{select(member.id);setDate(day)}}>
            <b>{Number(day.slice(-2))}</b><span>{description}</span><small>{short}</small>
          </button>
        })}
      </div>
      <small>Выберите день для просмотра или изменения. Жёлтым отмечены неподтверждённые смены и пересечения с отсутствиями.</small>
      {away.map(a=><div key={a.id} className="sheet-note">{absenceNames[a.type]??'Отсутствие'} · {displayDate(a.overlapStart)} — {displayDate(a.overlapEnd)}</div>)}
      {!!unconfirmed.length && <div className="sheet-note">Осталось подтвердить: {unconfirmed.length}. {blocked.length?'Уточните неполные отметки или дождитесь окончания смен.':'Подтвердите время по плану или исправьте отдельные дни.'}</div>}
      <footer>
        {!!unconfirmed.length && !blocked.length && data.capabilities.actual && data.capabilities.export && data.period?.status!=='CLOSED' &&
          <button type="button" className="app-primary" disabled={busy} onClick={()=>onConfirm(member.id,advance)}>Подтвердить по плану · {unconfirmed.length}</button>}
        {!pending.length && data.capabilities.export && data.period?.status!=='CLOSED' &&
          <button type="button" className="app-primary" disabled={busy} onClick={onReady}>К выгрузке</button>}
        {next&&<button className="app-secondary" disabled={busy} onClick={advance}>К следующему</button>}
      </footer>
      {date&&selected===member.id&&<TimesheetDay organization={organization} key={member.id+date} data={data} member={member} date={date} onClose={()=>setDate('')}/>}
    </section>
  </div>
}

