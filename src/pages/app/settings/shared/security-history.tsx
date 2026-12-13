import Skeleton from '../../../../component/ui/skeleton.tsx'
import { useId, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../../../../app/auth/auth-context.tsx'
import { securityActions, type SecurityHistory as History } from '../../../../app/security/events.ts'
import CopyReference from '../../../../component/ui/copy-reference.tsx'
import './security-history.scss'

function EventReferences({ id, correlationId }: { id: string; correlationId: string | null }) {
  const panelId = useId()
  const [open, setOpen] = useState(false)
  return <div className="event-references">
    <button className="app-secondary app-compact-action" type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>
      {open ? 'Скрыть номер события' : 'Номер события'}
    </button>
    <div id={panelId} className="event-references__panel" inert={!open}>
      <div>
        <CopyReference label="Номер события" value={id} />
        {correlationId && <CopyReference label="Код связанных действий" value={correlationId} />}
      </div>
    </div>
  </div>
}

export default function SecurityHistory({ organizationId }: { organizationId?: string }) {
  const { apiRequest } = useAuth(), [page, setPage] = useState(1)
  const history = useQuery({ queryKey: ['security-history', organizationId, page], queryFn: () => apiRequest<History>(`${organizationId ? `/organizations/${organizationId}` : '/profile'}/security-history?page=${page}`), staleTime: 30_000 })
  return <section className="settings-card security-history"><header><div><h2>Журнал безопасности</h2><p>{organizationId ? 'Входы в организационные данные и изменения доступа. Доступен владельцу.' : 'Входы, завершение сеансов и критические изменения вашего аккаунта.'} Срок хранения — 180 дней.</p></div><button className="app-secondary" disabled={history.isFetching} onClick={() => void history.refetch()}>Обновить</button></header>
    {history.isPending ? <Skeleton label="Загружаем историю…" variant="text" /> : history.isError ? <p className="form-inline-error" role="alert">Не удалось загрузить журнал. Повторите запрос.</p> : <>
      {!history.data.entries.length ? <p>Событий пока нет.</p> : <ol className="security-history__entries">{history.data.entries.map(entry => <li key={entry.id}><div><strong>{securityActions[entry.action] ?? 'Событие безопасности'}</strong><span>{entry.actorLabel} · {entry.outcome === 'SUCCEEDED' ? 'Выполнено' : entry.outcome === 'DENIED' ? 'Доступ или подтверждение отклонены' : 'Ошибка выполнения'}{entry.count !== null ? ` · ${entry.count}` : ''}</span><EventReferences id={entry.id} correlationId={entry.correlationId} /></div><time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}</time></li>)}</ol>}
      {history.data.pagination.pages > 1 && <nav aria-label="Страницы журнала"><button className="app-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Назад</button><span>{history.data.pagination.page} / {history.data.pagination.pages}</span><button className="app-secondary" disabled={page >= history.data.pagination.pages} onClick={() => setPage(page + 1)}>Далее</button></nav>}
      {!history.data.cleanupEnabled && <p className="profile-settings-note">Окончательная очистка выключена. Автоматическое удаление старых записей пока не выполняется.</p>}
    </>}
  </section>
}
