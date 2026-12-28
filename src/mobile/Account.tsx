import { Exit, useAction } from './useAction'
import { useContext, useState } from 'react'
import { perform, type Identity } from '../platform/android'
import { russianPhone } from '../shared/profile-validation'
import { passwordValidationError } from '../app/auth/password-policy'
import { privacyRequestKinds, privacyRequestLabels, privacyStatusLabels } from '../shared/privacy-requests'
import { securityActions } from '../app/security/events'
import type { AuthUser } from '../app/auth/auth-context'
import type { Panel } from './Organizations'
import { Load, Row, Picture, Tabs, Upload } from './WorkspaceUI'
import { LegalLink } from './controls'
import { Alerts } from './Alerts'
type Save = { saved: (v: Identity) => void }
function Profile({ data, saved }: { data: AuthUser } & Save) {
  const { firstName, lastName, middleName, phone, bio, avatarUrl } = data
  const expectedProfile = { firstName, lastName, middleName, phone, bio, avatarUrl }
  const [form, set] = useState({ firstName, lastName, middleName, phone, bio }),
    [avatarUploadId, avatar] = useState<string | null>()
  const { busy, run, error } = useAction()
  const [uploading, pending] = useState(false)
  return (
    <fieldset disabled={busy || uploading} className="fields">
      <div className="me">
        <span className="face">
          <Picture url={avatarUploadId === null ? null : avatarUrl} fallback={data.displayName[0]} />
        </span>
        {data.email} · № {data.publicId}
      </div>
      <Upload
        pending={pending}
        existing={!!avatarUploadId || (!!avatarUrl && avatarUploadId !== null)}
        action="avatar"
        save={avatar}
      />
      {(['lastName', 'firstName', 'middleName', 'phone', 'bio'] as const).map((k, i) => (
        <label key={k}>
          {['Фамилия', 'Имя', 'Отчество', 'Телефон', 'О себе'][i]}
          <input
            maxLength={k === 'bio' ? 500 : 80}
            type={k === 'phone' ? 'tel' : 'text'}
            value={form[k] || ''}
            onChange={(e) => set({ ...form, [k]: e.target.value })}
          />
        </label>
      ))}
      {error}
      <button
        className="main"
        onClick={() =>
          run(async () => {
            const parsed = russianPhone.safeParse(form.phone)
            if (!parsed.success) throw Error(parsed.error.issues[0].message)
            const result = await perform('saveProfile', {
              body: { ...form, phone: parsed.data, avatarUploadId, expectedProfile },
            })
            saved(result.user)
          })
        }
      >
        Сохранить
      </button>
    </fieldset>
  )
}
function Sessions() {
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
function Security() {
  const [tab, set] = useState(0),
    [version, reload] = useState(0),
    [challengeId, challenge] = useState(''),
    [notice, info] = useState('')
  const { busy, error, run } = useAction(),
    exit = useContext(Exit)
  return (
    <fieldset disabled={busy} className="fields">
      <Tabs
        labels={['Пароль', 'Почта', 'Яндекс ID']}
        index={tab}
        select={(i) => {
          if (!challengeId) {
            set(i)
            info('')
          }
        }}
      />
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
function Delete() {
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
function Journal({ privacy }: { privacy: boolean }) {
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
export function Account({ panel, user, saved }: { panel: Panel; user: Identity } & Save) {
  switch (panel) {
    case 'support':
      return (
        <div className="group">
          <p>
            <LegalLink name="contacts">Контакты поддержки</LegalLink>
          </p>
          <p>
            <LegalLink name="guide">Справочник</LegalLink>
          </p>
          <p>
            <LegalLink name="privacy">Политика конфиденциальности</LegalLink>
          </p>
          <p>
            <LegalLink name="terms">Условия использования</LegalLink>
          </p>
          <p>
            <LegalLink name="consent">Согласие на обработку данных</LegalLink>
          </p>
        </div>
      )
    case 'profile':
      return (
        <Load get={() => perform('profile')}>
          {(v) =>
            v.user.id === user.id ? (
              <Profile data={v.user} saved={saved} />
            ) : (
              <p role="alert">Сменился аккаунт.</p>
            )
          }
        </Load>
      )
    case 'security':
      return <Security />
    case 'sessions':
      return <Sessions />
    case 'delete':
      return <Delete />
    case 'history':
    case 'privacy':
      return <Journal privacy={panel === 'privacy'} />
    case 'alerts':
      return <Alerts user={user.id} />
    default:
      return null
  }
}
