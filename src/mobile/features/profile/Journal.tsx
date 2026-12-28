import { useAction } from '../../hooks/useAction'
import { useState } from 'react'
import { perform } from '../../../platform/android'
import {
  privacyRequestKinds,
  privacyRequestLabels,
  privacyStatusLabels,
} from '../../../shared/privacy-requests'
import { securityActions } from '../../../app/security/events'
import { Load } from '../../components/Load'
import { LegalLink } from '../../components/controls'

export function Journal({ privacy }: { privacy: boolean }) {
  const [page, set] = useState(1),
    [submissionKey, renew] = useState(() => crypto.randomUUID())
  const { busy, run, error } = useAction()
  function pages(more: boolean) {
    return (
      <div className="editItem">
        <button disabled={page === 1} onClick={() => set(page - 1)}>
          ←
        </button>
        {page}
        <button disabled={!more} onClick={() => set(page + 1)}>
          →
        </button>
      </div>
    )
  }
  if (!privacy)
    return (
      <Load key={page} get={() => perform('history', { page })}>
        {(v) => (
          <>
            {v.entries.map((e) => (
              <div key={e.id} className="group">
                {securityActions[e.action]}
                <small>
                  {new Date(e.createdAt).toLocaleString('ru')} ·{' '}
                  {{ SUCCEEDED: 'Успешно', FAILED: 'Ошибка', DENIED: 'Отказ' }[e.outcome]}
                </small>
              </div>
            ))}
            {pages(page < v.pagination.pages)}
          </>
        )}
      </Load>
    )
  return (
    <>
      <div className="group">
        <details>
          <summary>Как хранятся данные</summary>
          <Load get={() => perform('lifecycle')}>
            {({ policy }) => (
              <>
                <p>{policy.departure}</p>
                <p>{policy.account}</p>
                <p>{policy.organization}</p>
                <p>{policy.archives}</p>
                <p>
                  История безопасности — {policy.securityHistoryDays} дн. Резервные копии —{' '}
                  {policy.backupDays} дн.
                </p>
              </>
            )}
          </Load>
        </details>
        <LegalLink name="privacy">Политика конфиденциальности</LegalLink> ·{' '}
        <LegalLink name="terms">Условия</LegalLink> · <LegalLink name="consent">Согласие</LegalLink>
      </div>
      <form
        className="fields"
        onSubmit={(e) => {
          e.preventDefault()
          const f = e.currentTarget,
            fields = new FormData(f)
          void run(async () => {
            await perform('submit', {
              body: { submissionKey, kind: fields.get('kind'), comment: fields.get('comment') },
            })
            renew(crypto.randomUUID())
            set(1)
            f.reset()
          })
        }}
      >
        <label>
          Обращение
          <select name="kind">
            {privacyRequestKinds.map((k) => (
              <option key={k} value={k}>
                {privacyRequestLabels[k]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Комментарий
          <textarea name="comment" maxLength={1000} />
        </label>
        {error}
        <button className="main" disabled={busy}>
          Отправить
        </button>
      </form>
      <Load key={submissionKey + page} get={() => perform('privacy', { page })}>
        {(v) => (
          <>
            {v.requests.map((r) => (
              <p key={r.id}>
                {privacyRequestLabels[r.kind]} · {privacyStatusLabels[r.status]}
                <br />
                {r.comment}
                <br />
                {r.result}
              </p>
            ))}
            {pages(v.hasMore)}
          </>
        )}
      </Load>
    </>
  )
}
