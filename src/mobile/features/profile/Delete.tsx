import { Exit, useAction } from '../../hooks/useAction'
import { useContext, useState } from 'react'
import { perform } from '../../../platform/android'
import { Load } from '../../components/Load'

export function Delete() {
  const [challengeId, set] = useState(''),
    [code, change] = useState('')
  const { busy, error, run } = useAction(),
    exit = useContext(Exit)
  return (
    <Load get={() => perform('lifecycle')}>
      {(v) =>
        v.ownedOrganizations > 0 ? (
          'Передайте владение организациями перед удалением.'
        ) : (
          <fieldset className="fields" disabled={busy}>
            <p>{v.policy.account}</p>
            {challengeId && (
              <label>
                Код из письма
                <input
                  value={code}
                  inputMode="numeric"
                  onChange={(e) => change(e.target.value.replace(/\D/g, '').slice(0, 6))}
                />
              </label>
            )}
            {error}
            <button
              className="option danger"
              disabled={!!challengeId && code.length !== 6}
              onClick={() =>
                run(async () => {
                  if (!challengeId) {
                    set((await perform('deleteStart', { body: { confirm: true } })).challengeId)
                    return
                  }
                  await perform('deleteConfirm', { body: { confirm: true, challengeId, code } })
                  exit('Аккаунт удалён.')
                })
              }
            >
              {challengeId ? 'Удалить навсегда' : 'Получить код удаления'}
            </button>
          </fieldset>
        )
      }
    </Load>
  )
}
