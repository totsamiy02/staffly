import { useCallback,useEffect,useState,type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import DatePicker,{TimeInput} from '../../component/ui/date-picker/date-picker.tsx'
import Select from '../../component/ui/select/select.tsx'
import { AdminIcon } from './admin-elements.tsx'
import { useSearchDraft } from './use-search-draft.ts'
const dateInput=(iso:string|null)=>iso&&Number.isFinite(Date.parse(iso))?new Date(Date.parse(iso)+10800000).toISOString().slice(0,16):''
const dateValue=(local:string)=>local&&/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(local)&&Number.isFinite(Date.parse(local+':00+03:00'))?new Date(local+':00+03:00').toISOString():undefined
const periods:Record<string,string>={'1':'24 часа','7':'7 дней','30':'30 дней','0':'Вся доступная история'}
const jobStates={all:'Все состояния',PENDING:'В очереди',RUNNING:'Выполняется',SCHEDULED:'Запланирована',RETRY:'Ожидает повтора',DONE:'Готово',FAILED:'Ошибка',SKIPPED:'Пропущена',CANCELLED:'Отменена'}
export type Filter={key:string;label:string;defaultValue?:string;options:Record<string,string>}
export default function OperationsToolbar({jobs=false,support=false,placeholder='Код, организация или ID',label='Поиск диагностики',hidePeriod=false,defaultDays='30',filters=[],searchKey='search',pageKey='page',searchHelp}:{jobs?:boolean;support?:boolean;placeholder?:string;label?:string;hidePeriod?:boolean;defaultDays?:string;filters?:Filter[];searchKey?:string;pageKey?:string;searchHelp?:ReactNode}){
 const [params,setParams]=useSearchParams(),term=params.get(searchKey)??'',[search,setSearch,applied]=useSearchDraft(term,searchKey)
 const fromQuery=params.get('from'),toQuery=params.get('to'),[from,setFrom]=useState(()=>dateInput(fromQuery)),[to,setTo]=useState(()=>dateInput(toQuery)),[datesOpen,setDatesOpen]=useState(Boolean(fromQuery||toQuery)),[error,setError]=useState('')
 useEffect(()=>{setFrom(dateInput(fromQuery));setTo(dateInput(toQuery));setDatesOpen(Boolean(fromQuery||toQuery));setError('')},[fromQuery,toQuery])
 const allFilters:Filter[]=[...filters,...(support?[{key:'source',label:'Источник',options:{all:'Все источники',request:'Запросы сайта',client:'Сообщения браузера',email:'Доставка писем',report:'Подготовка отчётов',worker:'Служебные циклы'}},{key:'assignment',label:'Ответственный',options:{all:'Все разборы',unassigned:'Без ответственного',assigned:'С ответственным'}},{key:'level',label:'Диагностика',options:{all:'Все записи',actionable:'Серверные и служебные сбои'}}]:[]),...(jobs?[{key:'kind',label:'Тип задачи',options:{all:'Все задачи',email:'Письма',report:'Выгрузки отчётов'}},{key:'status',label:'Состояние',options:jobStates},{key:'attention',label:'Внимание',options:{all:'Все задачи',yes:'Ошибки и задержки'}}]:[])]
 const [moreFilters,setMoreFilters] = useState(false)
 const secondary = jobs ? ['kind','attention'] : support ? ['assignment','level'] : []
 if(jobs||support){
  allFilters.push({
   key:'order', label:'Порядок', defaultValue:jobs?'priority':'newest',
   options:{
    ...(jobs ? {priority:'Сначала важные', attempts:'Больше попыток'} : {}),
    newest:'Сначала новые', oldest:'Сначала ранние', organization:'По организации',
   },
  })
 }
 const update=useCallback((patch:Record<string,string|null>,replace=false)=>{const next=new URLSearchParams(window.location.search);for(const [key,value]of Object.entries(patch)){if(value)next.set(key,value);else next.delete(key)}next.delete(pageKey);applied(search.trim());if(!(searchKey in patch)){if(search.trim())next.set(searchKey,search.trim());else next.delete(searchKey)}setParams(next,{replace})},[pageKey,applied,search,searchKey,setParams])
 useEffect(()=>{if(search.trim()===term)return;const timer=setTimeout(()=>update({[searchKey]:search.trim()},true),350);return()=>clearTimeout(timer)},[search,term,searchKey,update])
 const reset=()=>{const next=new URLSearchParams(params);for(const key of [searchKey,pageKey,...(searchKey==='search'?['days','from','to','source','kind','status','attention','assignment','level','plan','sort','organizationId','userId']:[]),...allFilters.map(filter=>filter.key)])next.delete(key);setSearch('');applied('');setFrom('');setTo('');setDatesOpen(false);setError('');setParams(next)}
 const applyDates=()=>{const a=dateValue(from),b=dateValue(to);if(from&&!a||to&&!b){setError('Введите дату и время от 00:00 до 23:59.');return}if(a&&b&&Date.parse(a)>Date.parse(b)){setError('Начало интервала должно быть не позже окончания.');return}setError('');setDatesOpen(Boolean(a||b));update({from:a??null,to:b??null})}
 const chips:Array<{key:string;label:string}>=[]
 if(term)chips.push({key:searchKey,label:'Поиск: '+term})
 if(!hidePeriod&&fromQuery)chips.push({key:'from',label:'С: '+new Date(fromQuery).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})+' МСК'})
 if(!hidePeriod&&toQuery)chips.push({key:'to',label:'По: '+new Date(toQuery).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})+' МСК'})
 if(!hidePeriod&&!fromQuery&&!toQuery&&params.has('days')&&params.get('days')!==defaultDays)chips.push({key:'days',label:'Период: '+periods[params.get('days')!]})
 for(const filter of allFilters){const value=params.get(filter.key);if(value&&value!==(filter.defaultValue??'all'))chips.push({key:filter.key,label:filter.label+': '+(filter.options[value]??value)})}
 for(const [key,title]of [['organizationId','Организация'],['userId','Пользователь']])if(searchKey==='search'&&params.get(key))chips.push({key,label:title+': '+params.get(key)})
 return <div className="admin-filter-block"><form className="admin-toolbar admin-ops-toolbar" onSubmit={event=>{event.preventDefault();update({[searchKey]:search.trim()})}}>
  <label className="admin-ops-search"><span className="admin-field-heading">{label}{searchHelp}</span><span className="admin-search"><AdminIcon name="search"/><input type="search" name={searchKey} aria-label={label} maxLength={120} placeholder={placeholder} value={search} onChange={event=>setSearch(event.target.value)}/></span></label>
  {!hidePeriod&&<label className="admin-select"><span>Период</span><Select aria-label="Период" value={datesOpen?'custom':params.get('days')??defaultDays} onChange={event=>{if(event.target.value==='custom'){setDatesOpen(true);return}setDatesOpen(false);setFrom('');setTo('');setError('');update({days:event.target.value,from:null,to:null})}}>{Object.entries(periods).map(([value,title])=><option value={value} key={value}>{title}</option>)}<option value="custom">Точный интервал</option></Select></label>}
  {allFilters.filter(filter=>!secondary.includes(filter.key)||moreFilters).map(filter=><label className="admin-select" key={filter.key}><span>{filter.label}</span><Select aria-label={filter.label} value={params.get(filter.key)??filter.defaultValue??'all'} onChange={event=>update({[filter.key]:event.target.value})}>{Object.entries(filter.options).map(([value,title])=><option value={value} key={value}>{title}</option>)}</Select></label>)}
  {secondary.length>0&&<button type="button" className="admin-extra-filters" aria-expanded={moreFilters}
    onClick={()=>setMoreFilters(value=>!value)}>{moreFilters?'Скрыть фильтры':'Ещё фильтры'}</button>}
  <button className="admin-btn" type="submit">Найти</button>{term&&<button className="admin-text-button" type="button" onClick={()=>{setSearch('');update({[searchKey]:null})}}>Сбросить поиск</button>}
 </form>
 {datesOpen&&!hidePeriod&&<div className="admin-exact-period">{([['С',from,setFrom],['По',to,setTo]] as const).map(([label,value,setValue])=><fieldset key={label}><legend>{label} · МСК</legend><DatePicker aria-label={label+' дата (МСК)'} value={value.slice(0,10)} onChange={event=>setValue(event.target.value?event.target.value+'T'+(value.slice(11)||'00:00'):'')}/><label className="admin-sr-only" htmlFor={'admin-range-'+label}>Время {label.toLowerCase()} (МСК)</label><TimeInput id={'admin-range-'+label} aria-label={label+' время (МСК)'} value={value.slice(11)} disabled={!value} onChange={event=>setValue(value.slice(0,10)+'T'+event.target.value)}/></fieldset>)}<button type="button" className="admin-btn" onClick={applyDates}>Применить интервал</button>{error&&<p role="alert">{error}</p>}</div>}

 {chips.length>0&&<div className="admin-active-filters" aria-label="Активные фильтры">{chips.map(chip=><button type="button" key={chip.key} aria-label={'Убрать фильтр: '+chip.label} onClick={()=>{if(chip.key===searchKey)setSearch('');update({[chip.key]:null})}}>{chip.label}<span aria-hidden="true"> ×</span></button>)}<button type="button" className="admin-text-button" onClick={reset}>Сбросить всё</button></div>}
 </div>
}
