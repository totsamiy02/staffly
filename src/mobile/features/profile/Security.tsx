import { Exit, useAction } from '../../hooks/useAction'
import { useContext, useState } from 'react'
import { perform } from '../../../platform/android'
import { passwordValidationError } from '../../../app/auth/password-policy'
import { Load } from '../../components/Load'
import { Row } from '../../components/Fields'

export function Security({ tab }: { tab: number }) {
  const [version, reload] = useState(0),
    [challengeId, challenge] = useState(''),
    [notice, info] = useState('')
  const { busy, error, run } = useAction(),
    exit = useContext(Exit)
  return (
    <fieldset disabled={busy} className="fields">
      <Load key={version} get={() => perform('methods')}>
        {({ hasPassword, yandex }) => (
          <>
            {tab === 2 && <p>{yandex.connected ? 'Подключён ' + (yandex.email || '') : 'Нет подключения'}</p>}
            {!hasPassword || (tab === 2 && !yandex.connected) ? (
              <>
                <p>Для подтверждения через Яндекс ID войдите в этот же аккаунт в браузере.</p>
                <Row
                  click={() =>
                    run(async () => {
                      await perform('accountSite')
                    })
                  }
                >
                  Открыть безопасность на сайте
                </Row>
                <Row click={() => reload(version + 1)}>Обновить</Row>
              </>
            ) : (
              <form
                key={tab + challengeId + version}
                onSubmit={(e) => {
                  e.preventDefault()
                  const fields = new FormData(e.currentTarget),
                    value = (k: string) => String(fields.get(k) || '')
                  void run(async () => {
                    info('')
                    const currentPassword = value('current')
                    if (tab === 0) {
                      const newPassword = value('next'),
                        issue = passwordValidationError(newPassword)
                      if (issue) throw Error(issue)
                      if (value('repeat') !== newPassword) throw Error('Пароли не совпадают.')
                      await perform('password', { body: { currentPassword, newPassword } })
                      info('Пароль изменён. Другие сеансы завершены.')
                    } else if (tab === 1) {
                      if (!challengeId) {
                        challenge(
                          (await perform('emailStart', { body: { currentPassword, email: value('email') } }))
                            .challengeId,
                        )
                        return
                      }
                      await perform('emailConfirm', { body: { challengeId, code: value('code') } })
                      exit('Почта изменена. Войдите снова.')
                      return
                    } else {
                      await perform('unlink', { body: { currentPassword } })
                      info('Яндекс ID отключён.')
                    }
                    reload(version + 1)
                  })
                }}
              >
                {challengeId ? (
                  <>
                    <label>
                      Код из письма
                      <input name="code" inputMode="numeric" pattern="[0-9]{6}" required />
                    </label>
                    <Row
                      click={() =>
                        run(async () => {
                          await perform('emailCancel', { body: { challengeId } })
                          challenge('')
                        })
                      }
                    >
                      Отменить смену почты
                    </Row>
                  </>
                ) : (
                  <>
                    {tab === 1 && (
                      <label>
                        Новая почта
                        <input type="email" name="email" required />
                      </label>
                    )}
                    <label>
                      Текущий пароль
                      <input name="current" type="password" required />
                    </label>
                    {tab === 0 && (
                      <>
                        <label>
                          Новый пароль
                          <input name="next" type="password" required />
                        </label>
                        <label>
                          Повторите пароль
                          <input name="repeat" type="password" required />
                        </label>
                      </>
                    )}
                  </>
                )}
                <button className="main">
                  {tab === 0
                    ? 'Изменить пароль'
                    : tab === 2
                      ? 'Отключить Яндекс ID'
                      : challengeId
                        ? 'Подтвердить'
                        : 'Получить код'}
                </button>
              </form>
            )}
          </>
        )}
      </Load>
      {notice && <p role="status">{notice}</p>}
      {error}
    </fieldset>
  )
}
