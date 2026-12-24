import {AdminPersonnelCard,OrganizationPersonnel} from './personnel.tsx'
import ProfileDisclosure from '../../pages/app/organizations/profile-disclosure.tsx'
import LocationProfileDetails from '../../pages/app/organizations/location-profile-details.tsx'
import { AdminLink as Link } from './admin-link.tsx'
import AdminDisclosure from './admin-disclosure.tsx'
import AdminTable from './admin-table.tsx'
import Avatar from '../../component/ui/avatar/avatar.tsx'
import CopyReference from '../../component/ui/copy-reference.tsx'
import { useParams, useSearchParams } from 'react-router-dom'
import type { AnalyticsMonitor, OrganizationDetails, OrganizationMonitor, OverviewMonitor, OnlineMonitor, PageResult, UserDetails, UsersMonitor } from './contracts.ts'
import { plans } from '../../app/subscriptions/plans.ts'
import { monitoredFeatureLabels, type MonitoredFeature } from '../../shared/monitored-features.ts'
import { businessActions, type BusinessActionMetric } from '../../shared/business-action-metrics.ts'
import OperationsToolbar,{type Filter} from './admin-filters.tsx'
import { word } from './admin-format.ts'
import { Loading,ReadError } from './admin-feedback.tsx'
import EventFeed from './event-feed.tsx'
import { useAdminData } from './admin-data.tsx'
import { AdminHelp, AdminBadge, AdminIcon, Empty, LineChart, Meter, OrganizationTable, PageHead, Pagination, Panel, Range, Stat, bytes, count, date } from './admin-elements.tsx'

import './monitoring.scss'
export { default as OverviewPage } from './overview-page.tsx'
function SearchToolbar({users=false,online=false,industries=[]}:{users?:boolean;online?:boolean;industries?:string[]}){
 const filters:Filter[]=users?[{key:'status',label:'Статус',options:{all:'Любой статус',online:'Онлайн',verified:'Почта подтверждена',pending:'Почта не подтверждена'}}]:[{key:'plan',label:'Тариф',defaultValue:'ALL',options:{ALL:'Любой тариф',...Object.fromEntries(Object.values(plans).map(plan=>[plan.id,plan.name]))}},...(!online?[{key:'sort',label:'Сортировка',defaultValue:'newest',options:{newest:'Сначала новые',online:'Больше всего онлайн'}}]:[])]
 if(!users&&industries.length)filters.push({key:'industry',label:'Сфера деятельности',options:{'':'Все сферы',...Object.fromEntries(industries.map(i=>[i,i]))}})
 return <OperationsToolbar hidePeriod label={users?'Поиск пользователей':'Поиск организаций'} placeholder={users?'Имя, email или ID пользователя':'Название, ID или контакт'} filters={filters}/>
}
function SectionTabs({items}:{items:Array<[string,string]>}){const [params,set]=useSearchParams(),status=params.get('status')??'all';return <div className="admin-tabs" role="group" aria-label="Фильтр организаций">{items.map(([key,label])=><button type="button" key={key} aria-pressed={status===key} onClick={()=>{const next=new URLSearchParams(params);next.set('status',key);next.delete('page');set(next)}}>{label}</button>)}</div>}
export function OrganizationsPage(){
 const [params]=useSearchParams(),dataState=useAdminData<PageResult<OrganizationMonitor>&{industries?:string[]}>('/monitoring/organizations?'+params.toString()),overview=useAdminData<OverviewMonitor>('/monitoring/overview'),{data,error,refresh,readState}=dataState
 if(!data)return <Loading error={error} retry={refresh}/>
 const total=overview.data
 return <><PageHead title="Организации"/><ReadError error={error} retry={refresh} state={readState}/>{!error&&overview.error&&<ReadError state={overview.readState}/>}<div className="admin-stats admin-organization-stats"><Stat label="Всего организаций" value={total?count(total.totals.organizations):'…'} icon="org"/><Stat label="Онлайн сейчас" value={total?count(total.online.organizations):'…'} icon="pulse"/><Stat label="Новые за 30 дней" value={total?count(total.totals.new_organizations):'…'} icon="calendar"/><Stat label="Найдены по условиям" value={count(data.total)} icon="search"/></div><SectionTabs items={[["all","Все организации"],["online","Онлайн"],["attention","Близки к лимитам"]]}/><SearchToolbar industries={data.industries}/><OrganizationTable items={data.items}/><Pagination {...data}/></>
}
function FeatureUsage({ rows, total = 0 }: { rows: Array<{ feature: MonitoredFeature; value: number }>; total?: number }) {
  if (!rows.length) return <Empty>За выбранный период нет данных об использовании функций.</Empty>

  return <ul className="admin-feature-list" role="list">
    {rows.map(({ feature, value }) => (
      <li key={feature}>
        <div className="admin-feature-reading">
          <span>{monitoredFeatureLabels[feature] ?? feature}</span>
          <strong>{count(value)}</strong>
        </div>
        {total > 0 && <div className="admin-meter" aria-hidden="true">
          <i style={{ width: `${Math.min(100, value / total * 100)}%` }} />
        </div>}
      </li>
    ))}
  </ul>
}

