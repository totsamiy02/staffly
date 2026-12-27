import Skeleton from '../../../../component/ui/skeleton.tsx'
import { useFormSafety } from '../../../../app/forms/use-form-safety.ts'
import OperationStatus from '../../../../component/ui/operation-status.tsx'
import { useSubscription } from '../../../../app/subscriptions/context.ts'
import { LockBadge } from '../../subscriptions/plan-ui.tsx'
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../../app/auth/auth-context.tsx'
import { useTeamSettings } from '../../../../app/schedule/planning/team-planning.ts'
import { invalidateOrganizationWork } from '../../../../app/live-query.ts'
import type { OrganizationSummary } from '../../../../app/organizations/types.ts'
import type { TeamPlanningSettings as Settings } from '../../../../app/schedule/planning/team-planning-types.ts'
import { useToast } from '../../../../component/ui/toast/toast-context.ts'
import PlanningIcon from './planning-icon.tsx'
import './team-planning.scss'
export default function TeamPlanningSettings({organization}:{organization:OrganizationSummary}) {
  const subscription = useSubscription()
  const settings=useTeamSettings(organization.id),{apiRequest}=useAuth(),client=useQueryClient(),toast=useToast()
  const [pending,setPending]=useState<Settings|null>(null),[error,setError]=useState('')
  const [failedAttempt,setFailedAttempt]=useState<Settings|null>(null)
  useFormSafety({ scope: 'team-settings:' + organization.id, value: pending, dirty: false, busy: !!pending })
  if(settings.isLoading)return <Skeleton label="Загружаем настройки планирования…" className="planning-empty" />
  if(settings.isError||!settings.data)return <p className="form-inline-error" role="alert">Не удалось загрузить настройки. <button onClick={()=>void settings.refetch()}>Повторить</button></p>
  const value=pending??settings.data,manage=!!(organization.owner||organization.organizationPermissions?.includes('schedule.settings')),busy=!!pending
  async function save(next:Settings) {
    if ((next.coverageEnabled || next.discussionEnabled) && !subscription.available('planning')) { subscription.request({ feature: 'planning' }); return }
    setPending(next);setError('');setFailedAttempt(next)
    try {
      const saved=await apiRequest<Settings>(`/organizations/${organization.id}/schedule/team-settings`,{method:'PUT',body:next})
      client.setQueryData(['team-planning-settings',organization.id],saved)
      setFailedAttempt(null)
      toast('Настройка сохранена','success')
      void invalidateOrganizationWork(client,organization.id)
    } catch(e) {setError(e instanceof Error?e.message:'Не удалось сохранить настройку.')}
    finally {setPending(null)}
  }
  return <section className="team-planning planning-options">
    <header><h2>Планирование команды {!subscription.available('planning') && <LockBadge plan="BUSINESS" />}</h2><p>Функции включаются сразу для всех заведений организации. Потребность и графики у каждого заведения свои. Изменения сохраняются сразу.</p></header>
    <div className="planning-option"><span className="planning-option__icon" aria-hidden="true"><PlanningIcon name="coverage"/></span><div><strong>Потребность и покрытие</strong><p>Задайте, сколько людей нужно по должностям и времени. В календаре будет видно, где не хватает сотрудников.</p></div><button type="button" role="switch" aria-checked={value.coverageEnabled} aria-label="Потребность и покрытие" className="planning-toggle" disabled={!manage||busy} onClick={()=>void save({...value,coverageEnabled:!value.coverageEnabled})}><i/></button></div>
    <div className="planning-option"><span className="planning-option__icon" aria-hidden="true"><PlanningIcon name="people"/></span><div><strong>Согласование графика</strong><p>Подготовьте график в разделе «Расписание → Согласование» и обсудите его с командой перед применением.</p></div><button type="button" role="switch" aria-checked={value.discussionEnabled} aria-label="Согласование графика" className="planning-toggle" disabled={!manage||busy} onClick={()=>void save({...value,discussionEnabled:!value.discussionEnabled})}><i/></button></div>
    <p className="planning-footnote">Чтобы выключить согласование, сначала примените или отмените незавершённые графики во всех заведениях. Обычные смены можно назначать напрямую.</p>
    {!manage&&<p className="planning-footnote">Для изменения нужно право «Настройки расписания» на уровне организации.</p>}
    <OperationStatus state={pending ? { phase: 'running', message: 'Сохраняем настройку…' } : error ? { phase: 'failed', message: error } : null} onRetry={!pending && failedAttempt ? () => void save(failedAttempt) : undefined} />
  </section>
}
