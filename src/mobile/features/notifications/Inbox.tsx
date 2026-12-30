import { useState } from 'react'
import { perform } from '../../../platform/android'
import { Load } from '../../components/Load'
import { Row } from '../../components/Fields'
import { useAction } from '../../hooks/useAction'

import { inboxTarget, type InboxTarget } from './target'

export function Inbox({
  join,
  alerts,
  follow,
}: {
  follow: (target: InboxTarget) => void
  join: () => void
  alerts: () => void
}) {
  const [revision, refresh] = useState(0)
  const [pages, set] = useState<string[]>([''])
  const { busy, run, error } = useAction()
  const cursor = pages[pages.length - 1]
  return (
    <fieldset disabled={busy}>
      <Row click={alerts}>Настроить уведомления</Row>
      <Row click={join}>Приглашения в организации</Row>
      {error}
      <Load key={revision + ':' + cursor} get={() => perform('inbox', { cursor })}>
        {(data) => (
          <>
            {data.unreadCount > 0 && (
              <Row
                click={() =>
                  run(async () => {
                    await perform('readAll')
                    refresh(revision + 1)
                  })
                }
              >
                Прочитать все · {data.unreadCount}
              </Row>
            )}
            {data.notifications.length === 0 && <p>Пока ничего нет</p>}
            {data.notifications.map((n) => {
              const target = inboxTarget(n)
              return (
                <div key={n.id} className="group">
                  <small>
                    {n.organization.name} · {new Date(n.createdAt).toLocaleString('ru')}
                  </small>
                  <p>
                    <strong>
                      {!n.readAt && '● '}
                      {n.title}
                    </strong>
                  </p>
                  <p>{n.message}</p>
                  {target && <Row click={() => follow(target)}>Открыть</Row>}
                  <Row
                    click={() =>
                      run(async () => {
                        await perform('mark', {
                          id: n.id,
                          body: { unread: !!n.readAt, organizationId: n.organization.id },
                        })
                        refresh(revision + 1)
                      })
                    }
                  >
                    {n.readAt ? 'Отметить непрочитанным' : 'Прочитано'}
                  </Row>
                </div>
              )
            })}
            {pages.length > 1 && <Row click={() => set(pages.slice(0, -1))}>Предыдущие</Row>}
            {data.nextCursor && <Row click={() => set([...pages, data.nextCursor!])}>Следующие</Row>}
          </>
        )}
      </Load>
    </fieldset>
  )
}
