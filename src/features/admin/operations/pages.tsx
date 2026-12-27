import CopyReference from '../../../component/ui/copy-reference.tsx'
import ConsoleLayout from '../console-layout.tsx'
import { QueueAge,QueueActions,QueueHistory } from '../service/queues.tsx'
import { AdminLink as Link } from '../admin-link.tsx'
import { SupportReference } from '../../../component/ui/request-error-message.tsx'
import { useEffect,useMemo,useState } from 'react'
import { useParams,useSearchParams } from 'react-router-dom'
import { useAdminData } from '../admin-data.tsx'
import { Loading,ReadError } from '../admin-feedback.tsx'
import { AdminHelp,AdminIcon,PageHead,Panel,count,date } from '../admin-elements.tsx'
import { CopyDiagnostics,EntityLinks,JobBadge,JobSummary,JobTable,KeyValues,OperationsToolbar,RetryReportDialog } from './elements.tsx'
import { jobLabels,jobProblem } from './presentation.ts'
import type { JobsState,OperationalJob } from './contracts.ts'
import './operations.scss'

export { default as ServiceStatusPage } from './service-status.tsx'
export function BackgroundJobsPage(){
  const [params] = useSearchParams()
  const query = params.toString()
  const {data,error,refresh,readState,applying} = useAdminData<JobsState>('/operations/jobs?' + query)
  const [selection,setSelected] = useState<Pick<OperationalJob,'kind'|'id'>[]>([])
  // A refresh can move a job off this page even when the filters stay the same.
  const selected = useMemo(() => applying ? [] : selection.filter(ref =>
    data?.items.some(job => job.kind === ref.kind && job.id === ref.id)
  ), [applying, data, selection])
  useEffect(() => setSelected([]), [query])
  useEffect(() => {
    if (selected.length !== selection.length) setSelected(selected)
  }, [selected, selection])
  if(!data)return <Loading error={error} retry={refresh}/>
  return <ConsoleLayout className="admin-console--jobs" section="Операции"><PageHead title="Фоновые задачи"/><ReadError error={error} retry={refresh} state={readState}/><p className="admin-list-summary" role="status">Найдено задач: {count(data.total)}</p><JobSummary summary={data.summary}/><Panel title="Очередь и история" action={<QueueActions batchControlsId="admin-queue-batch" jobs={data.items.filter(job => selected.some(ref => ref.kind === job.kind && ref.id === job.id))} refresh={()=>{setSelected([]);refresh()}}/>}><OperationsToolbar jobs label="Поиск задач" placeholder="Организация, имя или ID" searchHelp={<AdminHelp label="Где взять номер задачи?">ID выгрузки — в окне подготовки отчёта, ID пользователя — в профиле, организации — в её профиле. Письмо ищите по пользователю и времени. Действующие задачи видны при любом периоде; точный интервал ограничивает все записи. Письма хранятся 30 дней, выгрузки — около часа.</AdminHelp>}/><QueueAge/><JobTable data={data} selected={selected} onSelection={applying ? undefined : setSelected}/>
    {selected.length > 0 && <div className="admin-queue-return">
      <small>Выбрано {selected.length} из 20 допустимых</small>
      <button type="button" className="admin-btn" onClick={() => document.getElementById('admin-queue-batch')?.focus()}>К действиям</button>
    </div>}
  </Panel></ConsoleLayout>
}
export function OperationalJobPage(){
  const {kind='',id=''}=useParams(),{data,error,refresh,readState}=useAdminData<OperationalJob>(`/operations/jobs/${kind}/${id}`),[retry,setRetry]=useState(false),[notice,setNotice]=useState(false)
  if(!data)return <><PageHead title="Диагностика задачи" backTo="/admin/operations/jobs"/><Loading error={error} retry={refresh}/></>
  const report=`Staffly · диагностика задачи\nID: ${data.id}\nТип: ${data.kind==='report'?'Выгрузка отчёта':'Письмо'}\nСостояние: ${jobLabels[data.status]}\nПопытки: ${data.attempts}/${data.maxAttempts}\nСоздана: ${data.createdAt}\nОрганизация: ${data.organizationId??'—'}\nПользователь: ${data.userId}\nПричина: ${jobProblem(data)??'—'}`
  return <ConsoleLayout className="admin-console--job-detail" section="Операции"><PageHead title="Диагностика задачи" subtitle={data.category} backTo="/admin/operations/jobs" actions={<JobBadge status={data.status}/>}/><ReadError error={error} retry={refresh} state={readState}/>{notice&&<p className="admin-notice" role="status">Задача возвращена в очередь. Обработчик возьмёт её автоматически.</p>}<div className="admin-grid admin-columns"><Panel title="Состояние обработки"><KeyValues items={[["ID задачи",<CopyReference key="id" value={data.id} label="ID задачи" hideLabel />],['Состояние',<JobBadge key="status" status={data.status}/>],['Попытки',`${data.attempts} из ${data.maxAttempts}`],['Создана',date(data.createdAt,true)],['Доступна обработчику',date(data.availableAt,true)],['Срок захвата',data.leaseUntil?date(data.leaseUntil,true):'Не захвачена'],['Завершена',data.finishedAt?date(data.finishedAt,true):'—'],[data.kind==='email'?'Доставка возможна до':'Выгрузка доступна до',date(data.expiresAt,true)]]}/>{jobProblem(data)&&<div className="admin-ops-explanation"><AdminIcon name="help"/><p>{jobProblem(data)}</p></div>}</Panel><Panel title="Контекст задачи"><EntityLinks {...data}/>{data.kind==='report'?<div className="admin-ops-action-card"><h3>Повторная подготовка<AdminHelp label="Повторная подготовка">Повтор использует сохранённые параметры и актуальные права создателя. Лимиты очереди, число попыток и исходный срок задачи сохраняются.</AdminHelp></h3>{data.canRetry?<button className="admin-btn admin-btn--primary" onClick={()=>setRetry(true)}>Повторить подготовку</button>:<small>{data.status==='FAILED'?'Повтор недоступен: проверьте число попыток, срок и доступ создателя.':'Ручной повтор доступен для неудавшейся действующей задачи.'}</small>}</div>:<div className="admin-ops-action-card"><h3>Доставка письма</h3>{data.finishedAt ? <p className="admin-note">Доставлено {date(data.finishedAt, true)}.</p> : !data.lastFailure && <p className="admin-note">Дополнительных данных о доставке нет.</p>}<details className="admin-delivery-help"><summary>Что это значит</summary><p>Обработчик автоматически повторяет доставку с задержкой и перед каждой попыткой проверяет получателя и актуальность уведомления. Для обязательного письма новый код можно запросить в соответствующей форме.</p></details></div>}{data.lastFailure&&<div className="admin-ops-action-card"><h3>Последняя ошибка</h3><SupportReference value={data.lastFailure.id}/><p>{date(data.lastFailure.at,true)} · {data.lastFailure.diagnostic??data.lastFailure.code}</p><p>История сбоев сохраняется 30 дней.</p><Link className="admin-btn" to={'/admin/operations/support/'+data.lastFailure.id}>Разобрать ошибку</Link></div>}</Panel></div><QueueHistory job={data} refresh={refresh} hideRetry={data.kind==='report'&&data.canRetry}/><Panel title="Сводка для разбора"><CopyDiagnostics text={report}/></Panel>{retry&&<RetryReportDialog job={data} onClose={()=>setRetry(false)} onDone={()=>{setNotice(true);refresh()}}/>}</ConsoleLayout>
}
export { SupportPage,SupportDiagnosticPage } from './support-pages.tsx'
