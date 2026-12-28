import { useAction } from '../../hooks/useAction'
import { useState } from 'react'
import { perform } from '../../../platform/android'
import type { PendingInvitation } from '../../../app/organizations/types'
import { Load } from '../../components/Load'

type Props = { done: () => void }
function Preview({ invite }: { invite: PendingInvitation }) {
  return (
    <p>
      <b>{invite.organization.name}</b>
      <br />
      {invite.invitedBy} · до {new Date(invite.expiresAt).toLocaleString('ru')}
    </p>
  )
}
export function Join({ done }: Props) {
  const [code, set] = useState(''),
    [invite, show] = useState<PendingInvitation>()
  const { busy, run, error } = useAction()
  return (
    <fieldset className="fields" disabled={busy}>
      <label>
        Код приглашения
        <input
          value={code}
          placeholder="XXXX-XXXX-XXXX"
          onChange={(e) => {
            show(undefined)
            set(
              e.target.value
                .toUpperCase()
                .replace(/[^A-Z2-9]/g, '')
                .slice(0, 12)
                .match(/.{1,4}/g)
                ?.join('-') || '',
            )
          }}
        />
      </label>
      {invite && <Preview invite={invite} />}
      <button
        disabled={code.length !== 14}
        className="main"
        onClick={() =>
          run(async () => {
            if (!invite) {
              show((await perform('preview', { body: { code } })).invitation)
              return
            }
            await perform('join', { body: { code } })
            done()
          })
        }
      >
        {invite ? 'Вступить' : 'Проверить код'}
      </button>
      {error}
      <Invitations done={done} />
    </fieldset>
  )
}
export function Invitations({ done }: Props) {
  const { busy, run, error } = useAction()
  return (
    <fieldset disabled={busy}>
      {error}{' '}
      <Load get={() => perform('invites')}>
        {({ invitations }) =>
          invitations.map((v) => (
            <div key={v.id} className="group">
              <Preview invite={v} />
              <div className="inviteChoice">
                {(['accept', 'reject'] as const).map((action) => (
                  <button
                    key={action}
                    className="option"
                    onClick={() =>
                      run(async () => {
                        await perform(action, { id: v.id })
                        done()
                      })
                    }
                  >
                    {action === 'accept' ? 'Принять' : 'Отклонить'}
                  </button>
                ))}
              </div>
            </div>
          ))
        }
      </Load>
    </fieldset>
  )
}
