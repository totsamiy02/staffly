import DocumentActionIcon from './document-action-icon.tsx'
import Skeleton from '../../../component/ui/skeleton.tsx'
import RequestErrorMessage, { RequestErrorState } from '../../../component/ui/request-error-message.tsx'
import ConfirmationDialog from '../../../component/ui/modal/confirmation-dialog.tsx'
import AnimatedOverlay from '../../../component/ui/modal/animated-overlay.tsx'
import MemberAvatar from '../../../component/ui/member-avatar.tsx'
import MemberProfileLink from '../../../component/ui/member-profile-link.tsx'
import FilePreview from '../../../component/ui/file-preview/file-preview.tsx'
import DocumentActionsMenu from './document-actions-menu.tsx'
import { liveQueryOptions } from '../../../app/live-query.ts'
import { useToast } from '../../../component/ui/toast/toast-context.ts'
import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useAuth } from '../../../app/auth/auth-context.tsx'
import type { DocumentItem, Folder, Recipient } from '../../../app/documents/types.ts'
import { documentPath, sizeLabel, stateLabels, visibilityLabels } from '../../../app/documents/types.ts'
import { useDocumentRefresh } from '../../../app/documents/queries.ts'
import DocumentDialog from '../../../component/ui/modal/document-dialog.tsx'

