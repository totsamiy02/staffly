import { useEffect, useRef, useState } from 'react'
import type { OrganizationSummary } from '../app/organizations/types'
import { plans } from '../app/subscriptions/plans'
import RoleBadge from '../component/ui/role-badge/role-badge'
import { setBars, perform, messageOf, codeOf, type Identity } from '../platform/android'
import { Brand, Icon } from './controls'
import { useBack } from './useBack'

type Panel = 'account' | 'sessions' | 'notifications' | 'logout'
type Props = { user: Identity; onExit: (notice: string) => void }
const titles = {
  account: 'Настройки аккаунта',
  sessions: 'Устройства',
  notifications: 'Уведомления',
  logout: 'Выйти из аккаунта?',
}
const plurals = new Intl.PluralRules('ru')

function OrganizationCard({ org }: { org: OrganizationSummary }) {
  const count = org.memberCount
  const suffix = plurals.select(count)
  const plan = org.subscription?.effectivePlan
  const until = org.subscription?.validUntil
  return (
    <article className="orgrow">
      <span className={'orglogo' + (org.createdByViewer ? '' : ' blue')}>
        {org.name.slice(0, 1).toUpperCase()}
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

export default function Organizations({ user, onExit }: Props) {
  const [orgs, setOrgs] = useState<OrganizationSummary[]>()
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [panel, setPanel] = useState<Panel>()
  const [rows, setRows] = useState<string[]>()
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
  const dismiss = () => setPanel(panel === 'sessions' || panel === 'logout' ? 'account' : undefined)
  useBack(panel ? dismiss : undefined)

  useEffect(() => {
    let active = true
    const reload = () => {
      if (!document.hidden) {
        setPanel(undefined)
        setRevision((n) => n + 1)
      }
    }
    document.addEventListener('visibilitychange', reload)
    setError('')
    setOrgs(undefined)
    perform('organizations')
      .then((data) => {
        if (active) setOrgs(data.organizations)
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
  }, [revision, onExit])

  useEffect(() => {
    if (!panel) {
      dialog.current?.close()
      return
    }
    dialog.current?.showModal()
    let active = true
    if (panel === 'sessions' || panel === 'notifications') {
      setRows(undefined)
      const request =
        panel === 'sessions'
          ? perform('sessions').then(({ sessions }) =>
              sessions.map(
                (s) =>
                  s.device +
                  ' · ' +
                  s.browser +
                  (s.current ? ' · Сейчас' : ' · ' + new Date(s.lastUsedAt).toLocaleDateString('ru-RU')),
              ),
            )
          : perform('notifications').then(({ notifications }) =>
              notifications.map((n) => n.title + ' · ' + n.message),
            )
      request
        .then((items) => {
          if (active) setRows(items)
        })
        .catch((e) => {
          if (!active) return
          if (codeOf(e) === '401') onExit('Сессия завершена. Войдите снова.')
          else setRows([messageOf(e)])
        })
    }
    return () => {
      active = false
    }
  }, [panel, onExit])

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
  return (
    <main className="orgs" id="flow">
      <div className="line">
        <Brand />
        <button aria-label="Уведомления" onClick={() => setPanel('notifications')}>
          <Icon name="bell" />
        </button>
        <button className="avatar" aria-label="Настройки аккаунта" onClick={() => setPanel('account')}>
          {initials}
        </button>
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
        <p role="status">Загружаем организации…</p>
      ) : orgs.length === 0 ? (
        <div className="emptyOrg">
          <span className="orglogo">
            <Icon name="org" />
          </span>
          <strong>У вас пока нет организаций</strong>
          <small>После создания организации или принятия приглашения на сайте обновите список.</small>
        </div>
      ) : (
        [true, false].map((own) => {
          const items = orgs.filter((o) => Boolean(o.createdByViewer) === own)
          return (
            items.length > 0 && (
              <section key={String(own)}>
                <h2 className="sect">{own ? 'Созданные вами' : 'Вас пригласили'}</h2>
                {items.map((o) => (
                  <OrganizationCard key={o.id} org={o} />
                ))}
              </section>
            )
          )
        })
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
          <div className="panelContent">
            <div className="sheetHeading">
              {(panel === 'sessions' || panel === 'logout') && (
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
                  <span className="face">{initials}</span>
                  <span>
                    <strong>{user.displayName}</strong>
                    <small>{user.email}</small>
                  </span>
                </div>
                <div className="group">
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
            {(panel === 'sessions' || panel === 'notifications') &&
              (!rows ? (
                <p>Загрузка…</p>
              ) : rows.length ? (
                rows.map((r, i) => <p key={i}>{r}</p>)
              ) : (
                <p>Пока ничего нет</p>
              ))}
          </div>
        )}
      </dialog>
    </main>
  )
}
