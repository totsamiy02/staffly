import { useRef, useState, type ReactNode } from 'react'
import { EventFailure } from './EventNotice'
import { useEvent, useEventActions } from '../../../app/events/queries'
import type { StaffEvent } from '../../../app/events/types'
import { eventTimezoneLabel } from '../../../app/events/format'
import { useToast } from '../../../component/ui/toast/toast-context'
import MemberAvatar from '../../../component/ui/member-avatar'
import MemberProfileLink from '../../../component/ui/member-profile-link'
import AnimatedOverlay from '../../../component/ui/modal/animated-overlay'
import DocumentDialog from '../../../component/ui/modal/document-dialog'
import { Icon } from '../../components/controls'

export function Sheet({
  title,
  close,
  children,
  busy = false,
  confirm = false,
  history = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  busy?: boolean
  confirm?: boolean
  history?: boolean
}) {
  return (
    <AnimatedOverlay variant="modal" onClose={close} dismissible={!busy}>
      {(dismiss) => (
        <DocumentDialog
          title={title}
          onClose={dismiss}
          unstyled
          className={history ? 'ev-screen ev-history' : confirm ? 'ev-confirm' : 'ev-sheet'}
          headerContent={
            history ? (
              <header className="ev-bar">
                <button aria-label="Назад" onClick={dismiss}>
                  <Icon name="back" />
                </button>
                <strong>{title}</strong>
              </header>
            ) : (
              <header>
                <strong>{title}</strong>
                <button disabled={busy} aria-label="Закрыть" onClick={dismiss}>
                  <Icon name="close" />
                </button>
              </header>
            )
          }
        >
          {children}
        </DocumentDialog>
      )}
    </AnimatedOverlay>
  )
}

