import { lazy, Suspense } from 'react'
import type { Identity } from '../../platform/android'
import { useState } from 'react'
import { canAccess } from '../../app/access/catalog'
import { modulePermissions } from '../../app/access/modules'
import type { OrganizationSummary, OrganizationLocation } from '../../app/organizations/types'
import ModuleIcon from '../../component/ui/module-icon'
import { perform } from '../../platform/android'
import { Load } from '../components/Load'
import { Row } from '../components/Fields'

const Employees = lazy(() => import('../features/employees/Employees'))
const names = {
  '': 'Главная',
  schedule: 'График',
  requests: 'Заявки',
  more: 'Ещё',
  settings: 'Настройки',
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
function SymbolOf({ item }: { item: Item }) {
  return item === 'more' ? (
    <svg viewBox="0 0 24 24" fill="currentColor">
      {[5, 12, 19].map((x) => (
        <circle key={x} cx={x} cy="12" r="2" />
      ))}
    </svg>
  ) : (
    <ModuleIcon section={item} />
  )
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
const tones = { teal: '#19877f', cyan: '#2686b8', rose: '#cb5173', clay: '#b0673b' }
function dot(p: OrganizationLocation) {
  return (
    <i
      className="pointDot"
      style={{
        background: p.color?.startsWith('#') ? p.color : tones[p.color as keyof typeof tones] || tones.teal,
      }}
    />
  )
}
export function Workspace({
  id,
  user,
  list,
  header,
  point,
  choose,
}: {
  id: string
  user: Identity
  list: () => void
  header: React.ReactNode
  point?: string
  choose: (p: string) => void
}) {
  const [page, set] = useState<Item>(''),
    [open, toggle] = useState(false)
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
        return (
          <>
            <div className="line">
              <button
                className="point"
                disabled={points.length < 2}
                onClick={() => toggle(!open)}
                aria-expanded={open}
              >
                {selected && dot(selected)}
                <span>{selected?.name || org.name}</span>
                {points.length > 1 && '⌄'}
              </button>
              {header}
            </div>
            {open && (
              <div className="group pop">
                {points.map((p) => (
                  <Row
                    key={p.id}
                    click={() => {
                      toggle(false)
                      if (active !== 'employees') set('')
                      choose(p.id)
                    }}
                  >
                    {dot(p)}
                    {p.name}
                  </Row>
                ))}
              </div>
            )}
            <div className="scene" key={active}>
              <div className="overline">{org.name}</div>
              {active === 'employees' ? (
                <Suspense fallback={<p role="status">Загружаем сотрудников…</p>}>
                  <Employees
                    back={() => set('more')}
                    key={org.id + org.locationId}
                    organization={org}
                    user={user}
                  />
                </Suspense>
              ) : (
                <h1>{names[active]}</h1>
              )}
              {active === 'more' && (
                <div className="group">
                  {modules
                    .filter((x) => allowed(x) && !pinned.includes(x))
                    .map((x) => (
                      <Row key={x} click={() => set(x)}>
                        <SymbolOf item={x} />
                        {names[x]}
                      </Row>
                    ))}
                  <Row click={list}>
                    <ModuleIcon section="organization" />
                    Сменить организацию
                  </Row>
                </div>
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
                  onClick={() => {
                    toggle(false)
                    set(x)
                  }}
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
