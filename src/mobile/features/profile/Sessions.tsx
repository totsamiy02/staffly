import { Exit, useAction } from '../../hooks/useAction'
import { useContext, useState } from 'react'
import { perform } from '../../../platform/android'
import { Load } from '../../components/Load'
import { Row } from '../../components/Fields'

export function Sessions() {
  const [version, reload] = useState(0),
    [confirm, ask] = useState('')
  const { busy, error, run } = useAction(),
    exit = useContext(Exit)
  return (
    <fieldset disabled={busy}>
      {error}
      <Row
        click={() => {
          ask('')
          reload(version + 1)
        }}
      >
        Обновить список
      </Row>
      <Load key={version} get={() => perform('sessions')}>
        {({ sessions }) => (
          <>
            {sessions.map((s) => (
              <div className="group" key={s.id}>
                <p>
                  {s.device} · {s.browser} ·{' '}
                  {s.current ? 'Сейчас' : new Date(s.lastUsedAt).toLocaleString('ru')}
                </p>
                {!s.current && (
                  <Row danger click={() => ask(s.id)}>
                    Завершить сеанс
                  </Row>
                )}
              </div>
            ))}
            {sessions.length > 1 && (
              <Row danger click={() => ask('others')}>
                Завершить остальные сеансы
              </Row>
            )}
            <Row danger click={() => ask('all')}>
              Выйти на всех устройствах
            </Row>
            {confirm && (
              <div className="group">
                <p>
                  {confirm === 'all'
                    ? 'Завершить все сеансы, включая текущий?'
                    : confirm === 'others'
                      ? 'Оставить только это устройство?'
                      : 'Завершить сеанс на ' + sessions.find((s) => s.id === confirm)?.device + '?'}
                </p>
                <button
                  className="main"
                  onClick={() =>
                    run(async () => {
                      if (confirm === 'all') {
                        await perform('logoutAll')
                        exit('Все сеансы завершены.')
                        return
                      }
                      if (confirm === 'others') await perform('others')
                      else await perform('revoke', { id: confirm })
                      ask('')
                      reload(version + 1)
                    })
                  }
                >
                  Подтвердить
                </button>
                <Row click={() => ask('')}>Отмена</Row>
              </div>
            )}
          </>
        )}
      </Load>
    </fieldset>
  )
}
