import type { OpeningHours } from './organization-profile.ts'
export type { OpeningHours, LocationColor } from './organization-profile.ts'

export const weekDayNames = ['Понедельник','Вторник','Среда','Четверг','Пятница','Суббота','Воскресенье'] as const
export const weekDays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const

export const locationColors = ['teal', 'cyan', 'rose', 'clay'] as const
export type CustomLocationColor = `#${string}`
export function isCustomLocationColor(value: unknown): value is CustomLocationColor {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

export function emptyOpeningHours():OpeningHours{return weekDays.map((_,day)=>({day,status:'UNSET'}))}
export function hoursLabel(day:OpeningHours[number]){
  if(day.status==='UNSET')return 'Не заданы'
  if(day.status==='CLOSED')return 'Выходной'
  if(day.status==='ALL_DAY')return 'Круглосуточно'
  return `${day.start} — ${day.end}${day.end<day.start?' (+1 день)':''}${day.breakStart&&day.breakEnd?`, перерыв ${day.breakStart} — ${day.breakEnd}`:''}`
}

export function openingHoursConfirmationFrom(error:unknown):string|undefined{
 const failure=error as {code?:string;errors?:{openingHoursConfirmation?:unknown}}|null
 if(failure?.code!=='OPENING_HOURS_WARNING')return
 const token=failure.errors?.openingHoursConfirmation
 return typeof token==='string'&&/^[a-f0-9]{64}$/.test(token)?token:undefined
}
