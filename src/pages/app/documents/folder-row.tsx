import DocumentActionIcon from './document-action-icon.tsx'
import { FolderContent } from './folder-layout.tsx'
import type { Folder } from '../../../app/documents/types.ts'
import DocumentActionsMenu from './document-actions-menu.tsx'
import { DocumentAccess } from './document-row.tsx'

export default function FolderRow({ folder, onOpen, onEdit, onDelete, onPin, pinBusy }: { folder: Folder; onOpen: () => void; onEdit?: () => void; onDelete?: () => void; onPin: () => void; pinBusy: boolean }) {
  return <article className={'document-folder-row' + (folder.systemKey ? ' document-system-folder' : '')}>
    <button type="button" className="document-folder-open" onClick={onOpen}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d={folder.systemKey ? 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21q0-7 8-7t8 7' : 'M3 6h7l2 2h9v12H3V6Z'} /></svg>
      <FolderContent
        title={<>{folder.pinned && !folder.systemKey && <span aria-label="Закреплена">★ </span>}{folder.name}</>}
        access={<DocumentAccess visibility={folder.accessVisibility ?? folder.visibility ?? 'ORGANIZATION'} locationId={folder.locationId} locationName={folder.locationName} />}
        count={folder.documentCount ? `Документов: ${folder.documentCount}` : 'Пусто'}
      />
    </button>
    {(!folder.systemKey || onEdit) && <DocumentActionsMenu label={`Действия с папкой ${folder.name}`}>
      {!folder.systemKey && <button disabled={pinBusy} onClick={onPin}><DocumentActionIcon name="pin" />{folder.pinned ? 'Открепить папку' : 'Закрепить папку'}</button>}
      {onEdit && <button onClick={onEdit}><DocumentActionIcon name="edit" />{folder.systemKey ? 'Настроить доступ' : 'Название, точка и доступ'}</button>}
      {!folder.systemKey && onDelete && <button className="document-action-delete" onClick={onDelete}><DocumentActionIcon name="remove" />Удалить папку</button>}
    </DocumentActionsMenu>}
  </article>
}
