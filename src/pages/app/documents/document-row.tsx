import { useLayoutEffect, useRef, useState } from 'react'
import DocumentActionIcon from './document-action-icon.tsx'
import MemberAvatar from '../../../component/ui/member-avatar.tsx'
import { useLocationAccent } from '../../../app/organizations/location-tones.ts'
import DocumentActionsMenu from './document-actions-menu.tsx'
import Avatar from '../../../component/ui/avatar/avatar.tsx'
import type { DocumentItem } from '../../../app/documents/types.ts'
import { sizeLabel, stateLabels } from '../../../app/documents/types.ts'
export default function DocumentRow({ item, onOpen, onMenu, onEdit, onAssign, onDelete, onPurge, onRestore, columns = false, highlighted = false, acknowledgementHighlight = false, path }: { item: DocumentItem; onOpen: () => void; onMenu?: () => void; onEdit?: () => void; onAssign?: () => void; onDelete?: () => void; onPurge?: () => void; onRestore?: () => void; columns?: boolean; highlighted?: boolean; acknowledgementHighlight?: boolean; path?: string }) {
  const locationAccent = useLocationAccent()
  const title = useRef<HTMLElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [clipped, setClipped] = useState(false)
  useLayoutEffect(() => {
    const node = title.current
    if (!node || expanded) return
    const measure = () => setClipped(node.scrollHeight > node.clientHeight + 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [expanded, item.displayName])
  const ack = item.acknowledgement
  const progress = item.progress
  return <article className={`document-row${columns ? ' document-row--columns' : ''}${highlighted ? ' document-row--highlighted' : ''}${acknowledgementHighlight ? ack?.acknowledgedAt ? ' document-row--acknowledged' : ' document-row--awaiting' : ''}`}>
    <div className="document-row__identity"><span className="document-row__format" aria-hidden="true">{item.fileName.split('.').at(-1)?.toUpperCase()}</span><div className="document-row__title"><button className="document-row__name" onClick={onOpen}><strong ref={title} className={expanded ? undefined : "document-row__short"}>{item.displayName}</strong><small>{item.fileName} · {item.fileRemovedAt ? 'Файл удалён' : item.filePurgePending ? 'Ожидает очистки' : sizeLabel(item.size)}</small>{path && <small>{path}</small>}{item.organization && <span className="document-row__organization"><Avatar className="app-avatar document-avatar" url={item.organization.logoUrl} name={item.organization.name} />{item.organization.name}</span>}</button>
      {clipped && <button type="button" className="document-row__expand" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Свернуть' : 'Полное название'}</button>}
    </div></div>
    <span className="document-row__access">{item.targetMember ? <span className="staffly-select__person"><MemberAvatar memberId={item.targetMember.id} locationId={item.locationId ?? undefined} className="app-avatar document-avatar" url={item.targetMember.avatarUrl} name={item.targetMember.name} /><span>{item.targetMember.name}<small>Личный документ{item.targetMember.former ? ' · бывший сотрудник' : ''}</small><small className="document-point-label" {...(item.locationId ? locationAccent(item.locationId) : undefined)}>{item.locationName ?? 'Вся организация'}</small></span></span> : <DocumentAccess visibility={item.accessVisibility ?? item.visibility} locationId={item.locationId} locationName={item.locationName} />}</span>
    <div className="document-row__ack">{ack && <span className={`document-status${acknowledgementHighlight ? ack.acknowledgedAt ? ' document-status--acknowledged' : ' document-status--awaiting' : ''}`}>{acknowledgementHighlight ? ack.acknowledgedAt ? 'Ознакомлен' : ack.openedAt ? 'Открыт · ждёт подтверждения' : 'Не ознакомлен' : stateLabels[ack.state]}</span>}{progress && (progress.total > 0 || progress.cancelled > 0) ? <button className="document-row__progress" onClick={onOpen} aria-label="Контроль ознакомления"><strong>Ознакомились {progress.acknowledged} из {progress.total}</strong><small>{`Осталось: ${progress.total - progress.acknowledged}`}</small>{progress.total > 0 && <progress aria-label="Ознакомились" value={progress.acknowledged} max={progress.total} />}</button> : !ack && <span className="document-status">Не назначено</span>}</div>
    <time dateTime={item.updatedAt}>{new Date(item.updatedAt).toLocaleDateString('ru-RU')}</time>
    {onEdit || onAssign || onDelete || onPurge || onRestore ? <DocumentActionsMenu label={`Действия: ${item.displayName}`}><button onClick={onOpen}><DocumentActionIcon name="open" />Открыть документ</button>{onEdit && <><button onClick={onEdit}><DocumentActionIcon name="edit" />Название и папка</button>{item.canAccess && <button onClick={onEdit}><DocumentActionIcon name="access" />Изменить доступ</button>}</>}{onAssign && <button onClick={onAssign}><DocumentActionIcon name="assign" />Назначить ознакомление</button>}{onDelete && <button onClick={onDelete}><DocumentActionIcon name="remove" />Удалить документ</button>}{onRestore && <button onClick={onRestore}><DocumentActionIcon name="restore" />Восстановить документ</button>}{onPurge && <button className="document-action-delete" onClick={onPurge}><DocumentActionIcon name="remove" />Удалить файл навсегда</button>}</DocumentActionsMenu> : onMenu ? <button className="document-row__menu" aria-label={`Действия: ${item.displayName}`} onClick={onMenu}>···</button> : columns && <span />}
  </article>
}

export function DocumentAccess({ visibility, locationId, locationName }: { visibility: string; locationId?: string | null; locationName?: string | null }) {
  const locationAccent = useLocationAccent()
  const restricted = visibility === 'ADMINS' || visibility === 'SELECTED', personal = visibility === 'PRIVATE_MEMBER'
  return <span {...(locationId ? locationAccent(locationId) : undefined)} className={`document-access-badge${restricted ? ' document-access-badge--restricted' : ''}${locationId ? ' document-access-badge--point' : ''}`}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">{restricted || personal ? <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" /></> : locationId ? <><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2.5" /></> : <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z" /></>}</svg><span>{visibility === 'SELECTED' ? 'Выбранные роли и сотрудники' : restricted ? 'Администраторы' : personal ? 'Личный документ' : locationId ? locationName ?? 'Точка' : 'Вся организация'}{(restricted || personal) && <small> · {locationName ?? 'Вся организация'}</small>}</span></span>
}
