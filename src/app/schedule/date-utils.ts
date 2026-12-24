import { addCalendarDateDays, wallClockToInstant } from '../../shared/date-time.ts'
import type { WorkShift } from './types.ts'

// Reuse ICU formatters across cells and renders; constructing one per shift/day is expensive.
const dateFormatters = new Map<string, Intl.DateTimeFormat>()
function dateFormatter(kind: string, timezone: string, locale: string, options: Intl.DateTimeFormatOptions) {
  const key = `${kind}:${timezone}`
  let formatter = dateFormatters.get(key)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, { ...options, timeZone: timezone })
    if (dateFormatters.size >= 64) dateFormatters.delete(dateFormatters.keys().next().value!)
    dateFormatters.set(key, formatter)
  }
  return formatter
}

export function dateKey(date: Date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
}

export const addDays = addCalendarDateDays

export function monthKeyInZone(date: Date, timezone: string) {
  const parts = dateFormatter('month-key', timezone, 'en-CA', { year: 'numeric', month: '2-digit' }).formatToParts(date)
  const get = (name: string) => parts.find((part) => part.type === name)?.value ?? ''
  return `${get('year')}-${get('month')}`
}

export function calendarRange(month: string, fixedWeeks = false) {
  const [year, number] = month.split('-').map(Number)
  const first = new Date(Date.UTC(year, number - 1, 1))
  const mondayOffset = (first.getUTCDay() + 6) % 7
  first.setUTCDate(first.getUTCDate() - mondayOffset)
  const daysInMonth = new Date(Date.UTC(year, number, 0)).getUTCDate()
  const dayCount = fixedWeeks ? 42 : Math.ceil((mondayOffset + daysInMonth) / 7) * 7
  const last = new Date(first)
  last.setUTCDate(last.getUTCDate() + dayCount)
  return { from: dateKey(first), to: dateKey(last), days: Array.from({ length: dayCount }, (_, index) => addDays(dateKey(first), index)) }
}

export function moveMonth(month: string, amount: number) {
  const [year, number] = month.split('-').map(Number)
  const date = new Date(Date.UTC(year, number - 1 + amount, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

export function formatMonth(month: string) {
  const [year, number] = month.split('-').map(Number)
  const label = dateFormatter('month', 'UTC', 'ru-RU', { month: 'long', year: 'numeric' }).format(new Date(Date.UTC(year, number - 1, 1)))
  return label.charAt(0).toLocaleUpperCase('ru-RU') + label.slice(1)
}

export function formatWeek(start: string, end: string) {
  const last = displayDate(end)
  if (start.slice(0, 7) === end.slice(0, 7)) return `${Number(start.slice(-2))}–${last}`
  const first = displayDate(start)
  return `${start.slice(0, 4) === end.slice(0, 4) ? first.replace(/\s+\d{4}\s+г\.$/, '') : first} — ${last}`
}

export function zonedDateAndTime(value: string | number, timezone: string) {
  const parts = dateFormatter('date-time', timezone, 'en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(value))
  const get = (name: string) => parts.find((part) => part.type === name)?.value ?? ''
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` }
}

export function formatTime(value: string, timezone: string) {
  return dateFormatter('time', timezone, 'ru-RU', { hour: '2-digit', minute: '2-digit' }).format(new Date(value))
}

export function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (!hours) return `${rest} мин`
  return rest ? `${hours} ч ${rest} мин` : `${hours} ч`
}

export function displayDate(value: string) {
  return dateFormatter('date', 'UTC', 'ru-RU', { dateStyle: 'long' }).format(new Date(`${value}T00:00:00Z`))
}

export function shiftState(shift: Pick<WorkShift, 'status' | 'scheduledStartAt' | 'scheduledEndAt' | 'actualStartAt' | 'actualEndAt'>, now = Date.now()) {
  if (shift.status === 'UNASSIGNED') return { key: 'unassigned', label: 'Нужна замена' }
  if (shift.status === 'CANCELLED') return { key: 'cancelled', label: 'Отменена' }
  const start = new Date(shift.actualStartAt ?? shift.scheduledStartAt).getTime()
  const end = new Date(shift.actualEndAt ?? shift.scheduledEndAt).getTime()
  if (now < start) return { key: 'future', label: 'Запланирована' }
  if (now >= end) return { key: 'completed', label: 'Завершена' }
  return { key: 'active', label: 'Идёт сейчас' }
}

export function shiftTimeRange(startAt: string, endAt: string, timezone: string, referenceDate?: string) {
  const start = zonedDateAndTime(startAt, timezone)
  const end = zonedDateAndTime(endAt, timezone)
  const shortDate = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}`
  if (start.date !== end.date || (referenceDate && start.date !== referenceDate)) return `${shortDate(start.date)}, ${start.time} → ${shortDate(end.date)}, ${end.time}`
  return `${start.time}–${end.time}`
}

type ScheduledInterval = Pick<WorkShift, 'scheduledStartAt' | 'scheduledEndAt'>

function occupiedDates(shift: ScheduledInterval, timezone: string) {
  // The end is exclusive. Local midnight can occur twice or be skipped.
  const firstDay = zonedDateAndTime(shift.scheduledStartAt, timezone).date
  const lastDay = zonedDateAndTime(Date.parse(shift.scheduledEndAt) - 1, timezone).date
  return { firstDay, lastDay }
}

export function shiftCoversDate(shift: ScheduledInterval, day: string, timezone: string) {
  const { firstDay, lastDay } = occupiedDates(shift, timezone)
  return day >= firstDay && day <= lastDay
}

/** Convert each shift's timezone boundaries once, then place it in the requested calendar days. */
export function shiftsByDate<T extends ScheduledInterval>(shifts: readonly T[], days: readonly string[], timezone: string) {
  const result = new Map(days.map(day => [day, [] as T[]]))
  if (!days.length) return result
  const sortedDays = [...days].sort(), first = sortedDays[0], last = sortedDays.at(-1)!
  for (const shift of shifts) {
    const { firstDay, lastDay } = occupiedDates(shift, timezone)
    for (let day = firstDay < first ? first : firstDay; day <= last && day <= lastDay; day = addDays(day, 1)) result.get(day)?.push(shift)
  }
  return result
}

// Convert a form's wall-clock value in the point timezone, independently of the browser zone.
export function localDateTimeIso(date: string, time: string, timezone: string) {
  return wallClockToInstant(date, time, timezone).toISOString()
}

export function confirmedDuration(minutes: number, confirmedShifts: number) {
  return confirmedShifts ? formatDuration(minutes) : '—';
}
