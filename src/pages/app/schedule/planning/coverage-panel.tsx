import { useState } from 'react'
import HelpTip from '../../../../component/ui/help-tip/help-tip.tsx'
import Skeleton from '../../../../component/ui/skeleton.tsx'
import { formatTime, zonedDateAndTime } from '../../../../app/schedule/date-utils.ts'
import { coverageLabel } from '../../../../app/schedule/planning/planning-presentation.ts'
import type { CoverageDay } from '../../../../app/schedule/planning/team-planning-types.ts'
import './team-planning.scss'
export function CoverageIndicator({day}:{day?:CoverageDay}) {
  if(!day||day.source==='unconfigured'&&!day.segments.some(s=>s.needed>0)||day.noDemand&&!day.shortageIntervals&&!day.surplusIntervals)return null
  const label=coverageLabel(day)
  const details=day.segments.filter(s=>s.needed>0).slice(0,3).map(s=>`${s.positionName}: ${s.assigned} из ${s.needed}`).join('; ')
  return <span className={`demand-dot ${day.shortageIntervals?'is-short':day.surplusIntervals?'is-extra':'is-covered'}`} title={`${label}${details?`. ${details}`:''}. Нажмите дату для подробностей.`} aria-label={label}/>
}
export default function CoveragePanel({day,timezone,loading,error}:{day?:CoverageDay;timezone:string;loading?:boolean;error?:string}) {
  const [shortOnly,setShortOnly] = useState(false)
  const rows = day?.segments.filter(row => row.needed || row.assigned) ?? []
  const gaps = rows.filter(row => row.shortage)
  const filtered = shortOnly && gaps.length > 0
  const positions = new Map<string,typeof rows>()
  for(const row of filtered?gaps:rows) {
    const group=positions.get(row.positionId)
    if(group) group.push(row)
    else positions.set(row.positionId,[row])
  }
  const clock = (at:string) => formatTime(at,timezone)+(zonedDateAndTime(at,timezone).date!==day?.date?' +1':'')
  return <section className="forecast" aria-label="Потребность выбранного дня">
    <header>
      <strong>Прогноз покрытия</strong>
      <HelpTip label="Как рассчитывается покрытие">Сравниваем число сотрудников в сменах с потребностью каждой должности в это время. Перерывы без точного времени не вычитаются. +1 означает следующий день.</HelpTip>
      {!!gaps.length&&<label className="planning-checkbox"><input type="checkbox" checked={filtered} onChange={event=>setShortOnly(event.target.checked)}/>Только нехватка · {gaps.length}</label>}
    </header>
    {loading?<Skeleton label="Загружаем потребность…" className="planning-empty" />:error?<p className="form-inline-error" role="alert">{error}</p>:!day?<p>Нет данных</p>:<>
      <small>{day.source==='unconfigured'?'Потребность не задана':day.noDemand?'Выходной':day.source==='template'?'По шаблону недели':'Индивидуальный план дня'}</small>
      {!!rows.length&&<div className="forecast-scroll" tabIndex={0} role="region" aria-label="Покрытие по должностям">
        {[...positions].map(([id,slots])=><section className="forecast-role" key={id}>
          <h4>{slots[0].positionName}</h4>
          {slots.map(row=><div className="forecast-slot" key={row.startAt}>
            <span>{clock(row.startAt)}–{clock(row.endAt)}</span>
            <div className="forecast-fill">
              <span>{row.assigned} из {row.needed}</span>
              {!!row.needed&&<progress aria-label="Назначено сотрудников" max={row.needed} value={Math.min(row.assigned,row.needed)}/>}
            </div>
            <span className={row.shortage?'forecast-gap':''}>{row.shortage?'Не хватает '+row.shortage:!row.needed?'Вне плана':row.surplus?'Сверх плана +'+row.surplus:'Хватает'}</span>
          </div>)}
        </section>)}
      </div>}
    </>}
  </section>
}