function BusinessActionPanel({ metrics }: { metrics: BusinessActionMetric[] }) {
  return <Panel title="Завершённые действия" subtitle="За выбранный период">
    {metrics.length ? <ul className="admin-feature-list admin-business-metrics" role="list">
      {metrics.map(({ action, total, startedAt }) => {
        const metric = businessActions[action]
        const [one, few, many] = metric.units
        return <li key={action}>
          <div className="admin-feature-reading">
            <span>{metric.label}</span>
            <strong>{count(total)} {word(total, one, few, many)}</strong>
          </div>
          <small>Учёт с <time dateTime={startedAt}>{date(startedAt)}</time> · МСК</small>
        </li>
      })}
    </ul> : <Empty>Данные появятся после начала сбора.</Empty>}
  </Panel>
}
export function OrganizationPage(){
 const {id}=useParams(),[params,setParams]=useSearchParams(),days=Number(params.get('days')??30),tab=params.get('tab')??'overview',{data,error,refresh,readState}=useAdminData<OrganizationDetails>(`/monitoring/organizations/${id}?days=${days}`)
 if(!data)return <Loading error={error} retry={refresh}/>
 const org=data,limits=org.subscription.limits,plan=plans[org.subscription.effectivePlan]
 const contactFields = [
   ['Сфера деятельности',org.industry], ['Описание',org.description], ['Рабочая почта',org.contactEmail],
   ['Телефон',org.phone], ['Сайт',org.website], ['Адрес организации',org.address],
 ] as const
 const missing = contactFields.filter(([,value])=>!value)
 const info=<><dl className="admin-info-grid">
   {contactFields.map(([name,value])=>value&&<div key={name}><dt>{name}</dt>
     <dd className={name==='Описание'?'admin-profile-prose':undefined}>{value}</dd></div>)}
   <div><dt>Владелец</dt><dd>{org.ownerId?<Link to={'/admin/users/'+org.ownerId}>{org.ownerName} · Пользователь №{org.ownerPublicId}</Link>:'Нет данных'}</dd></div><div><dt>Тариф</dt><dd>{plan.name}</dd></div><div><dt>Часовой пояс</dt><dd>{org.timezone}</dd></div><div><dt>Последняя активность</dt><dd>{date(org.lastActiveAt,true)}</dd></div><div><dt>ID организации</dt><dd className="admin-mono"><CopyReference value={String(org.publicId)} label="ID организации"/></dd></div></dl>
   {missing.length>0&&<ProfileDisclosure title={'Не заполнено · '+missing.length}>
     <ul>{missing.map(([name])=><li key={name}>{name}</li>)}</ul>
   </ProfileDisclosure>}
 </>
 const resource=<><Meter label="Участники" used={org.members} limit={limits.members}/><Meter label="Точки" used={org.locations} limit={limits.locations}/><Meter label="Хранилище" used={org.storageBytes} limit={limits.storageBytes} format={bytes}/></>
 return <div className="admin-organization-profile"><PageHead title={org.name} subtitle={'Организация №'+org.publicId+' · Создана '+date(org.createdAt)} image={<Avatar url={org.logoUrl} name={org.name} className="admin-mark admin-heading-mark" eager/>} actions={<><AdminBadge tone={org.serviceState==='SUSPENDED'?'amber':'green'}>{org.serviceState==='SUSPENDED'?'Приостановлена':'Действующая'}</AdminBadge><Link className="admin-btn" to={'/admin/organizations/'+org.id+'/service'}>Обслуживание</Link></>}/><ReadError error={error} retry={refresh} state={readState}/><div className="admin-stats"><Stat label="Участники" value={org.members} note={`из ${limits.members} по тарифу`} icon="users"/><Stat label="Точки" value={org.locations} note={`из ${limits.locations} по тарифу`} icon="org"/><Stat label="Хранилище" value={bytes(org.storageBytes)} note={`из ${bytes(limits.storageBytes)}`} icon="disk"/><Stat label="Онлайн сейчас" value={org.online} note={`${org.onlineSessions} ${word(org.onlineSessions,'активный сеанс','активных сеанса','активных сеансов')}`} icon="pulse"/></div><div className="admin-tabs">{[['overview','Обзор'],['personnel','Сотрудники'],['resources','Использование ресурсов'],['subscription','Подписка'],['history','Последние события']].map(([key,label])=><button key={key} type="button" aria-pressed={tab===key} onClick={()=>{const next=new URLSearchParams(params);next.set('tab',key);setParams(next)}}>{label}</button>)}</div><div key={tab} className="admin-tab-content">{tab==='overview'?<div className="admin-grid admin-columns admin-profile-pair"><Panel title="Об организации">{info}<div className="admin-divider"/><h3>Точки организации</h3><div className="admin-point-profiles">{org.pointProfiles.map(point=><ProfileDisclosure key={point.id} title={point.name+(point.archivedAt?' · закрыта':'')}><LocationProfileDetails point={point}/></ProfileDisclosure>)}{org.pointProfilesTotal>org.pointProfiles.length&&<p className="admin-note">Показаны первые {org.pointProfiles.length} из {org.pointProfilesTotal} точек.</p>}</div></Panel><Panel title="Использование тарифа" action={<AdminBadge>{plan.name}</AdminBadge>}>{resource}
 <dl className="admin-key-values">
   <div><dt>Действует до</dt><dd>{org.subscription.validUntil?date(org.subscription.validUntil):'Без срока'}</dd></div>
   <div><dt>Следующий тариф</dt><dd>{org.subscription.scheduled?plans[org.subscription.scheduled.plan].name:'Не запланирован'}</dd></div>
 </dl><div className="admin-divider"/><h3>Действия администратора</h3><div className="admin-action-stack"><Link className="admin-btn" to={'/admin/organizations/'+org.id+'/service'}>Состояние и временный тариф</Link></div></Panel><section className="admin-profile-activity"><div className="admin-panel-period"><h3>Активность участников</h3><Range days={days} onChange={value=>{const next=new URLSearchParams(params);next.set('days',String(value));setParams(next)}}/></div><LineChart data={org.daily} range={org.dailyRange} series={[{key:'users',label:'Уникальные пользователи за день'}]} historyStartedAt={org.startedAt}/></section></div>:tab==='personnel'?<OrganizationPersonnel id={id!}/>:tab==='resources'?<div className="admin-grid admin-columns admin-resource-summary"><Panel title="Ресурсы организации">{resource}</Panel><BusinessActionPanel metrics={org.businessActions ?? []} /><Panel title="Обращения к функциям" subtitle={days?`Дни с обращениями за ${days} ${word(days, 'день', 'дня', 'дней')}`:'Дни с обращениями за всё время наблюдений'}><FeatureUsage rows={org.features.map(({ feature, days }) => ({ feature, value: days }))} /></Panel></div>:tab==='subscription'?<Panel title="Текущая подписка"><div className="admin-grid admin-columns"><div><div className="admin-plan-title">{plan.name}</div><dl className="admin-key-values"><div><dt>Состояние</dt><dd>{{free:'Бесплатный',trial:'Пробный период',active:'Действует',grace:'Льготный период',expired:'Срок завершён'}[org.subscription.phase]}</dd></div><div><dt>Действует до</dt><dd>{org.subscription.validUntil?date(org.subscription.validUntil):'Без срока'}</dd></div><div><dt>Следующий тариф</dt><dd>{org.subscription.scheduled?`${plans[org.subscription.scheduled.plan].name} · ${date(org.subscription.scheduled.startsAt)}`:'Не запланирован'}</dd></div></dl><p className="admin-note">Тариф выбирает владелец организации без оплаты.</p></div><div>{resource}</div></div></Panel>:<EventFeed organizationId={id}/>}</div></div>
}
export function UserPage(){
 const {id}=useParams(),[params,setParams]=useSearchParams(),page=Number(params.get('memberPage')??1)
 const {data,error,refresh,readState}=useAdminData<UserDetails>(`/monitoring/users/${id}?page=${page}&search=${encodeURIComponent(params.get('memberSearch')??'')}`)
 const patch=(key:string,value:string)=>{const next=new URLSearchParams(params);next.set(key,value);if(key!=='memberPage')next.delete('memberPage');setParams(next)}
 if(!data)return <Loading error={error} retry={refresh}/>
 return <div className="admin-user-profile"><PageHead title={data.displayName} actions={<Link className="admin-btn" to={'/admin/users/'+data.id+'/service'}>Обслуживание аккаунта</Link>}/><ReadError error={error} retry={refresh} state={readState}/><div className="admin-grid admin-columns admin-profile-pair"><Panel title="Профиль пользователя"><div className="admin-user-card"><Avatar url={data.avatarUrl} name={data.displayName} className="admin-avatar" eager/><h2>{data.displayName}</h2><p>{data.email}</p><AdminBadge tone={data.online?'green':'gray'}>{data.online?'Онлайн':'Не в сети'}</AdminBadge></div><dl className="admin-key-values"><div><dt>Зарегистрирован</dt><dd>{date(data.createdAt)}</dd></div><div><dt>Почта</dt><dd>{data.emailVerified?'Подтверждена':'Не подтверждена'}</dd></div><div><dt>Управление Staffly</dt><dd>{data.platformAdmin==='active'?'Доступ администратора выдан':data.platformAdmin==='revoked'?'Доступ отозван':'Без административного доступа'}</dd></div><div><dt>Действующие сеансы</dt><dd>{data.sessions}</dd></div><div><dt>Последняя активность</dt><dd>{date(data.lastSeenAt,true)}</dd></div><div><dt>ID пользователя</dt><dd className="admin-mono"><CopyReference value={String(data.publicId)} label="ID пользователя"/></dd></div></dl></Panel><Panel title={`Карточки организаций · ${data.membershipsTotal}`}><OperationsToolbar hidePeriod searchKey="memberSearch" pageKey="memberPage" label="Поиск организаций пользователя" placeholder="Название организации"/>{data.memberships.map(m=><div key={m.id} className="admin-membership"><Link className="admin-member-link" key={m.id} to={`/admin/organizations/${m.id}`}><span className="admin-member-identity"><Avatar url={m.logoUrl} name={m.name} className="admin-mark"/><span>{m.name}</span></span><AdminBadge>{m.role==='OWNER'?'Владелец':m.role==='ADMIN'?'Администратор':'Участник'}</AdminBadge></Link>
 <p>{m.personnel.leftAt ? 'В архиве с '+date(m.personnel.leftAt) : 'Работает'}{m.personnel.locations.length>0&&' · '+m.personnel.locations.join(', ')}</p>
 <AdminDisclosure label="Кадровая карточка"><AdminPersonnelCard member={m.personnel}/></AdminDisclosure></div>)}{!data.memberships.length&&<Empty>Карточки организаций по этим условиям не найдены.</Empty>}<div className="admin-pagination"><span>Найдено: {data.membershipsTotal}</span><div><button className="admin-btn" disabled={page<=1} onClick={()=>patch('memberPage',String(page-1))}>Назад</button><span>{page} / {Math.max(1,Math.ceil(data.membershipsTotal/20))}</span><button className="admin-btn" disabled={page*20>=data.membershipsTotal} onClick={()=>patch('memberPage',String(page+1))}>Далее</button></div></div></Panel></div><EventFeed userId={id}/></div>
}
export function UsersPage(){
 const [params]=useSearchParams(),{data,error,refresh,readState}=useAdminData<UsersMonitor>('/monitoring/users?'+params.toString())
 if(!data)return <Loading error={error} retry={refresh}/>
 return <div className="admin-users"><PageHead title="Пользователи"/><ReadError error={error} retry={refresh} state={readState}/><div className="admin-stats"><Stat label="Зарегистрированы" value={count(data.totals.users)} icon="users"/><Stat label="Подтвердили почту" value={count(data.totals.verified)} icon="mail"/><Stat label="Онлайн сейчас" value={count(data.online.users)} note={`${data.online.sessions} ${word(data.online.sessions,'активный сеанс','активных сеанса','активных сеансов')}`} icon="pulse"/><Stat label="Помечены удалёнными" value={count(data.totals.deleted)} icon="clock"/></div><div className="admin-grid"><div><SearchToolbar users/><AdminTable primary={[0,3]} actions={[4]}><table><thead><tr><th>Пользователь</th><th>Организаций</th><th>Сеансов</th><th>Активность</th><th><span className="admin-sr-only">Действия</span></th></tr></thead><tbody>{data.items.map(u=><tr key={u.id}><td><Link className="admin-person-trigger" to={`/admin/users/${u.id}`}><Avatar url={u.avatarUrl} name={u.displayName} className="admin-avatar"/><span><strong>{u.displayName}</strong><small>{u.email}</small></span></Link></td><td>{u.organizations}</td><td>{u.sessions}</td><td>{u.online?<AdminBadge tone="green">Онлайн</AdminBadge>:<small>{date(u.lastSeenAt,true)}</small>}</td><td><div className="admin-actions admin-user-actions"><Link className="admin-btn admin-user-profile" aria-label="Профиль и организации" to={`/admin/users/${u.id}`}><AdminIcon name="users"/>Профиль</Link><Link className="admin-btn" to={`/admin/users/${u.id}/service`}><AdminIcon name="shield"/>Обслуживание</Link></div></td></tr>)}</tbody></table>{!data.items.length&&<Empty>Пользователи по выбранным условиям не найдены.</Empty>}</AdminTable><Pagination {...data}/></div></div></div>
}
export function OnlinePage(){
 const [params]=useSearchParams(),{data,error,refresh,readState}=useAdminData<OnlineMonitor>('/monitoring/online?'+params.toString())
 if(!data)return <Loading error={error} retry={refresh}/>
 const total=data.plans.reduce((n,p)=>n+p.count,0),colors=['var(--admin-chart-purple)','var(--admin-chart-teal)','var(--admin-donut-rest)'];let sum=0
 const segments=data.plans.map((p,i)=>{const start=sum;sum+=total?p.count/total*100:0;return `${colors[i%3]} ${start}% ${sum}%`})
 return <><PageHead title="Онлайн"/><ReadError error={error} retry={refresh} state={readState}/><div className="admin-stats"><Stat label="Пользователи онлайн" value={data.online.users} icon="users"/><Stat label="Организации онлайн" value={data.online.organizations} help="Организация онлайн, если участник работал в её открытом рабочем пространстве за последние 90 секунд. Один аккаунт учитывается один раз; на странице выбора организаций он не добавляется ко всем своим организациям." icon="org"/><Stat label="Активные сеансы" value={data.online.sessions} icon="pulse"/><Stat label="Пик за сегодня" value={data.peak} icon="chart"/></div><div className="admin-grid admin-wide-left"><Panel title="Онлайн за последние 24 часа"><LineChart data={data.history} range={data.historyRange} observedSince={data.startedAt} historyStartedAt={data.startedAt}/></Panel><Panel title="По тарифам"><div className="admin-donut" style={{background:segments.length?`conic-gradient(${segments.join(',')})`:'var(--admin-line)'}} role="img" aria-label={`${total} организаций онлайн по тарифам`}><div><strong>{total}</strong><small>организации онлайн</small></div></div><div className="admin-simple-list">{data.plans.map(p=><div key={p.plan}><span>{plans[p.plan as keyof typeof plans]?.name??p.plan}</span><strong>{p.count}</strong></div>)}</div></Panel></div><SearchToolbar online/><OrganizationTable items={data.organizations.items} onlineOnly/><Pagination {...data.organizations}/></>
}
function Funnel({values}:{values:AnalyticsMonitor['funnel']}){
 const rows:Array<[string,number]>=[['Создали организацию',values.created],['Отправляли приглашения',values.invited],['Есть участники команды',values.team],['Составили расписание',values.schedule]]
 return <div className="admin-activation-list">{rows.map(([label,value])=>{
  const percent=values.created?Math.round(value/values.created*100):0
  return <div className="admin-funnel-row" key={label}><div><span>{label}</span><strong>{percent}%</strong></div><div className="admin-funnel-bar"><i style={{width:`${Math.min(100,Math.max(0,percent))}%`}}/></div><small>{count(value)} {word(value,'организация','организации','организаций')}</small></div>
 })}</div>
}
function Cohorts({data}:{data:AnalyticsMonitor}){
 const groups=[...new Set(data.cohorts.map(c=>c.cohort))]
 return groups.length?<><div className="admin-heatmap-scroll" tabIndex={0} role="region" aria-label="Возвращаемость по неделям"><div className="admin-heatmap"><span>Неделя первого наблюдения</span>{[0,1,2,3,4,5].map(w=><span key={w}>Нед. {w}</span>)}{groups.map(group=>{
  const rows=data.cohorts.filter(c=>c.cohort===group)
  return [<span key={group}>{date(group)}</span>,...rows.map(row=>{
   const value=row.organizations===null||!row.total?null:Math.round(row.organizations/row.total*100)
   const explanation=row.state==='future'?'Неделя ещё не наступила':row.state==='unknown'?`${row.ongoing?'Неделя ещё идёт; ':''}нет непрерывных наблюдений; зафиксировано организаций: ${row.observed}`:row.state==='partial'?`Неделя не завершена; пока ${row.observed} из ${row.total} организаций`:`${row.observed} из ${row.total} организаций; сбор подтверждён за все дни`
   return <span key={group+'-'+row.week} className={`admin-heat ${value===null?'is-empty':''} ${row.state==='partial'?'is-partial':''} ${row.state==='future'?'is-future':''}`} title={explanation} aria-label={`Неделя ${row.week}: ${explanation}`} style={value===null?{}:{background:`color-mix(in srgb, var(--admin-chart-purple) ${Math.max(0,Math.min(35,value*.35))}%, var(--admin-surface))`}}>{value===null?'—':`${value}%${row.state==='partial'?'*':''}`}</span>
  })]
 })}</div></div><div className="admin-cohort-caption"><span>Доля организаций, вернувшихся в следующие недели</span><AdminHelp label="Как считается возвращаемость">Недели считаются с понедельника. 0% — подтверждённое отсутствие возвратов; «—» — нет наблюдений или неделя ещё не наступила; * — неделя ещё идёт. История до начала сбора не восстанавливается.</AdminHelp></div></>:<Empty>Нужны наблюдения о повторной активности организаций.</Empty>
}
export function AnalyticsPage(){
 const [params,setParams]=useSearchParams(),days=Number(params.get('days')||30),{data,error,refresh,readState}=useAdminData<AnalyticsMonitor>(`/monitoring/analytics?days=${days}`)
 if(!data)return <Loading error={error} retry={refresh}/>
 const percent=data.funnel.created?Math.round(data.funnel.schedule/data.funnel.created*100):0
 return <div className="admin-analytics">
  <PageHead title="Аналитика продукта" subtitle="Рост платформы, активность и возвращаемость организаций" actions={<Range days={days} onChange={n=>{const next=new URLSearchParams(params);next.set('days',String(n));setParams(next)}}/>}/>
  <ReadError error={error} retry={refresh} state={readState}/>
  <Panel title="Накопленные создания" subtitle="За всё время учёта" action={<AdminHelp label="О накопительном учёте">Существовавшие записи на начало учёта плюс последующие создания. {data.lifetimeStartedAt?`Начало накопительного учёта: ${date(data.lifetimeStartedAt,true)} · МСК.`:'Дата начала накопительного учёта не сохранилась.'} Физически удалённые до начала учёта записи в исходное число не входят. Выбранный период не меняет эти итоги.</AdminHelp>}>
   <div className="admin-lifetime-stats">{[['users','Аккаунты'],['organizations','Организации'],['shifts','Созданные смены'],['requests','Заявки'],['documents','Документы'],['events','События']].map(([key,label])=><div key={key}><strong>{count(data.lifetime[key]??0)}</strong><span>{label}</span></div>)}</div>
  </Panel>
  <div className="admin-stats"><Stat label="Активны за день" value={count(data.totals.day)} icon="pulse"/><Stat label="Активны за неделю" value={count(data.totals.week)} icon="calendar"/><Stat label="Активные организации за 30 дней" value={count(data.totals.month)} icon="chart"/><Stat label="Дошли до расписания" value={`${percent}%`} note={`${count(data.funnel.schedule)} из ${count(data.funnel.created)} организаций`} icon="check"/></div>
  <div className="admin-analytics-grid">
   <Panel title="Регистрации пользователей и организаций" subtitle={days?`За ${days} ${word(days, 'день', 'дня', 'дней')} · по сохранившимся аккаунтам и организациям`:'Все доступные даты регистрации сохранившихся записей'}><LineChart data={data.registrations} range={data.registrationRange} variant="bar"/></Panel>
   <Panel title="Начало работы" subtitle="Текущие настройки организаций"><Funnel values={data.funnel}/></Panel>
   <Panel title="Активные организации" subtitle="Динамика активности участников"><LineChart data={data.daily} range={data.dailyRange} series={[{key:'organizations',label:'Организации'}]} historyStartedAt={data.startedAt}/></Panel>
   <Panel title="Обращения к функциям" subtitle={days?`Организации с обращениями за ${days} ${word(days, 'день', 'дня', 'дней')}`:'За всё время наблюдений'} action={
     <AdminHelp label="Как считается использование">Каждая организация учитывается один раз для каждой функции за выбранный период. В статистику входят автоматические запросы интерфейса. История хранится 180 дней. Новые категории появляются по мере сбора. Ранее просмотры расписания учитывались в планировании.</AdminHelp>
   }>
     <FeatureUsage rows={data.features.map(({ feature, organizations }) => ({ feature, value: organizations }))} total={data.funnel.created} />
   </Panel>
  </div>
  <BusinessActionPanel metrics={data.businessActions ?? []} />
  <Panel title="Возвращаемость организаций" subtitle="По неделе первого наблюдения"><Cohorts data={data}/></Panel>
 </div>
}

export function EventsPage(){return <><PageHead title="События сервиса"/><EventFeed/></>}
