import PagedList from '../../../../component/ui/paged-list.tsx'
import { lazy, Suspense, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useOrganizationMembers } from '../../../../app/organizations/queries.ts'
import type { OrganizationSummary } from '../../../../app/organizations/types.ts'
import { useAuth } from '../../../../app/auth/auth-context.tsx'
import { invalidateOrganizationWork } from '../../../../app/live-query.ts'
import { useFormSafety } from '../../../../app/forms/use-form-safety.ts'
import { useTimeCorrection } from '../../../../app/schedule/time/time-correction-context.tsx'
import { displayDate, shiftTimeRange, formatDuration } from '../../../../app/schedule/date-utils.ts'
import { absenceNames, attendanceNames, type TimesheetMember, type TimesheetData, type TimesheetShift } from '../../../../app/schedule/timesheets/types.ts'
import AnimatedOverlay from '../../../../component/ui/modal/animated-overlay.tsx'
import DocumentDialog from '../../../../component/ui/modal/document-dialog.tsx'
import RequestErrorMessage from '../../../../component/ui/request-error-message.tsx'
import Skeleton from '../../../../component/ui/skeleton.tsx'

const ShiftForm = lazy(() => import('../shared/shift-form-modal.tsx'))

type Props = {
  organization: OrganizationSummary
  data: TimesheetData
  member: TimesheetMember
  date: string
  onClose: () => void
}

function AddShift({ organization, member, date, onClose }: Props) {
  const members = useOrganizationMembers(organization.id)
  const target = members.data?.members.find(item => item.id === member.id)
  if (target && !members.isPlaceholderData) return <Suspense fallback={<Skeleton label="Открываем форму смены…" />}>
    <ShiftForm organization={organization} members={[target]} date={date} onClose={onClose} />
  </Suspense>
  return <AnimatedOverlay variant="modal" onClose={onClose}>{close =>
    <DocumentDialog title="Добавить смену" eyebrow="Табель" onClose={close}>
      <div className="sheet-detail">{members.isPending ? 'Загружаем сотрудника…' : members.isError
        ? <RequestErrorMessage error={members.error} /> : 'Сотрудник недоступен для назначения в этой точке.'}</div>
    </DocumentDialog>}
  </AnimatedOverlay>
}

export default function TimesheetDay(props: Props) {
  const { organization, member, data, date, onClose } = props
  const { snapshot, capabilities } = data
  const shifts = snapshot.shifts.filter(s => s.memberId === member.id && s.date === date)
  const absences = snapshot.absences.filter(a => a.memberId === member.id && a.overlapStart <= date && date <= a.overlapEnd)
  const [adding, setAdding] = useState(false)
  const [cancel, setCancel] = useState<TimesheetShift | null>(null)
  const [reason, setReason] = useState('')
  const [error,setError] = useState<unknown>(null)
  const [busy,setBusy] = useState(false)
  const client = useQueryClient()
  const { apiRequest } = useAuth()
  const correction = useTimeCorrection()
  const safety = useFormSafety({scope: 'timesheet-cancel', value:{reason}, busy, active: !!cancel})
  const open = data.period?.status !== 'CLOSED'
  async function remove() {
    if (!cancel || busy || !open || !capabilities.cancel) return
    setBusy(true)
    setError(null)
    try {
      await apiRequest(`/organizations/${organization.id}/shifts/${cancel.id}/cancel`, {
        method:'POST', body:{reason:reason.trim(),expectedUpdatedAt:cancel.updatedAt},
      })
      safety.markSaved()
      onClose()
    } catch (failure) { setError(failure) }
    finally {
      await invalidateOrganizationWork(client, organization.id)
      setBusy(false)
    }
  }
  if (adding && open && capabilities.create) return <AddShift {...props}/>
  return <AnimatedOverlay variant="modal" onClose={onClose} dismissible={!busy} beforeClose={safety.confirmClose}>{close =>
    <DocumentDialog title={cancel ? 'Удалить ошибочную смену?' : displayDate(date)} eyebrow="Табель" onClose={close} busy={busy}>
      <div className="sheet-detail">
        <strong>{member.name}</strong>
        {cancel ? <>
          <span>{displayDate(date)} · {shiftTimeRange(cancel.scheduledStart,cancel.scheduledEnd,snapshot.timezone)}</span>
          <p>Смена будет отменена в расписании и исключена из плана и факта. История сохранится. Неявка не появится.</p>
          <label>Причина отмены<textarea rows={3} maxLength={500} value={reason} disabled={busy} onChange={e=>setReason(e.target.value)}/></label>
          {error != null && <div role="alert"><RequestErrorMessage error={error}/></div>}
          <button className="app-danger" disabled={!open || !capabilities.cancel || busy || reason.trim().length<3} onClick={()=>void remove()}>Удалить смену</button>
        </> : <>
          {absences.map(a=><p key={a.id}>{absenceNames[a.type] ?? 'Отсутствие'} · {displayDate(a.start)} — {displayDate(a.end)}</p>)}
          {!shifts.length && <p>Смена не назначена. Ночные смены показаны в день начала.</p>}
          <PagedList items={shifts} label="Смены в табеле">{rows => rows.map(s=><article key={s.id}>
            <strong>{shiftTimeRange(s.scheduledStart,s.scheduledEnd,snapshot.timezone)} · {s.position || 'Без должности'}</strong>
            <p>{s.attendance === 'NO_SHOW' ? 'Сотрудник не вышел' : attendanceNames[s.attendance]} · факт {s.attendance==='UNCONFIRMED'?'—':formatDuration(s.actualMinutes)}</p>
            {s.actualStart && s.actualEnd && <p>{shiftTimeRange(s.actualStart,s.actualEnd,snapshot.timezone)}</p>}
            {open && capabilities.actual && correction?.canOpen(organization.locationId) && <button className="app-secondary" onClick={()=>{onClose();correction.open(s.id,organization.locationId!)}}>Исправить время</button>}
            {open && capabilities.cancel && <button className="app-secondary" onClick={()=>setCancel(s)}>Удалить ошибочную смену</button>}
          </article>)}</PagedList>
          {open && capabilities.create && !member.former && !absences.length && <button className="app-primary" onClick={()=>setAdding(true)}>Добавить смену вручную</button>}
        </>}
      </div>
    </DocumentDialog>}
  </AnimatedOverlay>
}

