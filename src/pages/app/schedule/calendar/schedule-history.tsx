import AsyncPanel from '../../../../component/ui/async-panel.tsx'
import MemberProfileLink from '../../../../component/ui/member-profile-link.tsx'
import MemberAvatar from '../../../../component/ui/member-avatar.tsx'
import ActionSurface from '../../../../component/ui/action-surface.tsx'
import { useState } from 'react'
import Select from '../../../../component/ui/select/select.tsx'
import { useOrganizationMembers } from '../../../../app/organizations/queries.ts'
import { useCancelledShifts } from '../../../../app/schedule/queries.ts'
import { displayDate, shiftTimeRange, zonedDateAndTime } from '../../../../app/schedule/date-utils.ts'
import type { OrganizationSummary } from '../../../../app/organizations/types.ts'
import type { WorkShift } from '../../../../app/schedule/types.ts'
import EmployeePicker from '../../shared/employee-picker.tsx'

export default function ScheduleHistory({ organization, onShift }: { organization: OrganizationSummary; onShift: (shift: WorkShift) => void }) {
  const [memberId, setMemberId] = useState('')
  const [order, setOrder] = useState<'asc' | 'desc'>('desc')
  const [page, setPage] = useState(1)
  const members = useOrganizationMembers(organization.id)
  const history = useCancelledShifts(organization.id, { page, order, memberId })
  const shifts = history.data?.shifts ?? []
  return <div className="schedule-history">
    <div className="schedule-history-toolbar">
      <div className="schedule-history-filters filter-grid">
        <EmployeePicker members={members.data?.members ?? []} value={memberId} required={false} emptyLabel="Все сотрудники" onChange={id => { setMemberId(id); setPage(1) }} />
        <label><span>Порядок отмены</span><Select value={order} onChange={event => { setOrder(event.target.value as 'asc' | 'desc'); setPage(1) }}>
          <option value="desc">Сначала новые отмены</option>
          <option value="asc">Сначала старые отмены</option>
        </Select></label>
      </div>
      <p className="schedule-history-count" role="status">{history.isSuccess && `Отменённых смен: ${history.data.pagination.total} · за всё время`}</p>
    </div>
    <AsyncPanel pending={history.isLoading} identity={`${page}:${memberId}:${order}`} label="Загружаем историю…">{ history.isError ? <div className="schedule-state"><p>Не удалось загрузить историю.</p><button className="app-secondary" onClick={() => void history.refetch()}>Повторить</button></div> : <>
      {shifts.length ? <div className="schedule-history-list">
        {shifts.map(shift => <ActionSurface aria-label={`Открыть отменённую смену ${shift.memberName}`} key={shift.id} onClick={() => onShift(shift)}>
          <span className="schedule-history-person">
            <MemberAvatar memberId={shift.memberId} url={shift.memberAvatarUrl} name={shift.memberName} className="app-avatar" />
            <span>
              <MemberProfileLink memberId={shift.memberId}><strong>{shift.memberName}</strong></MemberProfileLink>
              <small>{shift.positionName ?? 'Без должности'}</small>
            </span>
          </span>
          <span className="schedule-history-date">
            <strong>{displayDate(zonedDateAndTime(shift.scheduledStartAt, organization.timezone).date)}</strong>
            <small>{shiftTimeRange(shift.scheduledStartAt, shift.scheduledEndAt, organization.timezone)}</small>
          </span>
          <strong className="schedule-history-reason">{shift.cancellationReason ?? 'Причина не указана'}</strong>
          <span className="schedule-history-cancelled">
            Отменена
            {shift.cancelledAt && <> <time dateTime={shift.cancelledAt}>{new Date(shift.cancelledAt).toLocaleString('ru-RU', { timeZone: organization.timezone })}</time></>}
          </span>
        </ActionSurface>)}
      </div> : <div className="schedule-empty">Отменённых смен по выбранным условиям нет.</div>}
      {!!history.data && history.data.pagination.pages > 1 && <nav className="members-pagination" aria-label="Страницы истории смен"><button className="app-secondary" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Назад</button><span>{page} / {history.data.pagination.pages}</span><button className="app-secondary" disabled={page >= history.data.pagination.pages} onClick={() => setPage(value => value + 1)}>Далее</button></nav>}
    </>}</AsyncPanel>
  </div>
}