export default function Detail({
  organizationId,
  eventId,
  onClose,
  onEdit,
}: {
  organizationId: string
  eventId: string
  onClose: () => void
  onEdit: (item: StaffEvent) => void
}) {
  const query = useEvent(organizationId, eventId),
    { cancel } = useEventActions(organizationId),
    toast = useToast()
  const [panel, set] = useState<'menu' | 'history' | null>(null)
  const [pending, confirm] = useState<StaffEvent | null>(null)
  const lock = useRef(false)
  const [checking, setChecking] = useState(false)
  const item = query.isSuccess ? query.data.event : undefined
  const stamp = (time: string) =>
    new Date(time)
      .toLocaleString('ru-RU', {
        timeZone: item?.timezone,
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
      .replace(' в ', ', ')
  async function revoke() {
    if (!pending || lock.current || cancel.isPending || checking) return
    lock.current = true
    try {
      if (cancel.error) {
        setChecking(true)
        const latest = await query.refetch()
        if (!latest.isSuccess) return
        const current = latest.data.event
        if (!current.canCancel || current.revision !== pending.revision) {
          confirm(null)
          toast(
            current.status === 'CANCELLED'
              ? 'Событие уже отменено'
              : 'Событие изменилось. Проверьте карточку.',
            'info',
          )
          return
        }
      }
      await cancel.mutateAsync({ id: pending.id, revision: pending.revision })
      confirm(null)
      toast('Событие отменено', 'success')
    } catch {
      /* Keep the original revision and show the mutation error. */
    } finally {
      setChecking(false)
      lock.current = false
    }
  }
  return (
    <AnimatedOverlay variant="modal" onClose={onClose} dismissible={!cancel.isPending && !checking}>
      {(close) => (
        <DocumentDialog
          title="Событие"
          unstyled
          className="ev-screen"
          onClose={close}
          headerContent={
            <header className="ev-bar">
              <button aria-label="Назад" onClick={close}>
                <Icon name="back" />
              </button>
              <strong>Событие</strong>
              {item && (item.canManage || item.canCancel || !!item.changes?.length) && (
                <button aria-label="Действия события" onClick={() => set('menu')}>
                  <Icon name="more" />
                </button>
              )}
            </header>
          }
        >
          {query.isError ? (
            <EventFailure detail error={query.error} retry={() => void query.refetch()} />
          ) : !item ? (
            <p role="status">{query.fetchStatus === 'paused' ? 'Нет подключения' : 'Загрузка события…'}</p>
          ) : (
            <>
              <div className="ev-group">
                <div className="ev-summary">
                  <strong>{item.title}</strong>
                  <b data-state={item.status}>
                    {
                      {
                        CANCELLED: 'Отменено',
                        PAST: 'Прошедшее',
                        ONGOING: 'Идёт сейчас',
                        UPCOMING: 'Предстоящее',
                      }[item.status]
                    }
                  </b>
                  {(item.typeLabel || item.important) && (
                    <span className="ev-tags">
                      {item.typeLabel && <b data-state="type">{item.typeLabel}</b>}
                      {item.important && <b data-state="important">Важное</b>}
                    </span>
                  )}
                </div>
              </div>
              <h3>Дата и время</h3>
              <div className="ev-group">
                <div>
                  Начало<strong>{stamp(item.startAt)}</strong>
                </div>
                {item.endAt && (
                  <div>
                    Окончание<strong>{stamp(item.endAt)}</strong>
                  </div>
                )}
                <div>
                  Часовой пояс<strong>{eventTimezoneLabel(item.timezone)}</strong>
                </div>
              </div>
              <h3>Область и место</h3>
              <div className="ev-group">
                <div>
                  Для кого
                  <strong>
                    {item.shared ? 'Вся организация' : item.locations.map((p) => p.name).join(', ')}
                  </strong>
                </div>
                {item.place && (
                  <div>
                    Место<strong>{item.place}</strong>
                  </div>
                )}
                {item.meetingUrl && /^https?:\/\//i.test(item.meetingUrl) && (
                  <a rel="noopener noreferrer" target="_blank" href={item.meetingUrl}>
                    Открыть ссылку на встречу
                  </a>
                )}
              </div>
              {item.description && (
                <>
                  <h3>Описание и повестка</h3>
                  <div className="ev-group">
                    <p>{item.description}</p>
                  </div>
                </>
              )}
              <h3>Участники · {item.recipientCount}</h3>
              <div className="ev-group">
                {item.recipients.map((m) => (
                  <div key={m.id} className="ev-person">
                    <MemberAvatar className="app-avatar" memberId={m.id} name={m.name} url={m.avatarUrl} />
                    <MemberProfileLink memberId={m.id}>
                      <span>{m.name}</span>
                    </MemberProfileLink>
                  </div>
                ))}
              </div>
              <div className="ev-group">
                <div>
                  Создал
                  <MemberProfileLink memberId={item.createdBy.id}>
                    <span>{item.createdBy.name}</span>
                  </MemberProfileLink>
                </div>
                {!!item.changes?.length && <button onClick={() => set('history')}>История события</button>}
              </div>
              {panel === 'menu' && (
                <Sheet title="Действия события" close={() => set(null)}>
                  <div className="ev-group">
                    {item.canManage && <button onClick={() => onEdit(item)}>Редактировать</button>}
                    {!!item.changes?.length && (
                      <button onClick={() => set('history')}>История изменений</button>
                    )}
                    {item.canCancel && (
                      <button
                        className="ev-danger"
                        onClick={() => {
                          set(null)
                          cancel.reset()
                          confirm(item)
                        }}
                      >
                        Отменить событие
                      </button>
                    )}
                  </div>
                </Sheet>
              )}
              {panel === 'history' && (
                <Sheet history title="История события" close={() => set(null)}>
                  <h3>{item.title}</h3>
                  <div className="ev-group">
                    {item.changes?.map((c) => (
                      <div className="ev-history-row" key={c.id}>
                        <strong>
                          {{ CREATED: 'Создано', UPDATED: 'Изменено', CANCELLED: 'Отменено' }[c.action] ??
                            c.action}
                        </strong>
                        <small>
                          {c.author} ·{' '}
                          {new Date(c.createdAt).toLocaleString('ru-RU', {
                            timeZone: item.timezone,
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </small>
                      </div>
                    ))}
                  </div>
                </Sheet>
              )}
              {pending && (
                <Sheet
                  title="Отменить событие?"
                  close={() => confirm(null)}
                  busy={cancel.isPending || checking}
                  confirm
                >
                  <p>{pending.title}</p>
                  <p className="ev-hint">Получатели будут уведомлены. Событие сохранится в истории.</p>
                  {cancel.error && <p role="alert">{cancel.error.message}</p>}
                  <button
                    disabled={cancel.isPending || checking}
                    className="ev-submit ev-destructive"
                    onClick={() => void revoke()}
                  >
                    {checking
                      ? 'Проверяем…'
                      : cancel.isPending
                        ? 'Отменяем…'
                        : cancel.error
                          ? 'Повторить отмену'
                          : 'Отменить событие'}
                  </button>
                  <button
                    disabled={cancel.isPending || checking}
                    className="ev-clear"
                    onClick={() => {
                      confirm(null)
                      void query.refetch()
                    }}
                  >
                    Вернуться
                  </button>
                </Sheet>
              )}
            </>
          )}
        </DocumentDialog>
      )}
    </AnimatedOverlay>
  )
}
