import type { InboxTarget } from '../features/notifications/target'
import { Brand, Icon, LegalLink } from '../components/controls'
import { useEffect, useRef } from 'react'
import { plans } from '../../app/subscriptions/plans'
import { lazy, Suspense } from 'react'
import type { Identity } from '../../platform/android'
import { useState } from 'react'
import { canAccess } from '../../app/access/catalog'
import { modulePermissions } from '../../app/access/modules'
import type { OrganizationSummary } from '../../app/organizations/types'
import { perform } from '../../platform/android'
import { Load } from '../components/Load'
import { Row } from '../components/Fields'

const Employees = lazy(() => import('../features/employees/Employees'))
const names = {
  '': 'Главная',
  schedule: 'Расписание',
  requests: 'Заявки',
  settings: 'Настройки',
  more: 'Ещё',
  employees: 'Сотрудники',
  events: 'События',
  documents: 'Документы',
}
type Item = keyof typeof names
const modules = Object.keys(names) as Item[]
const defaults = modules.slice(0, 5)
function order(user: string): Item[] {
  try {
    const saved: Item[] = JSON.parse(localStorage.getItem('dock:' + user) || 'null')
    if (
      Array.isArray(saved) &&
      saved.length <= 5 &&
      saved.includes('more') &&
      new Set(saved).size === saved.length &&
      saved.every((x) => modules.includes(x))
    )
      return saved
  } catch {
    return defaults
  }
  return defaults
}
const symbols = {
  '': 'home',
  schedule: 'cal',
  requests: 'list',
  settings: 'gear',
  more: 'more',
  employees: 'user',
  events: 'cal',
  documents: 'file',
} as const
function SymbolOf({ item }: { item: Item }) {
  return <Icon name={symbols[item]} />
}
export function MenuEditor({ user }: { user: string }) {
  const [items, set] = useState(() => order(user))
  function update(next: Item[]) {
    localStorage.setItem('dock:' + user, JSON.stringify(next))
    set(next)
  }
  function swap(i: number, j: number) {
    const next = items.slice()
    ;[next[i], next[j]] = [next[j], next[i]]
    update(next)
  }
  return (
    <>
      <p>До пяти разделов. Недоступные по роли пункты будут скрыты.</p>
      <div className="group">
        {items.map((x, i) => (
          <div key={x} className="editItem">
            <SymbolOf item={x} />
            <span>{names[x]}</span>
            <button aria-label={'Выше ' + names[x]} disabled={!i} onClick={() => swap(i, i - 1)}>
              ↑
            </button>
            <button
              aria-label={'Ниже ' + names[x]}
              disabled={i === items.length - 1}
              onClick={() => swap(i, i + 1)}
            >
              ↓
            </button>
            <button
              disabled={x === 'more'}
              aria-label={'Скрыть ' + names[x]}
              onClick={() => update(items.filter((y) => y !== x))}
            >
              −
            </button>
          </div>
        ))}
      </div>
      <h3>В разделе «Ещё»</h3>
      {modules
        .filter((x) => !items.includes(x))
        .map((x) => (
          <button
            key={x}
            className="option"
            disabled={items.length >= 5}
            onClick={() => update([...items, x])}
          >
            ＋ {names[x]}
          </button>
        ))}
      <Row click={() => update(defaults)}>Восстановить порядок</Row>
    </>
  )
}

