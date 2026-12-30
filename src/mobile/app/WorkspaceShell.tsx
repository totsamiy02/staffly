import { Load } from '../components/Load'
import type { InboxTarget } from '../features/notifications/target'
import { Inbox } from '../features/notifications/Inbox'
import { Exit } from '../hooks/useAction'
import { useEffect, useState } from 'react'
import type { OrganizationSummary } from '../../app/organizations/types'
import { setBars, perform, messageOf, codeOf, type Identity } from '../../platform/android'
import { Brand, Icon } from '../components/controls'
import { useBack } from '../hooks/useBack'
import { Workspace, MenuEditor } from './Dock'
import { Skeleton } from '../components/Load'
import { Picture } from '../components/Images'
import { Row } from '../components/Fields'
import { Invitations, Join } from '../features/organizations/Invitations'
import { Create } from '../features/organizations/Create'
import { Leave } from '../features/organizations/Leave'
import { Account } from '../features/profile/Account'
import { OrganizationCard } from '../features/organizations/OrganizationCard'
import { Entry, CopyId, SessionCount } from '../features/profile/ProfileRows'

const titles = {
  account: 'Настройки аккаунта',
  sessions: 'Устройства',
  logout: 'Выйти из аккаунта?',
  notifications: 'Уведомления',
  profile: 'Изменить данные',
  menu: 'Нижнее меню',
  details: 'Личный профиль',
  password: 'Изменить пароль',
  email: 'Изменить почту',
  yandex: 'Яндекс ID',
  actions: 'Организация',
  alerts: 'Уведомления',
  support: 'Помощь и документы',
  security: 'Безопасность',
  history: 'История входов и действий',
  privacy: 'Мои данные',
  delete: 'Удаление аккаунта',
  create: 'Создание организации',
  join: 'Приглашения',
  leave: 'Выйти из организации?',
}
export type Panel = keyof typeof titles
type Props = { user: Identity; onExit: (notice: string) => void }

