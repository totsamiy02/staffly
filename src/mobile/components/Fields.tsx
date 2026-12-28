import { type ReactNode } from 'react'
import { Icon } from './controls'

export function Row({
  children,
  click,
  danger = false,
}: {
  children: ReactNode
  click: () => void
  danger?: boolean
}) {
  return (
    <button type="button" className={'option' + (danger ? ' danger' : '')} onClick={click}>
      {children}
      <Icon name="next" />
    </button>
  )
}
export function Tabs({
  labels,
  index,
  select,
}: {
  labels: string[]
  index: number
  select: (i: number) => void
}) {
  return (
    <div className="segments">
      <i style={{ width: 100 / labels.length + '%', transform: 'translateX(' + index * 100 + '%)' }} />
      {labels.map((l, i) => (
        <button type="button" key={l} aria-pressed={i === index} onClick={() => select(i)}>
          {l}
        </button>
      ))}
    </div>
  )
}
export function Toggle({
  label,
  on,
  change,
  disabled,
}: {
  label: string
  on: boolean
  change: (on: boolean) => void
  disabled?: boolean
}) {
  return (
    <label className="switch">
      {label}
      <input type="checkbox" checked={on} disabled={disabled} onChange={(e) => change(e.target.checked)} />
    </label>
  )
}