function WorkspaceDialog({
  close,
  children,
  label,
  menu = false,
}: {
  close: () => void
  children: React.ReactNode
  label: string
  menu?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
      }
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [close])
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={menu ? 'moreLayer' : 'planLayer'}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      {children}
    </dialog>
  )
}
export function Workspace({
  destination,
  id,
  user,
  list,
  header,
  point,
  choose,
}: {
  destination?: InboxTarget
  id: string
  user: Identity
  list: () => void
  header: React.ReactNode
  point?: string
  choose: (p: string) => void
}) {
  const [target, setTarget] = useState(destination?.url ?? '')
  const [page, set] = useState<Item>(destination?.module ?? ''),
    [popup, show] = useState<'more' | 'plan'>(),
    [expanded, expand] = useState(false)
  function close() {
    show(undefined)
    expand(false)
  }
  function navigate(x: Item) {
    close()
    setTarget('')
    set(x)
  }
  return (
    <Load
      key={id + point}
      get={async () => {
        const points = (await perform('locations', { id })).locations.filter(
          (p) => !p.archivedAt && p.organizationId === id,
        )
        const selected = point ? points.find((p) => p.id === point) : points[0]
        if (point && !selected) throw Error('Точка недоступна.')
        const { organization: org } = await perform('workspace', {
          id,
          ...(selected ? { point: selected.id } : {}),
        })
        if (org.id !== id || (selected && org.locationId && org.locationId !== selected.id))
          throw Error('Обновите список точек.')
        return { org, points, selected }
      }}
    >
      {({ org, points, selected }) => {
        const allowed = (x: Item) => canShow(org, x)
        const pinned = order(user.id).filter(allowed),
          active = allowed(page) ? page : ''
        const current = pinned.includes(active) ? active : 'more'

        const plan = org.subscription?.effectivePlan
        const until = org.subscription?.validUntil
        return (
          <>
            <div className="line workspace-line">
              <Brand />
              {plan && (
                <button
                  className="plan"
                  aria-label={'Тариф · ' + plans[plan].name}
                  onClick={() => show('plan')}
                >
                  {plans[plan].name}
                </button>
              )}
              {header}
            </div>
            {popup === 'plan' && plan && (
              <WorkspaceDialog label="Тариф" close={close}>
                <section className="planSheet">
                  <div>
                    <strong>Тариф «{plans[plan].name}»</strong>
                    <button aria-label="Закрыть" onClick={close}>
                      <Icon name="close" />
                    </button>
                  </div>
                  <small>
                    {org.name} · {org.memberCount} чел.
                    {until &&
                      ' · до ' + new Date(until).toLocaleDateString('ru-RU', { timeZone: org.timezone })}
                  </small>
                  {allowed('settings') && (
                    <button className="main" onClick={() => navigate('settings')}>
                      Настройки организации
                    </button>
                  )}
                </section>
              </WorkspaceDialog>
            )}
            {popup === 'more' && (
              <WorkspaceDialog label="Ещё" close={close} menu>
                <div className="moreBox">
                  <button
                    className="placeCard point"
                    disabled={points.length < 2}
                    aria-expanded={expanded}
                    onClick={() => expand(!expanded)}
                  >
                    <Icon name="mapMarker" />
                    <span>
                      <small>{org.name}</small>
                      <strong>{selected?.name || 'Нет доступных точек'}</strong>
                    </span>
                    {points.length > 1 && <Icon name="down" />}
                  </button>
                  {expanded && (
                    <div className="places">
                      {points.map((p) => (
                        <button
                          key={p.id}
                          aria-pressed={p.id === selected?.id}
                          onClick={() => {
                            close()
                            if (p.id !== selected?.id) {
                              setTarget('')
                              choose(p.id)
                            }
                          }}
                        >
                          <span>{p.name}</span>
                          {p.id === selected?.id && <Icon name="ok" />}
                        </button>
                      ))}
                    </div>
                  )}
                  {modules
                    .filter((x) => allowed(x) && !pinned.includes(x))
                    .map((x) => (
                      <button
                        key={x}
                        aria-current={x === active ? 'page' : undefined}
                        onClick={() => navigate(x)}
                      >
                        <SymbolOf item={x} />
                        <span>{names[x]}</span>
                      </button>
                    ))}
                  <div className="moreTools">
                    <LegalLink name="guide">
                      <Icon name="book" />
                      Справочник
                    </LegalLink>
                    <button
                      onClick={() => {
                        close()
                        list()
                      }}
                    >
                      <Icon name="org" />
                      Сменить организацию
                    </button>
                  </div>
                </div>
              </WorkspaceDialog>
            )}
            <div className="scene" key={active}>
              {active === 'employees' || active === 'schedule' || active === 'requests' || active === 'events' || (active === '' && allowed('events')) ? (
                <Suspense fallback={<p role="status">Загрузка…</p>}>
                  <Employees
                    key={org.id + org.locationId}
                    organization={org}
                    user={user}
                    section={active}
                    target={target}
                    choose={(id, url) => {
                      setTarget(url)
                      choose(id)
                    }}
                    go={(next, url) => {
                      setTarget(url)
                      set(next)
                    }}
                  />
                </Suspense>
              ) : (
                <h1>{names[active]}</h1>
              )}
            </div>
            <nav
              className="tabs"
              style={
                {
                  '--index': pinned.indexOf(current),
                  '--others': Math.max(1, pinned.length - 1),
                } as React.CSSProperties
              }
              aria-label="Навигация"
            >
              {pinned.map((x) => (
                <button
                  key={x}
                  aria-label={names[x]}
                  className={x === current ? 'active' : ''}
                  aria-current={x === current ? 'page' : undefined}
                  aria-expanded={x === 'more' ? popup === 'more' : undefined}
                  aria-haspopup={x === 'more' ? 'dialog' : undefined}
                  onClick={() => (x === 'more' ? show('more') : navigate(x))}
                >
                  <SymbolOf item={x} />
                  <span>{names[x]}</span>
                </button>
              ))}
            </nav>
          </>
        )
      }}
    </Load>
  )
}
function canShow(org: OrganizationSummary, item: Item) {
  if (item === '' || item === 'more') return true
  if (item === 'settings') return ['ADMIN', 'OWNER'].includes(org.organizationRole ?? org.role)
  return modulePermissions[item].some((p) => canAccess(org, p))
}