export default function WorkspaceShell({ user: initial, onExit }: Props) {
  const [user, update] = useState<Identity & { avatarUrl?: string | null }>(initial)
  const [destination, setDestination] = useState<InboxTarget>()
  const [workspace, enter] = useState('')
  const [point, choose] = useState<string>()
  const [leaveId, leave] = useState('')
  function list() {
    setDestination(undefined)
    remember([])
    enter('')
    choose(undefined)
    setPanel(undefined)
    setRevision((n) => n + 1)
  }

  const [orgs, setOrgs] = useState<OrganizationSummary[]>()
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [panel, setPanel] = useState<Panel>()
  const [unread, setUnread] = useState(false)
  const [leaving, setLeaving] = useState(false)

  const initials = user.displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join('')
    .toUpperCase()
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark')
  const [trail, remember] = useState<Panel[]>([])
  function open(page: Panel) {
    remember((prev) => (panel && panel !== page ? [...prev, panel] : prev))
    setPanel(page)
  }
  function dismiss() {
    setPanel(trail.at(-1))
    remember((prev) => prev.slice(0, -1))
  }
  useBack(
    panel
      ? dismiss
      : workspace
        ? () => {
            if (document.querySelector('dialog[open],.schedule-modal,.member-actions-menu')) {
              document.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
              )
              return
            }
            const back = document.querySelector<HTMLButtonElement>(
              '.rq-back,.rq-menu[aria-expanded=true],.sc-app .sc-menu[aria-expanded=true],.sc-app:not(:has(.sc-links)) .sc-back',
            )
            if (back) {
              back.click()
              return
            }
            const home = document.querySelector<HTMLButtonElement>(
              '.rootScreen:has(.team-app,.sc-app,.rq-app,.ev-app:has(.ev-tabs)) nav button[aria-label="Главная"]',
            )
            if (home) home.click()
            else list()
          }
        : undefined,
  )

  useEffect(() => {
    let active = true
    const reload = () => {
      if (!document.hidden) {
        if (!panel && !document.querySelector('.team-app,.sc-app,.rq-app')) setRevision((n) => n + 1)
        else
          void perform('profile')
            .then(({ user }) => {
              if (active && user.id !== initial.id) onExit('Сменился аккаунт. Войдите снова.')
            })
            .catch((e) => {
              if (active && codeOf(e) === '401') onExit('Сессия завершена. Войдите снова.')
            })
      }
    }
    document.addEventListener('visibilitychange', reload)
    if (panel)
      return () => {
        active = false
        document.removeEventListener('visibilitychange', reload)
      }
    void perform('notifications').then(
      (v) => {
        if (active) setUnread(v.unreadCount > 0)
      },
      () => {},
    )
    if (!workspace)
      void perform('profile')
        .then(({ user: profile }) => {
          if (active && profile.id === initial.id) update(profile)
        })
        .catch(() => {})
    setError('')
    setOrgs(undefined)
    perform('organizations')
      .then((data) => {
        if (active) {
          setOrgs(data.organizations)
          if (workspace && !data.organizations.some((o) => o.id === workspace)) {
            enter('')
            choose(undefined)
            setError('Организация больше недоступна.')
          }
        }
      })
      .catch((e) => {
        if (!active) return
        if (codeOf(e) === '401') onExit('Сессия завершена. Войдите снова.')
        else setError(messageOf(e))
      })
    return () => {
      active = false
      document.removeEventListener('visibilitychange', reload)
    }
  }, [revision, onExit, workspace, panel, initial.id])

  async function logout() {
    setLeaving(true)
    try {
      await perform('logout')
      onExit('')
    } catch {
      onExit('Выполнен выход на телефоне. Завершение сеанса на сервере не подтверждено.')
    }
  }

  function theme() {
    const value = dark ? 'light' : 'dark'
    document.documentElement.dataset.theme = value
    localStorage.setItem('appearance', value)
    setBars(value)
    setDark(!dark)
  }
  const header = (
    <>
      {panel !== 'notifications' && (
        <button
          className={unread ? 'unread' : ''}
          aria-label={panel ? 'Центр уведомлений' : 'Уведомления'}
          onClick={() => open('notifications')}
        >
          <Icon name="bell" />
        </button>
      )}
      <button className="avatar" aria-label="Настройки аккаунта" onClick={() => open('account')}>
        <Picture url={user.avatarUrl} fallback={initials} />
      </button>
    </>
  )
  return (
    <Exit.Provider value={onExit}>
      <main className="orgs work" id="flow">
        <div className="rootScreen" hidden={!!panel}>
          {workspace && !error ? (
            <>
              <Workspace
                key={workspace + revision}
                id={workspace}
                destination={destination?.org === workspace ? destination : undefined}
                user={user}
                list={list}
                header={header}
                point={point}
                choose={choose}
              />
            </>
          ) : (
            <div className="scene listScreen">
              <div className="line">
                <Brand />
                {header}{' '}
              </div>
              <div className="scroll">
                <div className="headingOrg">
                  <h1>Ваши организации</h1>
                  <button
                    hidden={orgs?.length === 0}
                    className="plusOrg"
                    aria-label="Создать организацию"
                    onClick={() => open('create')}
                  >
                    {' '}
                    <Icon name="plus" />
                  </button>
                </div>
                <Invitations done={list} />
                {error ? (
                  <div role="alert" className="emptyOrg">
                    {error}
                    <button className="main" onClick={() => setRevision((n) => n + 1)}>
                      Повторить
                    </button>
                  </div>
                ) : !orgs ? (
                  <Skeleton />
                ) : orgs.length === 0 ? (
                  <div className="emptyOrg">
                    <span className="orglogo">
                      <Icon name="org" />
                    </span>
                    <strong>Первая организация</strong>
                    <small>Создайте свою команду или введите код приглашения.</small>
                    <button className="main" onClick={() => open('create')}>
                      Создать организацию
                    </button>
                  </div>
                ) : (
                  [true, false].map((own) => {
                    const items = orgs.filter((o) => !!o.createdByViewer === own)
                    return (
                      items.length > 0 && (
                        <section key={String(own)}>
                          <div className="sect">{own ? 'Созданные вами' : 'Вы участник'}</div>
                          {items.map((org) => (
                            <div key={org.id} className="orgEntry">
                              <button
                                className="openOrg"
                                onClick={() => {
                                  choose(undefined)
                                  enter(org.id)
                                }}
                              >
                                <OrganizationCard org={org} />
                              </button>
                              {
                                <button
                                  className="moreOrg"
                                  aria-label={'Действия · ' + org.name}
                                  onClick={() => {
                                    leave(org.id)
                                    open('actions')
                                  }}
                                >
                                  <Icon name="more" />
                                </button>
                              }
                            </div>
                          ))}
                        </section>
                      )
                    )
                  })
                )}
                <Row click={() => open('join')}>
                  <Icon name="mail" />
                  Присоединиться по коду
                </Row>
                <button
                  className="smallAction"
                  aria-label="Обновить список"
                  onClick={() => setRevision((n) => n + 1)}
                >
                  <Icon name="refresh" /> Обновить список
                </button>
              </div>
            </div>
          )}
        </div>
        {panel && (
          <div className="page scene" key={panel}>
            <div className="line">
              <button className="headlink" aria-label="Назад" onClick={dismiss}>
                <Icon name="back" />
              </button>
              {header}
            </div>
            <div className="scroll">
              <div className="headingOrg">
                <h1>{titles[panel]}</h1>
              </div>
              {panel === 'account' && (
                <>
                  <button className="profileLink" aria-label="Личный профиль" onClick={() => open('details')}>
                    <span className="face">
                      <Picture url={user.avatarUrl} fallback={initials} />
                    </span>
                    <span>
                      <strong>{user.displayName}</strong>
                      <small className="muted">{user.email}</small>
                    </span>
                    <Icon name="next" />
                  </button>
                  <div className="prefs">
                    <div className="group">
                      <Entry
                        icon="lock"
                        label="Безопасность"
                        note="Почта, пароль и Яндекс ID"
                        click={() => open('security')}
                      />
                      <Entry
                        icon="phone"
                        label="Устройства"
                        note={<SessionCount />}
                        click={() => open('sessions')}
                      />
                      <Entry
                        icon="bell"
                        label="Уведомления"
                        note="Push и электронная почта"
                        click={() => open('alerts')}
                      />
                      <Entry icon="file" label="Мои данные" click={() => open('privacy')} />
                    </div>
                    <div className="group">
                      <label className="switch">
                        <span className="themeIcon">
                          <Icon name={dark ? 'moon' : 'sun'} />
                        </span>
                        Тёмная тема
                        <input type="checkbox" checked={dark} onChange={theme} />
                      </label>
                      <Entry icon="help" label="Помощь и поддержка" click={() => open('support')} />
                    </div>
                  </div>
                  <button className="option danger" onClick={() => open('logout')}>
                    Выйти из аккаунта
                  </button>
                </>
              )}
              {panel === 'actions' &&
                orgs
                  ?.filter((o) => o.id === leaveId)
                  .map((o) => (
                    <section key={o.id}>
                      <OrganizationCard org={o} />
                      <Row
                        click={() => {
                          list()
                          enter(o.id)
                        }}
                      >
                        Открыть организацию
                      </Row>
                      {o.role !== 'OWNER' && (
                        <Row danger click={() => open('leave')}>
                          Выйти из организации
                        </Row>
                      )}
                    </section>
                  ))}
              {panel === 'details' && (
                <Load get={() => perform('profile')}>
                  {({ user: v }) => (
                    <>
                      <div className="me">
                        <span className="face">
                          <Picture url={v.avatarUrl} fallback={initials} />
                        </span>
                        <span>
                          <strong>{v.displayName}</strong>
                          <small className="muted">{v.email}</small>
                        </span>
                      </div>
                      <div className="group">
                        <Entry
                          icon="user"
                          label="Фамилия, имя, отчество"
                          note={
                            [v.lastName, v.firstName, v.middleName].filter(Boolean).join(' ') ||
                            'Добавить имя'
                          }
                          click={() => open('profile')}
                        />
                        <CopyId value={v.publicId} />
                      </div>
                      <div className="sect">Контакты</div>
                      <div className="group">
                        <Entry
                          icon="mail"
                          label="Электронная почта"
                          note={v.email}
                          click={() => open('email')}
                        />
                        <Entry
                          icon="phone"
                          label="Телефон"
                          note={v.phone || 'Добавить телефон'}
                          click={() => open('profile')}
                        />
                      </div>
                      <div className="group">
                        <Entry
                          icon="book"
                          label="О себе"
                          note={v.bio || 'Добавить описание'}
                          click={() => open('profile')}
                        />
                      </div>
                      <button className="main" onClick={() => open('profile')}>
                        Редактировать
                      </button>
                      <div className="sect">Приложение</div>
                      <Entry icon="menu" label="Нижнее меню" click={() => open('menu')} />
                    </>
                  )}
                </Load>
              )}
              {panel === 'security' && (
                <Load get={() => perform('methods')}>
                  {(v) => (
                    <>
                      <div className="sect">Способы входа</div>
                      <div className="prefs">
                        <div className="group">
                          <Entry
                            icon="mail"
                            label="Почта аккаунта"
                            note={user.email}
                            click={() => open('email')}
                          />
                          <Entry
                            icon="lock"
                            label={v.hasPassword ? 'Изменить пароль' : 'Создать пароль'}
                            note={v.hasPassword ? 'Установлен' : 'Ещё не создан'}
                            click={() => open('password')}
                          />
                          <Entry
                            icon="user"
                            label="Яндекс ID"
                            note={v.yandex.connected ? 'Подключён' : 'Не подключён'}
                            click={() => open('yandex')}
                          />
                        </div>
                        <p className="formHint">
                          Почта нужна для входа, восстановления доступа и писем Staffly.
                        </p>
                        <div className="group">
                          <Entry
                            icon="phone"
                            label="Активные сеансы"
                            note={<SessionCount />}
                            click={() => open('sessions')}
                          />
                          <Entry icon="clock" label="Журнал безопасности" click={() => open('history')} />
                        </div>
                      </div>
                      <Entry icon="file" label="Хранение данных и удаление" click={() => open('privacy')} />
                    </>
                  )}
                </Load>
              )}
              {panel === 'privacy' && (
                <Row danger click={() => open('delete')}>
                  Удалить аккаунт
                </Row>
              )}
              {panel === 'logout' && (
                <>
                  <button className="option danger" disabled={leaving} onClick={logout}>
                    Выйти
                  </button>
                  <button className="main" onClick={dismiss}>
                    Отмена
                  </button>
                </>
              )}
              {panel === 'create' && <Create done={list} />}
              {panel === 'join' && <Join done={list} />}
              {panel === 'leave' && (
                <>
                  <b>{orgs?.find((o) => o.id === leaveId)?.name}</b>
                  <Leave id={leaveId} done={list} />
                </>
              )}
              {panel === 'menu' && <MenuEditor user={user.id} />}
              <Account
                panel={panel}
                user={user}
                saved={(v) => {
                  update(v)
                  dismiss()
                }}
              />
              {panel === 'notifications' && (
                <Inbox
                  follow={(target) => {
                    remember([])
                    setDestination(target)
                    enter(target.org)
                    choose(target.point)
                    setError('')
                    setRevision((n) => n + 1)
                    setPanel(undefined)
                  }}
                  join={() => open('join')}
                  alerts={() => open('alerts')}
                />
              )}
            </div>
          </div>
        )}
      </main>
    </Exit.Provider>
  )
}
