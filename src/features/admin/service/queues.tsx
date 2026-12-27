import { jobLabels, queueActionBlockReason, type QueueCommand } from '../operations/presentation.ts'
import { AdminLink } from '../admin-link.tsx'
import { useState } from 'react'
import type { OperationalJob } from '../operations/contracts.ts'
import { useAdmin,useAdminData } from '../admin-data.tsx'
import { ReadError } from '../admin-feedback.tsx'
import { AdminBadge,Panel,Empty,date } from '../admin-elements.tsx'
import AdminTable from '../admin-table.tsx'
import AdminDisclosure from '../admin-disclosure.tsx'
import RequestErrorMessage from '../../../component/ui/request-error-message.tsx'
import { ServiceDialog } from './elements.tsx'
import type { previewQueue } from '../../../server/admin/service/actions.ts'
import type { queueState,queueDetails } from '../../../server/admin/service/read-model.ts'
type Ref={kind:'email'|'report';id:string}
type Preview=Awaited<ReturnType<typeof previewQueue>>
export function QueueActions({ jobs, refresh, hideRetry = false, batchControlsId }: { jobs: OperationalJob[]; refresh: () => void; hideRetry?: boolean; batchControlsId?: string }) {
 const { request } = useAdmin()
 const [prepared, setPrepared] = useState<{ command: QueueCommand; rows: Preview } | null>(null)
 const [busy, setBusy] = useState(false)
 const [error, setError] = useState<Error | null>(null)
 const [batch, setBatch] = useState<string | null>(null)
 const [rejected, setRejected] = useState<Preview>([])
 const commands: QueueCommand[] = hideRetry ? ['cancel'] : ['retry', 'cancel']
 const actions = commands.map(command => ({ command, blocked: jobs.map(job => queueActionBlockReason(job, command)).filter(Boolean) }))

 async function begin(command: QueueCommand) {
  setBusy(true)
  setError(null)
  setRejected([])
  try {
   const rows = await request<Preview>('/service/queues/preview', { method: 'POST', body: { jobs: jobs.map(({ kind, id }) => ({ kind, id })), command } })
   if (rows.some(row => row.code === 'OK')) setPrepared({ command, rows })
   else setRejected(rows)
  } catch (failure) {
   setError(failure instanceof Error ? failure : new Error('Не удалось проверить задачи.'))
  } finally {
   setBusy(false)
  }
 }

 return <div id={batchControlsId} className="admin-queue-actions" tabIndex={batchControlsId ? -1 : undefined}>
  <div className="admin-actions">{actions.map(({ command, blocked }) => <button key={command} className="admin-btn"
   disabled={busy || !jobs.length || jobs.length > 20 || blocked.length === jobs.length}
   onClick={() => void begin(command)}>
   {command === 'retry' ? 'Повторить' : 'Отменить'} {jobs.length === 1 ? 'задачу' : 'выбранные'}
  </button>)}</div>
  {batchControlsId && jobs.length > 0 && <small>Выбрано {jobs.length} из 20 допустимых</small>}
  {actions.filter(({ blocked }) => blocked.length > 0).map(({ command, blocked }) => <p className="admin-note" key={command}>
   {command === 'retry' ? 'Повтор' : 'Отмена'}: {jobs.length > 1 && `${blocked.length} из ${jobs.length} недоступно · `}{[...new Set(blocked)].join('. ')}.
  </p>)}
  {rejected.length > 0 && <ul aria-label="Причины недоступности">{rejected.map(row => <li key={row.id}>{row.reason}</li>)}</ul>}
  {error && <p role="alert"><RequestErrorMessage error={error} /></p>}
  {batch && <BatchResult id={batch} />}
  {prepared && <ServiceDialog title={prepared.command === 'retry' ? 'Повтор задач' : 'Отмена задач'}
   build={reason => ({ action: 'QUEUE_ACTION', payload: { reason, command: prepared.command, jobs: prepared.rows.map(row => ({ kind: row.kind, id: row.id, expectedStatus: row.expectedStatus || 'UNKNOWN', expectedAttempts: row.expectedAttempts })) } })}
   onClose={() => setPrepared(null)} onDone={result => { setPrepared(null); setBatch(result.resourceId); refresh() }} />}
 </div>
}
function BatchResult({id}:{id:string}){
 const {data,error,refresh}=useAdminData<{results:Array<Ref&{reason:string;result:string;currentStatus:string|null;attempts:number|null}>}>('/service/batches/'+id)
 return <div className="admin-service-preview" role="status"><h3>Результат обработки группы</h3>{error&&<p role="alert"><RequestErrorMessage error={error}/><button className="admin-btn" onClick={refresh}>Обновить</button></p>}{data?<ul>{data.results.map((row,index)=><li key={row.id+index}><AdminBadge tone={row.result==='OK'?'green':'amber'}>{row.result==='OK'?'Запрос применён':'Пропущено'}</AdminBadge> <AdminLink to={'/admin/operations/jobs/'+row.kind+'/'+row.id}>{row.kind==='email'?'Письмо':'Выгрузка'} · {row.id}</AdminLink><span>{row.reason}</span>{row.currentStatus&&<small>Сейчас: {row.currentStatus==='SENT'?'Доставлено':row.currentStatus==='READY'?'Готово':jobLabels[row.currentStatus as keyof typeof jobLabels]??row.currentStatus} · попыток: {row.attempts}</small>}</li>)}</ul>:!error&&<p>Получаем результат…</p>}</div>
}
export function QueueAge() {
  const { data, error, readState } = useAdminData<Awaited<ReturnType<typeof queueState>>>('/service/queues')
  return <>
    {error && <ReadError state={readState} />}
    {data && <section className="admin-queue-age" aria-label="Сводка очередей">
      {data.queues.map(queue => (
        <div key={queue.kind}>
          <h3>{queue.kind === 'email' ? 'Письма' : 'Выгрузки'}</h3>
          <dl>
            <div><dt>Ожидают</dt><dd>{queue.pending}</dd></div>
            <div><dt>В работе</dt><dd>{queue.running}</dd></div>
            {queue.kind === 'email' && <div><dt>Запланированы</dt><dd>{queue.scheduled}</dd></div>}
            <div><dt>Задержаны</dt><dd>{queue.delayed}</dd></div>
          </dl>
          <small>{queue.oldest_seconds === null
            ? 'Нет ожидающих задач'
            : `Дольше всего в очереди ${Math.max(0, Math.round(queue.oldest_seconds / 60))} мин.`}</small>
        </div>
      ))}
    </section>}
  </>
}
export function QueueHistory({ job, refresh, hideRetry = false }: { job: OperationalJob; refresh: () => void; hideRetry?: boolean }) {
 const { data, error, readState, refresh: refreshHistory } = useAdminData<Awaited<ReturnType<typeof queueDetails>>>(`/service/queues/${job.kind}/${job.id}`)
 return <Panel title="Управление и история задачи"><QueueActions key={job.id} jobs={[job]} hideRetry={hideRetry} refresh={() => { refresh(); refreshHistory() }} />{error && <p role="alert"><RequestErrorMessage error={error} /></p>}<AdminDisclosure label="История попыток">{data&&<><AdminTable primary={[0,1,2,3]}><table><thead><tr><th>Попытка</th><th>Состояние</th><th>Причина</th><th>Время · МСК</th></tr></thead><tbody>{data.history.map((row,index)=><tr key={index}><td>{row.attempt}</td><td>{row.status==='SENT'?'Доставлено':row.status==='READY'?'Готово':jobLabels[row.status as keyof typeof jobLabels]??row.status}</td><td>{row.error_code??'—'}</td><td>{date(row.occurred_at,true)}</td></tr>)}</tbody></table>{!data.history.length&&<Empty>Для этой задачи пока нет сохранённых переходов.</Empty>}</AdminTable><small>{data.historyNote}</small></>}{readState.applying&&<p role="status">Обновляем историю…</p>}</AdminDisclosure></Panel>
}
