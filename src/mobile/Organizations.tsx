import { Inbox } from './Inbox'
import { Exit } from './useAction'
import { useEffect, useRef, useState } from 'react'
import type { OrganizationSummary } from '../app/organizations/types'
import { plans } from '../app/subscriptions/plans'
import RoleBadge from '../component/ui/role-badge/role-badge'
import { setBars, perform, messageOf, codeOf, type Identity } from '../platform/android'
import { Brand, Icon } from './controls'
import { useBack } from './useBack'

import { Workspace, MenuEditor } from './Dock'
import { Skeleton, Picture, Row } from './WorkspaceUI'
import { Create, Join, Leave } from './OrganizationForms'
import { Account } from './Account'
import './workspace.css'
const titles = {
  account: 'Настройки аккаунта',
  sessions: 'Устройства',
  logout: 'Выйти из аккаунта?',
  notifications: 'Уведомления',
  profile: 'Личные данные',
  menu: 'Нижнее меню',
  alerts: 'Оповещения',
  support: 'Помощь и документы',
  security: 'Безопасность',
  history: 'История входов и действий',
  privacy: 'Мои данные',
  delete: 'Удаление аккаунта',
  create: 'Создать организацию',
  join: 'Приглашения',
  leave: 'Выйти из организации?',
}
export type Panel = keyof typeof titles
type Props = { user: Identity; onExit: (notice: string) => void }
const plurals = new Intl.PluralRules('ru')

function OrganizationCard({ org }: { org: OrganizationSummary }) {
  const count = org.memberCount
  const suffix = plurals.select(count)
  const plan = org.subscription?.effectivePlan
  const until = org.subscription?.validUntil
  return (
    <article className="orgrow">
      <span className={'orglogo' + (org.createdByViewer ? '' : ' blue')}>
        <Picture url={org.logoUrl} fallback={org.name.slice(0, 1).toUpperCase()} />
      </span>
      <div>
        <strong>{org.name}</strong>
        <small>
          {org.industry && org.industry + ' · '}
          {count} {suffix === 'one' ? 'участник' : suffix === 'few' ? 'участника' : 'участников'}
        </small>
        <div className="tags">
          <RoleBadge role={org.role} />
          {plan && <b className={plan === 'BUSINESS' ? 'plan' : ''}>{plans[plan].name}</b>}
        </div>
        {org.service?.state === 'SUSPENDED' ? (
          <small>Работа приостановлена</small>
        ) : (
          until && <small>До {new Date(until).toLocaleDateString('ru-RU')}</small>
        )}
      </div>
    </article>
  )
}

