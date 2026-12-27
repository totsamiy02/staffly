import MonthPicker from '../../../component/ui/month-picker/month-picker.tsx'
import ActionSurface from '../../../component/ui/action-surface.tsx'
import type { ReactNode } from 'react'
import { calendarRange, displayDate, formatMonth, moveMonth } from '../../../app/schedule/date-utils.ts'
import './planning-month-calendar.scss'
type Props = { currentMonth?: string; tools?: ReactNode; month: string; onMonth: (month: string) => void; selected?: string[]; min?: string; max?: string; onDay: (date: string) => void; content?: (date: string) => ReactNode; label?: string; dayClassName?: (date: string) => string; dayDescription?: (date: string) => string }
export default function PlanningMonthCalendar({ currentMonth, tools, month, onMonth, selected = [], min, max, onDay, content, label = 'Календарь', dayClassName, dayDescription }: Props) {
  return <section className="planning-month" aria-label={label}>
    <header className={tools ? 'month-with-tools' : undefined}>{currentMonth
      ? <MonthPicker value={month} currentMonth={currentMonth} onChange={onMonth} min={min?.slice(0,7)} max={max?.slice(0,7)}/>
      : <><button type="button" aria-label="Предыдущий месяц" disabled={!!min && moveMonth(month,-1) < min.slice(0,7)} onClick={() => onMonth(moveMonth(month,-1))}>‹</button><strong>{formatMonth(month)}</strong><button type="button" aria-label="Следующий месяц" disabled={!!max && moveMonth(month,1) > max.slice(0,7)} onClick={() => onMonth(moveMonth(month,1))}>›</button></>}{tools}</header>
    <div className="planning-month__grid" role="group" aria-label={formatMonth(month)}>
      {['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(day => <span className="planning-month__weekday" key={day}>{day}</span>)}
      {calendarRange(month, true).days.map(date => <ActionSurface type="button" key={date} className={`${!date.startsWith(month)?'is-outside':''}${selected.includes(date)?' is-selected':''} ${dayClassName?.(date) ?? ''}`} disabled={!!min && date < min || !!max && date > max} aria-pressed={selected.includes(date)} aria-label={`${displayDate(date)}${dayDescription?.(date) ? ` · ${dayDescription(date)}` : ''}`} onClick={() => onDay(date)}><span className="planning-month__number">{Number(date.slice(-2))}</span>{content?.(date)}</ActionSurface>)}
    </div>
  </section>
}
