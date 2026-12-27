import type { JobStatus,OperationalJob } from './contracts.ts'
export { word } from '../admin-format.ts'
export const jobProblem=(job:OperationalJob)=>job.status==='CANCELLED'?null:job.error??(job.attention?job.status==='RUNNING'?'Срок захвата истёк — ожидаем восстановления обработки':'Задача ожидает обработки дольше обычного':null)
export const jobLabels:Record<JobStatus,string>={PENDING:'В очереди',RUNNING:'Выполняется',SCHEDULED:'Запланирована',RETRY:'Ожидает повтора',DONE:'Готово',FAILED:'Ошибка',SKIPPED:'Пропущена',CANCELLED:'Отменена'}
export const nodeLabels={healthy:'На связи',warning:'Требует внимания',offline:'Нет связи',stopped:'Завершён',unknown:'Нет данных'}
export const duration=(seconds:number)=>seconds<60?`${Math.round(seconds)} с`:seconds<3600?`${Math.floor(seconds/60)} мин`:`${Math.floor(seconds/3600)} ч ${Math.floor(seconds%3600/60)} мин`

export type QueueCommand = 'retry' | 'cancel'

export function queueActionBlockReason(job: OperationalJob, command: QueueCommand) {
 if (job.protectedEmail) return 'Для защищённого письма используйте штатную форму нового запроса'
 if (job.status === 'DONE' || job.status === 'SKIPPED' || job.status === 'CANCELLED') return 'Задача уже завершена'
 if (job.status === 'RUNNING' || job.leaseUntil && Date.parse(job.leaseUntil) > Date.now()) return 'Задача выполняется'
 if (Date.parse(job.expiresAt) <= Date.now()) return 'Срок задачи истёк'
 if (command === 'cancel') {
  const pending = job.status === 'PENDING' || job.kind === 'email' && (job.status === 'SCHEDULED' || job.status === 'RETRY')
  return pending ? '' : 'Отменить можно только ожидающую задачу'
 }
 if (job.status !== 'FAILED' || job.attempts >= job.maxAttempts) return 'Повтор разрешён после ошибки, пока остались попытки'
 if (job.kind === 'report' && !job.canRetry) return 'Для этой задачи требуется новая выгрузка'
 return ''
}