function FileIcon() {
  return <svg viewBox="0 0 32 40" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M5 2h14l8 8v28H5V2Z" /><path d="M19 2v9h8M10 20h12M10 26h12" /></svg>
}
export default function DocumentDrawer({ organizationId, documentId, manager, pointId, onClose, onEdit, onAssign, onDelete, onPurge, onRevision, folders = [] }: { organizationId: string; documentId: string; manager: boolean; pointId?: string | null; folders?: Folder[]; onRevision?: (item: DocumentItem) => void; onClose: () => void; onEdit?: (item: DocumentItem) => void; onAssign?: (item: DocumentItem) => void; onDelete?: (item: DocumentItem) => void; onPurge?: (item: DocumentItem) => void }) {
  const toast = useToast()
  const { locationId, apiRequest, previewFile, downloadFile } = useAuth(), refresh = useDocumentRefresh()
  const path = documentPath(organizationId, documentId) + (pointId ? `?locationId=${pointId}` : '')
  const doc = useQuery({ ...liveQueryOptions, queryKey: ['document', organizationId, documentId, pointId ?? locationId], queryFn: () => apiRequest<{ document: DocumentItem }>(path), retry: false })
  const [error, setError] = useState(''), [fileAction, setFileAction] = useState<'download' | null>(null)
  const [showRecipients, setShowRecipients] = useState(false), [progressPage, setProgressPage] = useState(1), [confirmCancel, setConfirmCancel] = useState<string | null>(null)
  const fileBusy = fileAction !== null
  const progress = useQuery({
    ...liveQueryOptions,
    queryKey: ['document-progress', organizationId, documentId, progressPage, pointId ?? locationId],
    queryFn: () => apiRequest<{ recipients: Recipient[]; pagination: { pages: number; total: number } }>(
      `${documentPath(organizationId, documentId)}/progress?page=${progressPage}${pointId ? `&locationId=${pointId}` : ''}`,
    ),
    enabled: doc.isSuccess && manager && Boolean(doc.data.document.canControl) && showRecipients,
    retry: false,
  })
  const ack = useMutation({ mutationFn: () => apiRequest(`${documentPath(organizationId, documentId)}/acknowledge${pointId ? `?locationId=${pointId}` : ''}`, { method: 'POST' }), onSuccess: async () => { await refresh(); toast('Ознакомление подтверждено.') } })
  const cancel = useMutation({ mutationFn: (id: string) => apiRequest(`${documentPath(organizationId, documentId)}/acknowledgements/${id}/cancel${pointId ? `?locationId=${pointId}` : ''}`, { method: 'POST' }), onSuccess: async () => { setConfirmCancel(null); await refresh() } })
  async function openFile() {
    if (fileBusy) return
    setFileAction('download'); setError('')
    try { await downloadFile(`${documentPath(organizationId, documentId)}/content?action=download${pointId ? `&locationId=${pointId}` : ''}`, doc.data!.document.fileName, 'POST'); await refresh() }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Не удалось скачать документ.') }
    finally { setFileAction(null) }
  }
  async function previewDelivered() {
    // The response's finish hook commits delivery. Refresh the same detail after that commit.
    for (let attempt = 0; attempt < 6; attempt++) {
      const result = await doc.refetch(), current = result.data?.document.acknowledgement
      if (!current || current.openedAt || current.cancelledAt || current.acknowledgedAt) break
      await new Promise(resolve => window.setTimeout(resolve, 150))
    }
    await refresh()
  }
  const item = doc.isSuccess ? doc.data.document : undefined, own = item?.acknowledgement
  const waitingForPreview = Boolean(item?.previewable && own && !own.openedAt)
  const extension = item?.fileName.split('.').at(-1)?.toLowerCase() ?? ''
  const activeProgress = item?.progress

  if (showRecipients && item && manager && item.canControl) return <DocumentDialog key="recipients" title="Ознакомление сотрудников" onClose={() => setShowRecipients(false)} onEscape={() => setShowRecipients(false)} className="document-recipients-dialog">
    <p className="document-recipients-title">{item.displayName}</p>
    {activeProgress && <div className="document-progress__summary"><span>Ознакомились: {activeProgress.acknowledged} из {activeProgress.total}</span><span>Ожидают: {activeProgress.total - activeProgress.acknowledged}</span></div>}
    {progress.isLoading ? <Skeleton label="Загружаем статусы…" variant="preview" /> : progress.isError ? <RequestErrorState error={progress.error} onRetry={() => void progress.refetch()} /> : !progress.data?.recipients.some(recipient => !recipient.cancelledAt) ? <p>Активных назначений нет.</p> : progress.data.recipients.filter(recipient => !recipient.cancelledAt).map(recipient => <article className="document-recipient" key={recipient.id}>
      <MemberAvatar memberId={recipient.member.id} locationId={pointId ?? undefined} className="app-avatar document-avatar" url={recipient.member.avatarUrl} name={recipient.member.name} /><div><strong><MemberProfileLink memberId={recipient.member.id} locationId={pointId ?? undefined}>{recipient.member.name}</MemberProfileLink>{recipient.member.former ? ' · бывший сотрудник' : ''}</strong><span>{stateLabels[recipient.state]}</span>{recipient.acknowledgedAt && <small>{new Date(recipient.acknowledgedAt).toLocaleString('ru-RU')}</small>}</div>
      {!recipient.cancelledAt && !recipient.acknowledgedAt && <button className="app-secondary" disabled={cancel.isPending} onClick={() => setConfirmCancel(recipient.id)}>Отменить</button>}
      {confirmCancel === recipient.id && <AnimatedOverlay variant="modal" dismissible={!cancel.isPending} onClose={() => setConfirmCancel(null)}>{close => <ConfirmationDialog title="Отменить ознакомление?" resource={recipient.member.name} description="Требование подтвердить ознакомление будет отменено. Документ и история сохранятся." confirmLabel="Отменить ознакомление" pendingLabel="Отменяем…" busy={cancel.isPending} error={cancel.error?.message} onClose={close} onConfirm={() => cancel.mutate(recipient.id)} />}</AnimatedOverlay>}
    </article>)}
    {cancel.error && <p className="form-inline-error" role="alert"><RequestErrorMessage error={cancel.error.message} /></p>}
    {progress.isSuccess && progress.data.pagination.pages > 1 && (
      <div className="document-pagination">
        <button className="app-secondary" disabled={progressPage === 1} onClick={() => setProgressPage(progressPage - 1)}>Назад</button>
        <span>{progressPage}/{progress.data.pagination.pages}</span>
        <button className="app-secondary" disabled={progressPage === progress.data.pagination.pages} onClick={() => setProgressPage(progressPage + 1)}>Далее</button>
      </div>
    )}
    <footer><button className="app-secondary" onClick={() => setShowRecipients(false)}>Вернуться к документу</button></footer>
  </DocumentDialog>

  return <DocumentDialog key="viewer" viewer title={item?.displayName ?? 'Документ'} onClose={onClose} className={item?.previewable ? 'document-viewer--preview' : 'document-viewer--compact'} headerContent={<header className="document-viewer-header">
    <div className="document-viewer-heading"><span className="document-viewer-file-icon"><FileIcon /></span><div><h2>{item?.displayName ?? 'Документ'}</h2>{item && <p>{extension.toUpperCase()} · {sizeLabel(item.size)}</p>}</div></div>
    <div className="document-viewer-header__actions">{item && item.canDownload !== false && <button className="app-primary" disabled={fileBusy} onClick={() => void openFile()}>{fileAction === 'download' ? 'Скачиваем…' : 'Скачать'}</button>}
      {manager && item?.canManage && item && (!item.deletedAt || item.canPurge && onPurge) && <DocumentActionsMenu label="Действия с документом">
        {!item.deletedAt && onEdit && item.canEdit && <><button onClick={() => onEdit(item)}><DocumentActionIcon name="edit" />Переименовать</button><button onClick={() => onEdit(item)}><DocumentActionIcon name="folder" />Переместить</button></>}
        {!item.deletedAt && onEdit && item.canAccess && <button onClick={() => onEdit(item)}><DocumentActionIcon name="access" />Изменить доступ</button>}
        {!item.deletedAt && onRevision && item.canUpload && <button onClick={() => onRevision(item)}><DocumentActionIcon name="upload" />Загрузить новую редакцию</button>}
        {!item.deletedAt && onDelete && item.canDelete && <button className="document-action-delete" onClick={() => onDelete(item)}><DocumentActionIcon name="remove" />Удалить документ</button>}
        {onPurge && item.canPurge && <button className="document-action-delete" onClick={() => onPurge(item)}><DocumentActionIcon name="remove" />Удалить файл навсегда</button>}
      </DocumentActionsMenu>}
      <button className="document-viewer-close" type="button" aria-label="Закрыть" onClick={onClose}>×</button>
    </div>
  </header>}>
    {doc.isLoading ? <Skeleton label="Загружаем документ…" variant="preview" /> : doc.isError || !item ? <RequestErrorState className="document-viewer-state" error={doc.error ?? 'Документ недоступен.'} onRetry={() => void doc.refetch()} /> : <div className="document-viewer-body">
      <section className="document-viewer-main" aria-label="Содержимое документа">
        {item.fileRemovedAt || item.filePurgePending ? <div className="app-state document-viewer-state"><p>{item.fileRemovedAt ? 'Файл удалён навсегда.' : 'Файл ожидает очистки хранилища.'}</p><small>Сведения о документе и история ознакомлений сохранены.</small></div> : <FilePreview key={`${organizationId}:${documentId}:${pointId ?? locationId}`} sourceKey={`${documentId}:${item.fileName}`} name={item.fileName}
          load={() => previewFile(`${documentPath(organizationId, documentId)}/content?action=preview${pointId ? `&locationId=${pointId}` : ''}`, 'POST')}
          onLoaded={() => { void previewDelivered().catch(() => undefined) }} />}
        {error && <div className="document-viewer-error" role="alert"><p><RequestErrorMessage error={error} /></p><button className="app-secondary" disabled={fileBusy} onClick={() => void openFile()}>Повторить скачивание</button></div>}
      </section>
      <aside className="document-viewer-sidebar" aria-label="Сведения и управление документом">
        {item.deletedAt && <p className="app-alert">Документ удалён. История сохранена.</p>}
        <section><h3>Сведения</h3><dl className="document-viewer-facts"><dt>Папка</dt><dd>{item.folderId ? folders.find(folder => folder.id === item.folderId)?.name ?? 'В папке организации' : 'Без папки'}</dd><dt>Обновлён</dt><dd><time dateTime={item.updatedAt}>{new Date(item.updatedAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}</time></dd><dt>Загрузил</dt><dd>{item.uploadedBy.name}</dd><dt>Имя файла</dt><dd>{item.fileName}</dd></dl></section>
        <section><h3>Доступ</h3><p className="document-viewer-access"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><rect x="4" y="8" width="12" height="9" rx="2" /><path d="M6 8V6a4 4 0 0 1 8 0v2" /></svg>{visibilityLabels[item.visibility]}</p>{item.targetMember && <p className="document-viewer-note">Относится к сотруднику: {item.targetMember.name}{item.targetMember.former ? ' · бывший сотрудник' : ''}</p>}{manager && (item.canEdit || item.canAccess) && !item.deletedAt && onEdit && <button className="document-viewer-link" onClick={() => onEdit(item)}>Изменить</button>}</section>
        {manager && item.canControl && <section><h3>Ознакомление</h3>{activeProgress?.total ? <><p className="document-viewer-progress-label">Ознакомились {activeProgress.acknowledged} из {activeProgress.total}</p><progress className="document-viewer-progress-bar" aria-label="Прогресс ознакомления команды" value={activeProgress.acknowledged} max={activeProgress.total} /><button className="document-viewer-link" onClick={() => setShowRecipients(true)}>Посмотреть сотрудников</button></> : <><p className="document-viewer-note">Не назначено</p>{activeProgress?.cancelled ? <button className="document-viewer-link" onClick={() => setShowRecipients(true)}>История назначений</button> : null}</>}{!item.deletedAt && item.canAssign && onAssign && <button className="document-viewer-link" onClick={() => onAssign(item)}>{activeProgress?.total ? 'Изменить получателей' : 'Назначить ознакомление'}</button>}</section>}
        {own && <section className="document-viewer-own-ack">
          <h3>Ваше ознакомление</h3>
          {own.assignedBy && <p className="document-viewer-note">Назначил {own.assignedBy}</p>}
          <p>{stateLabels[own.state]}</p>
          {own.acknowledgedAt && <p className="document-viewer-note">Подтверждено {new Date(own.acknowledgedAt).toLocaleString('ru-RU')}</p>}
          {own.comment && <p className="document-viewer-note">{own.comment}</p>}
          {!own.cancelledAt && !own.acknowledgedAt && !item.deletedAt && <>
            {waitingForPreview && <p className="document-viewer-note">Подтверждение станет доступно после открытия или скачивания документа.</p>}
            <button type="button" className="app-primary" disabled={waitingForPreview || ack.isPending} onClick={() => ack.mutate()}>
              {ack.isPending ? 'Подтверждаем…' : 'Подтвердить ознакомление'}
            </button>
          </>}
          {ack.error && <p className="form-inline-error" role="alert"><RequestErrorMessage error={ack.error.message} /></p>}
        </section>}
      </aside>
    </div>}
  </DocumentDialog>
}