export default function Organizations({ user: initial, onExit }: Props) {
  const [user, update] = useState<Identity & { avatarUrl?: string | null }>(initial)
  const [workspace, enter] = useState('')
  const [point, choose] = useState<string>()
  const [leaveId, leave] = useState('')
  function list() {
    enter('')
    choose(undefined)
    setPanel(undefined)
    setRevision((n) => n + 1)
  }

  const [orgs, setOrgs] = useState<OrganizationSummary[]>()
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [panel, setPanel] = useState<Panel>()
  const [leaving, setLeaving] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const initials = user.displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join('')
    .toUpperCase()
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark')
  const dismiss = () =>
    setPanel(
      panel && !['account', 'create', 'join', 'notifications', 'leave'].includes(panel)
        ? 'account'
        : undefined,
    )
  useBack(panel ? dismiss : workspace ? list : undefined)

  useEffect(() => {
    let active = true
    const reload = () => {
      if (!document.hidden) {
        if (!panel) setRevision((n) => n + 1)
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

  useEffect(() => {
    if (!panel) {
      dialog.current?.close()
      return
    }
    dialog.current?.showModal()
    dialog.current?.scrollTo(0, 0)
  }, [panel])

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
      <button aria-label="Уведомления" onClick={() => setPanel('notifications')}>
        <Icon name="bell" />
      </button>
      <button className="avatar" aria-label="Настройки аккаунта" onClick={() => setPanel('account')}>
        <Picture url={user.avatarUrl} fallback={initials} />
      </button>
    </>
  )
  const back = panel && !['account', 'create', 'join', 'notifications', 'leave'].includes(panel)
  return (
    <Exit.Provider value={onExit}>
      <main className="orgs" id="flow">
        {workspace && !error ? (
          <>
            <button className="listBack" onClick={list}>
              ‹ Организации
            </button>
            <Workspace
              key={workspace + revision}
              id={workspace}
              user={user.id}
              list={list}
              header={header}
              point={point}
              choose={choose}
            />
          </>
        ) : (
          <div className="scene">
            <div className="line">
              <Brand />
              {header}{' '}
            </div>
            <div className="overline">Рабочее пространство</div>
            <div className="headingOrg">
              <h1>Ваши организации</h1>
              <button aria-label="Обновить список" onClick={() => setRevision((n) => n + 1)}>
                <Icon name="refresh" />
              </button>
            </div>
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
                <strong>У вас пока нет организаций</strong>
                <small>Создайте организацию или войдите по приглашению.</small>
              </div>
            ) : (
              [true, false].map((own) => {
                const items = orgs.filter((o) => !!o.createdByViewer === own)
                return (
                  items.length > 0 && (
                    <section key={String(own)}>
                      <h3>{own ? 'Мои организации' : 'Участие'}</h3>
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
                          {org.role !== 'OWNER' && (
                            <button
                              className="moreOrg"
                              aria-label={'Выйти из ' + org.name}
                              onClick={() => {
                                leave(org.id)
                                setPanel('leave')
                              }}
                            >
                              •••
                            </button>
                          )}
                        </div>
                      ))}
                    </section>
                  )
                )
              })
            )}
            <button className="main" onClick={() => setPanel('create')}>
              Создать организацию
            </button>
            <Row click={() => setPanel('join')}>Вступить по приглашению</Row>
          </div>
        )}
        <dialog
          ref={dialog}
          className="orgPanel"
          aria-labelledby="sheetTitle"
          onCancel={(e) => {
            e.preventDefault()
            dismiss()
          }}
          onClick={(e) => {
            if (e.target === dialog.current) setPanel(undefined)
          }}
        >
          {panel && (
            <div className="panelContent scene" key={panel}>
              <div className="sheetHeading">
                {back && (
                  <button aria-label="Назад" onClick={dismiss}>
                    <Icon name="back" />
                  </button>
                )}
                <strong id="sheetTitle">{titles[panel]}</strong>
                <button aria-label="Закрыть" onClick={() => setPanel(undefined)}>
                  <Icon name="close" />
                </button>
              </div>
              {panel === 'account' && (
                <>
                  <div className="me">
                    <span className="face">
                      <Picture url={user.avatarUrl} fallback={initials} />
                    </span>
                    <span>
                      <strong>{user.displayName}</strong>
                      <small>{user.email}</small>
                    </span>
                  </div>
                  <div className="group">
                    <Row click={() => setPanel('profile')}>
                      <Icon name="user" />
                      Личные данные
                    </Row>
                    <Row click={() => setPanel('security')}>
                      <Icon name="lock" />
                      Безопасность
                    </Row>
                    <Row click={() => setPanel('history')}>История действий</Row>
                    <Row click={() => setPanel('privacy')}>Мои данные</Row>
                    <Row click={() => setPanel('delete')} danger>
                      Удалить аккаунт
                    </Row>
                  </div>
                  <h3>Приложение</h3>
                  <div className="group">
                    <Row click={() => setPanel('alerts')}>
                      <Icon name="bell" />
                      Оповещения
                    </Row>
                    <Row click={() => setPanel('menu')}>Нижнее меню</Row>
                    <Row click={list}>Мои организации</Row>
                    <Row click={() => setPanel('support')}>Помощь и документы</Row>
                    <button className="option" onClick={() => setPanel('sessions')}>
                      <Icon name="lock" />
                      Устройства
                      <Icon name="next" />
                    </button>
                    <label className="switch">
                      Тёмная тема
                      <input type="checkbox" checked={dark} onChange={theme} />
                    </label>
                  </div>
                  <button className="option danger" onClick={() => setPanel('logout')}>
                    Выйти из аккаунта
                  </button>
                </>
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
                <Inbox join={() => setPanel('join')} alerts={() => setPanel('alerts')} />
              )}
            </div>
          )}
        </dialog>
      </main>
    </Exit.Provider>
  )
}
