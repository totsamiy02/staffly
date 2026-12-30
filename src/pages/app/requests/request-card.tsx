import {useContext} from 'react'
import {RequestHeader} from './request-header-context.ts'
import RequestIcon from './request-icon.tsx'
import MemberAvatar from '../../../component/ui/member-avatar.tsx'
import ActionSurface from '../../../component/ui/action-surface.tsx'
import MemberProfileLink from '../../../component/ui/member-profile-link.tsx'
import { useLocationAccent } from '../../../app/organizations/location-tones.ts'
import { absenceDays } from '../../../app/schedule/absence-format.ts'
import type { StaffRequest } from '../../../app/requests/types.ts'
import DocumentActionsMenu from '../documents/document-actions-menu.tsx'
import { shiftWindow, requestStatusLabel, periodLabel } from './request-format.ts'

export default function RequestCard({ request, incoming, onOpen }: { request: StaffRequest; incoming: boolean; onOpen: () => void }) {
  const mobile = !!useContext(RequestHeader)
  const locationAccent = useLocationAccent()
  const unread = (mobile || incoming) && request.status === 'PENDING' && !request.readByViewer
  const original = request.originalStartAt && request.originalEndAt ? shiftWindow(request.originalStartAt, request.originalEndAt, request.timezone) : 'Исходная смена не указана'
  const count = request.attachments?.length ?? 0
  const due = mobile && request.status === 'PENDING' && request.dueAt ? new Date(request.dueAt) : null
  return <div className={mobile && !incoming ? 'request-table-item rq-mine' : 'request-table-item'}>
    <ActionSurface
      type="button"
      className={`request-card request-row${unread ? ' request-card--unread' : ''}`}
      onClick={onOpen}
      aria-label={`${request.creatorName}, ${request.typeNameSnapshot}, ${requestStatusLabel(request)}`}>
      <span className="request-row__person">
        <MemberAvatar
          memberId={request.createdByMemberId}
          locationId={request.locationId}
          url={request.creatorAvatarUrl}
          name={request.creatorName}
          className="app-avatar" />
        <span>
          <strong>
            <MemberProfileLink memberId={request.createdByMemberId} locationId={request.locationId}>
              <span className="request-row__name" title={request.creatorName}>{request.creatorName}</span>
            </MemberProfileLink>
          </strong>
          <small>
            {mobile ? [request.locationName,new Date(request.createdAt).toLocaleDateString('ru-RU')].filter(Boolean).join(' · ') : request.creatorEmail}
          </small>
        </span>
        {unread && <i
          className="request-unread"
          role="img"
          aria-label="Не прочитана" />}
      </span>
      <span className="request-row__type">
        <span className="request-type-label">
          {request.typeNameSnapshot}
        </span>
        <small className="location-badge" title={request.locationName ?? undefined} {...locationAccent(request.locationId ?? '')}>⌖ {request.locationName}</small>
        {request.staffingPositionName && <small>
          {request.staffingPositionName}
        </small>}
      </span>
      <span className="request-row__period">
        <strong>
          {periodLabel(request)}{mobile && request.startDate && ' · '+absenceDays(request.startDate, request.endDate ?? request.startDate)+' дн.'}
        </strong>
        {request.systemCodeSnapshot === 'SHIFT_CHANGE' && <small>Исходная: {original}</small>}
        {request.systemCodeSnapshot === 'DAY_OFF' && request.relatedShiftId && <small>Смена: {original}</small>}
        {request.comment && <small className="request-card__comment">
          {request.comment}
        </small>}
      </span>
      {due && <span className="rq-deadline" data-late={due.getTime() < Date.now()}>
        {due.getTime() < Date.now() ? 'Просрочено · до ' : 'До '}{due.toLocaleDateString('ru-RU', { timeZone: request.timezone })}
      </span>}
      {mobile && count > 0 && <span className="rq-files"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M5 2h9l5 5v15H5z M14 2v6h5 M9 12h6 M9 16h4"/></svg>{count} влож.</span>}
      <span className="request-row__duration">
        {request.startDate ? `${absenceDays(request.startDate, request.endDate ?? request.startDate)} дн.` : '—'}
      </span>
      <span className={`request-status request-status--${request.status.toLowerCase()}`}>
        {requestStatusLabel(request)}
      </span>
      <time dateTime={request.createdAt}>
        {new Date(request.createdAt).toLocaleDateString('ru-RU')}
      </time>
    </ActionSurface>
    <DocumentActionsMenu label={`Действия заявки ${request.typeNameSnapshot}`}>
      <button onClick={onOpen}><RequestIcon code={request.systemCodeSnapshot} />Открыть заявку</button>
    </DocumentActionsMenu>
  </div>
}
