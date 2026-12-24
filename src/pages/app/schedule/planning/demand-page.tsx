import ScheduleSkeleton from '../shared/schedule-skeleton.tsx'
import { ActionIcon } from './planning-icon.tsx'
import { DemandOverview, DemandTeam, PeakWindow } from './demand-overview.tsx'
import AsyncPanel from '../../../../component/ui/async-panel.tsx'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../../app/auth/auth-context.tsx'
import { useFormSafety } from '../../../../app/forms/use-form-safety.ts'
import { canAccess } from '../../../../app/access/catalog.ts'
import { useDemand, useTeamSettings } from '../../../../app/schedule/planning/team-planning.ts'
import { useSchedulePlanning } from '../../../../app/schedule/planning/planning.ts'
import { displayDate, zonedDateAndTime } from '../../../../app/schedule/date-utils.ts'
import { buildDemandCycle, peakDemand, demandOnDate, monthDates, weekDates } from '../../../../app/schedule/planning/planning-presentation.ts'
import { invalidateOrganizationWork } from '../../../../app/live-query.ts'
import type { OrganizationSummary } from '../../../../app/organizations/types.ts'
import type { DemandData, DemandInterval } from '../../../../app/schedule/planning/team-planning-types.ts'
import { TimeInput } from '../../../../component/ui/date-picker/date-picker.tsx'
import Select from '../../../../component/ui/select/select.tsx'
import { useToast } from '../../../../component/ui/toast/toast-context.ts'
import PlanningMonthCalendar from '../../shared/planning-month-calendar.tsx'
import ScheduleSectionHeader from '../shared/schedule-section-header.tsx'
import AnimatedOverlay from '../../../../component/ui/modal/animated-overlay.tsx'
import DocumentDialog from '../../../../component/ui/modal/document-dialog.tsx'
import './team-planning.scss'
const weekdays=['Пн','Вт','Ср','Чт','Пт','Сб','Вс']
type Plan = DemandInterval[] | null
export default function DemandPage({organization}:{organization:OrganizationSummary}) {
  const allowed=canAccess(organization,'coverage.view')
  const settings=useTeamSettings(organization.id,allowed),query=useDemand(organization.id,allowed)
  const planning=useSchedulePlanning(organization.id,undefined,allowed && settings.data?.coverageEnabled!==false)
  return <section className="team-planning demand-page"><ScheduleSectionHeader organization={organization} title="Потребность в сотрудниках" description={`Количество сотрудников по должностям и времени · ${organization.location?.name}`}/>
    <AsyncPanel label="Загружаем потребность…" pendingContent={<ScheduleSkeleton view="demand" />} pending={allowed && (query.isLoading || settings.isLoading)} minHeight={400}>{!allowed?<p className="planning-empty">Нет доступа к потребности.</p>:query.isLoading||settings.isLoading?null:query.isError||settings.isError?<p className="form-inline-error" role="alert">Не удалось загрузить потребность. <button onClick={()=>{void query.refetch();void settings.refetch()}}>Повторить</button></p>:!settings.data?.coverageEnabled?<div className="planning-card demand-disabled"><p>Потребность выключена для этой точки.</p>{canAccess(organization,'schedule.settings')&&<Link className="app-secondary" to={`/app/organizations/${organization.id}/settings?section=schedule&location=${organization.locationId}`}>Включить в настройках</Link>}</div>:<DemandEditor key={organization.locationId} organization={organization} data={query.data!} planning={planning}/>}</AsyncPanel>
  </section>
}
function DemandEditor({organization,data,planning}:{organization:OrganizationSummary;data:DemandData;planning:ReturnType<typeof useSchedulePlanning>}) {
  const {apiRequest}=useAuth(),client=useQueryClient(),toast=useToast()
  const today=zonedDateAndTime(new Date().toISOString(),organization.timezone).date
  const [month,setMonth]=useState(today.slice(0,7)),[dates,setDates]=useState<string[]>([today]),[focus,setFocus]=useState(today)
  const [edits,setEdits]=useState<Record<string,Plan>>({}),[cycle,setCycle]=useState<string[]|null>(null)
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[review,setReview]=useState<'save'|'reset'|'stop'|null>(null)
  const [beforeWeek,setBeforeWeek]=useState<{dates:string[];focus:string}>({dates:[],focus:today})
  const [history,setHistory]=useState(false),[versionId,setVersionId]=useState('')
  const manage=canAccess(organization,'coverage.manage'),positions=planning.data?.positions.filter(p=>p.isActive)??[]
  const readPlan=(date:string):Plan=>Object.hasOwn(edits,date)?edits[date]:demandOnDate(data,date).intervals
  const plan=readPlan(focus),intervals=plan??[],source=demandOnDate(data,focus)
  const currentVersion=[...data.versions].reverse().find(version=>version.effectiveFrom<=focus)
  const repeating=!!currentVersion?.days.some(day=>day!==null)
  const effective=cycle?buildDemandCycle(data,cycle[0],today,edits).effectiveFrom:focus<today?today:focus
  const nextVersion=data.versions.find(version=>version.effectiveFrom>effective)
  const historical=data.versions.find(version=>version.id===versionId)??data.versions.at(-1)
  const mixed=dates.some(date=>JSON.stringify(readPlan(date))!==JSON.stringify(plan))
  const changed=Object.keys(edits).length
  // Saving an untouched template day as an exception would pin it to the old plan.
  const editedDates=dates.filter(date=>Object.hasOwn(edits,date))
  const invalid=dates.some(date=>readPlan(date)?.some(row=>!row.positionId||row.needed<1||row.needed>500))
  const safety = useFormSafety({
    scope: `demand:${organization.id}:${organization.locationId}`,
    value: edits,
    dirty: changed > 0,
    busy,
    onDiscard: () => { setEdits({}); setReview(null) },
  })
  function editRows(next:Plan) {
    setReview(null);setError('')
    const targets=[focus]
    setEdits(current=>({...current,...Object.fromEntries(targets.map(date=>[date,structuredClone(next)]))}))
  }
  function update(index:number,patch:Partial<DemandInterval>) {editRows(intervals.map((row,i)=>i===index?{...row,...patch}:row))}
  function selectDate(date:string) {
    setReview(null);setError('')
    if(cycle){setFocus(date);if(!cycle.includes(date)){const week=weekDates(date);setCycle(week);setDates(week)}return}
    if(!dates.includes(date)&&dates.length>=62){setError('Можно выбрать до 62 дат за один раз.');return}
    const next=dates.includes(date)?dates.filter(day=>day!==date):[...dates,date].sort()
    setDates(next);setFocus(next.includes(date)?date:next[0]??date)
  }
  function selectDates(next:string[]) {setCycle(null);setDates(next);setFocus(next.includes(focus)?focus:next[0]??focus);setReview(null);setError('')}
  function enableCycle(enabled:boolean) {
    setReview(null)
    if(!enabled){
      setCycle(null)
      setDates(beforeWeek.dates)
      setFocus(beforeWeek.focus)
      setMonth(beforeWeek.focus.slice(0,7))
      return
    }
    setBeforeWeek({dates,focus})
    const week=buildDemandCycle(data,focus,today,edits).dates;setCycle(week);setDates(week);setMonth(focus.slice(0,7));setError('')
  }
  async function save() {
    setBusy(true);setError('')
    try {
      const repeat=review==='stop'?{effectiveFrom:effective,days:Array(7).fill(null)}:cycle&&review==='save'?{effectiveFrom:effective,days:buildDemandCycle(data,cycle[0],today,edits).days}:undefined
      const targets=review==='save'&&!repeat?editedDates:dates
      const savedDates=review==='stop'?[]:targets.filter(date=>date>=today).map(date=>({date,intervals:review==='reset'||repeat?null:readPlan(date)}))
      const appliedDates = new Set(repeat && cycle ? cycle : savedDates.map(day => day.date))
      await apiRequest(`/organizations/${organization.id}/schedule/demand/dates`,{method:'PUT',body:{dates:savedDates,...repeat?{repeat}:{}}})
      await invalidateOrganizationWork(client,organization.id)
      toast(review==='stop'?'Повторение остановлено':repeat?'Неделя сохранена и будет повторяться':review==='reset'?'Отдельные планы дат убраны':'Потребность выбранных дат сохранена','success')
      safety.markSaved()
      setEdits(current => Object.fromEntries(Object.entries(current).filter(([date]) => !appliedDates.has(date))))
      setReview(null);if(review==='stop')setCycle(null)
    }catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить потребность.')}
    finally{setBusy(false)}
  }
  return <>
    <div className="demand-workspace demand-workspace--unified">
      <div className="planning-card demand-calendar-card">
        <PlanningMonthCalendar currentMonth={today.slice(0,7)} tools={
          <div className="week-toggle">
            {manage&&<label className="planning-checkbox"><input type="checkbox" checked={!!cycle} disabled={busy} onChange={e=>enableCycle(e.target.checked)}/><span>Повторять эту неделю</span></label>}
          <button type="button" className="plan-icon" title="Сбросить выбор" aria-label="Сбросить выбор" disabled={busy||!dates.length}
            onClick={()=>selectDates([])}><ActionIcon name="reset"/></button>
            {!!data.versions.length&&<button className="plan-icon" title="История повторений" aria-label={'История повторений · '+data.versions.length} onClick={()=>setHistory(true)}><ActionIcon name="history"/></button>}
          </div>
        } dayClassName={date => date === today ? 'staffing-today' : ''} month={month} onMonth={setMonth} selected={dates} onDay={selectDate} label="Даты потребности" content={date=>{
          const value=readPlan(date)
          return <span className={`demand-day-plan${(value===null?' is-unset':value.length?' is-planned':' is-off')+(date===focus&&dates.includes(date)?' is-focused':'')}`}>{value===null?'—':value.length?<PeakWindow rows={value}/>:<><span className="demand-day-plan__full">Выходной</span><span className="demand-day-plan__compact">Вых.</span></>}</span>
        }}/>
        <div className="date-selection">
          {!cycle&&<><button className="app-secondary" disabled={busy} onClick={()=>selectDates(weekDates(focus))}>Неделя</button>
            <button className="app-secondary" disabled={busy} onClick={()=>selectDates(monthDates(month))}>Весь месяц</button></>}
          {changed>0&&<small>Несохранённые дни · {changed}</small>}
        </div>
        <div className="weekly-options">
          {cycle&&<small>Повторять с {displayDate(effective)}</small>}
        {cycle && <div className="staffing-week">{cycle.map((date,index) =>
          <button type="button" className="app-secondary" key={date} disabled={busy} aria-pressed={focus===date} onClick={()=>selectDate(date)}>
            <b>{weekdays[index]}</b>
            <small>{readPlan(date)===null?'—':readPlan(date)?.length?peakDemand(readPlan(date)!):'Вых'}</small>
          </button>)}</div>}
          {repeating&&!cycle&&<div className="date-selection">
            <div><strong>Действует повторение недели</strong><small>С {displayDate(currentVersion!.effectiveFrom)}</small></div>
            {manage&&<>
              <button className="app-secondary app-compact" title="Изменить шаблон недели" aria-label="Изменить шаблон недели" disabled={busy} onClick={()=>enableCycle(true)}><ActionIcon name="edit"/>Изменить</button>
              <button className="app-secondary app-compact" title={'Остановить с '+displayDate(effective)} aria-label={'Остановить с '+displayDate(effective)} disabled={busy} onClick={()=>setReview('stop')}><ActionIcon name="stop"/>Остановить</button>
            </>}
          </div>}
        </div>
      </div>
      {!dates.length&&!review?<div className="planning-card planning-empty">Выберите даты в календаре</div>:<div className="planning-card demand-editor-card">
        <header><div><span className="demand-editor-eyebrow">{cycle?'План дня в повторяющейся неделе':dates.length>1?'План выбранного дня':'План выбранной даты'}</span><h3>{displayDate(focus)}</h3></div><p>{!dates.length?'Выберите даты в календаре.':cycle?'Меняйте этот день; затем нажмите другой день в календаре.':dates.length>1?'Нажимайте даты ниже и задавайте план каждого дня отдельно. Для одинаковых дней есть явное копирование.':source.source==='exception'?'На эту дату сохранён отдельный план.':source.source==='template'?'План повторяется каждую неделю. Здесь можно изменить только эту дату или включить редактирование повторения.':'Потребность на дату пока не задана.'}</p></header>
        {dates.length>1&&!cycle&&<div className="demand-selected-dates" aria-label="Выбранные даты">{dates.map(date=><button key={date} aria-pressed={focus===date} onClick={()=>{setFocus(date);setReview(null)}}>{Number(date.slice(-2))} {new Intl.DateTimeFormat('ru-RU',{month:'short',timeZone:'UTC'}).format(new Date(date+'T12:00Z'))}<small>{readPlan(date)===null?'Не задано':readPlan(date)!.length?`До ${peakDemand(readPlan(date)!)} чел.`:'Выходной'}</small></button>)}</div>}
        {mixed&&!cycle&&<p className="demand-editor-note">На выбранных датах разные планы. Меняется только {displayDate(focus)}. Остальные дни сохранят свой план, включая выходные.</p>}
        {!cycle&&dates.some(date=>date<today)&&<p className="demand-editor-note">Прошедшие даты доступны для просмотра. Чтобы повторять полную неделю с её прежними планами, включите «Повторять эту неделю». Рабочая история останется без изменений.</p>}
        <DemandOverview intervals={intervals} positions={planning.data?.positions ?? []}/>
        <fieldset className="demand-editor-fields"  disabled={!manage||busy||!dates.length||focus<today&&!cycle}>
          <div className="interval-tools"><div className="demand-day-kind" aria-label="План выбранного дня"><button type="button" aria-pressed={!!intervals.length} onClick={()=>{if(!intervals.length)editRows([{positionId:'',startTime:'09:00',endTime:'18:00',endDayOffset:0,needed:1}])}}>Рабочий день</button><button type="button" aria-pressed={plan!==null&&!intervals.length} onClick={()=>editRows([])}>Выходной · сотрудники не нужны</button></div>{manage&&!!dates.length&&(cycle||focus>=today)&&<button className="app-secondary demand-add-interval" disabled={busy||!positions.length||intervals.length>=100} onClick={()=>editRows([...intervals,{positionId:'',startTime:'09:00',endTime:'18:00',endDayOffset:0,needed:1}])} aria-label="Добавить должность и время" title="Добавить должность и время"><ActionIcon name="add"/>Добавить интервал</button>}</div>
          <div className="demand-intervals">{intervals.map((row,index)=><article className="demand-interval" key={index}>
            <header><strong>Должность и время · {index+1}</strong>{manage&&<button type="button" className="demand-remove" aria-label={`Удалить интервал ${index+1}`} onClick={()=>editRows(intervals.filter((_,i)=>i!==index))}>×</button>}</header>
            <label><span>Должность</span><Select value={row.positionId} required disabled={!manage||busy||!dates.length||focus<today&&!cycle} onChange={e=>update(index,{positionId:e.target.value})}><option value="">Выберите должность</option>{!positions.some(p=>p.id===row.positionId)&&row.positionId&&<option value={row.positionId}>Неактивная должность</option>}{positions.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</Select></label>
            <div className="planning-fields"><label><span>Начало</span><TimeInput value={row.startTime} required onChange={e=>update(index,{startTime:e.target.value})}/></label><label><span>Окончание</span><TimeInput value={row.endTime} required onChange={e=>update(index,{endTime:e.target.value})}/></label></div>
            <label className="planning-checkbox"><input type="checkbox" checked={!!row.endDayOffset} onChange={e=>update(index,{endDayOffset:e.target.checked?1:0})}/><span>Окончание на следующий день</span></label>
            <label><span>Сотрудников одновременно</span><div className="demand-stepper"><button type="button" aria-label="Уменьшить количество" disabled={row.needed<=1} onClick={()=>update(index,{needed:row.needed-1})}>−</button><input aria-label="Количество сотрудников" type="number" min={1} max={500} value={row.needed} onChange={e=>update(index,{needed:Number(e.target.value)})}/><button type="button" aria-label="Увеличить количество" disabled={row.needed>=500} onClick={()=>update(index,{needed:row.needed+1})}>+</button></div></label>
          </article>)}</div>
          {!intervals.length&&<div className={`demand-empty-plan${plan!==null?' is-off':''}`}><strong>{plan===null?'Потребность не задана':'Сотрудники не нужны'}</strong><p>{plan===null?'Добавьте должность и время или отметьте день выходным.':'На этот день сотрудники по плану не требуются. Добавьте интервал, если планы изменились.'}</p></div>}
        </fieldset>
        {planning.isError&&<p className="form-inline-error">Не удалось загрузить должности. <button onClick={()=>void planning.refetch()}>Повторить</button></p>}
        {error&&<p className="form-inline-error" role="alert">{error}</p>}
        {review?<div className="demand-save-review" role="status"><strong>{review==='stop'?'Остановить повторение':review==='reset'?'Убрать отдельные планы дат':cycle?'Сохранить и повторять неделю':`Сохранить изменения · ${editedDates.length}`}</strong><p>{review==='stop'?`С ${displayDate(effective)} недельный план будет не задан. Отдельные планы дат сохранятся.`:review==='reset'?'На выбранных датах снова будет действовать повторение. Если его нет, потребность будет не задана.':cycle?`План каждого дня недели будет повторяться с ${displayDate(effective)}. Отдельные планы выбранной недели станут частью повторения. Другие отдельные даты сохранятся.`:`${editedDates.length>4?'Изменено дат: '+editedDates.length:editedDates.map(displayDate).join('; ')}. Остальные даты не изменятся.`}</p>{(cycle||review==='stop')&&nextVersion&&<p>С {displayDate(nextVersion.effectiveFrom)} уже запланирована следующая редакция. Она сохранится.</p>}<footer><button className="app-secondary" disabled={busy} onClick={()=>setReview(null)}>Назад</button><button className="app-primary" disabled={busy} onClick={()=>void save()}>{busy?'Сохраняем…':'Подтвердить'}</button></footer></div>:manage&&<footer className="plan-actions">{dates.length>1&&<button className="plan-icon" disabled={busy||plan===null||(!cycle&&dates.some(date=>date<today))||intervals.some(row=>!row.positionId)} onClick={()=>{setEdits(current=>({...current,...Object.fromEntries(dates.map(date=>[date,structuredClone(plan)]))}));setReview(null)}} aria-label="Применить план этого дня ко всем выбранным датам" title="Применить план этого дня ко всем выбранным датам"><ActionIcon name="copy"/></button>}{!cycle&&dates.some(date=>data.exceptions.some(value=>value.date===date))&&<button className="plan-icon" disabled={busy||dates.some(date=>date<today)} onClick={()=>setReview('reset')} aria-label="Убрать отдельный план дат" title="Убрать отдельный план дат"><ActionIcon name="reset"/></button>}<button className="app-primary" disabled={busy||!dates.length||invalid||(!cycle&&!editedDates.length)||(!cycle&&editedDates.some(date=>date<today))} onClick={()=>setReview('save')} aria-label={cycle?'Сохранить и повторять неделю':'Сохранить выбранные даты'}><ActionIcon name="save"/>{cycle?'Сохранить неделю':'Сохранить'}</button></footer>}
        {!!dates.length&&canAccess(organization, 'schedule.view') && <DemandTeam key={focus} organizationId={organization.id} date={focus} off={plan!==null&&!plan.length}/>}
      </div>}
    </div>
    {history&&<AnimatedOverlay variant="modal" onClose={()=>setHistory(false)}>{close=><DocumentDialog className="planning-dialog demand-history-dialog" eyebrow="Потребность" title="История повторений" onClose={close}><div className="team-planning planning-dialog-form"><p>Просмотр сохранённых редакций. Текущий план и несохранённые правки не меняются.</p><label><span>Редакция</span><Select value={historical?.id??''} onChange={e=>setVersionId(e.target.value)}>{[...data.versions].reverse().map((v,index)=><option key={v.id} value={v.id}>Редакция {data.versions.length-index} · с {displayDate(v.effectiveFrom)}</option>)}</Select></label><div className="demand-history-days">{historical?.days.map((day,index)=><section key={index}><strong>{weekdays[index]}</strong>{day===null?<span>Не задано</span>:!day.length?<span>Сотрудники не нужны</span>:day.map((row,i)=><p key={i}>{positions.find(p=>p.id===row.positionId)?.name??'Неактивная должность'} · {row.startTime}–{row.endTime}{row.endDayOffset?' (+1 день)':''} · нужно {row.needed}</p>)}</section>)}</div><footer><button className="app-primary" onClick={close}>Вернуться к текущему плану</button></footer></div></DocumentDialog>}</AnimatedOverlay>}
  </>
}
