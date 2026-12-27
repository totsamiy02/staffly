import { useEffect, useId, useRef, useState } from 'react'
import type { LocationColor } from '../../../shared/organization-profile.ts'
import { locationAccent } from '../../../app/organizations/format.ts'
import './location-switcher.scss'

type Point = { id: string; color?: LocationColor | null; name: string; address?: string | null; archivedAt?: string | null }
type Props = {
  points: Point[]
  value: string
  onChange: (id: string) => void
  onOpen?: () => void
  totalPoints?: number
  compact?: boolean
  variant?: 'workspace'
}

function searchText(value: string) {
  return value.trim().toLocaleLowerCase('ru').replaceAll('ё', 'е')
}

function compactPointName(name: string, names: string[]) {
  const words = name.trim().split(/\s+/)
  const peers = names.filter(value => value !== name && value.trim().startsWith(`${words[0]} `))
  if (!peers.length) return name
  let shared = words.length - 1
  while (shared > 0) {
    const prefix = `${words.slice(0, shared).join(' ')} `
    if (peers.every(peer => peer.trim().startsWith(prefix))) return name.trim().slice(prefix.length).replace(/^[«„"]|[»“"]$/g, '')
    shared--
  }
  return name
}

export default function LocationSwitcher({ points, value, onChange, onOpen, totalPoints = points.length, compact = false, variant }: Props) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const host = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const id = useId()
  const selected = points.find(point => point.id === value)
  const pointName = selected?.name ?? 'Выберите точку'
  const shortName = variant === 'workspace' ? compactPointName(pointName, points.map(point => point.name)) : pointName
  const pointWord = new Intl.PluralRules('ru-RU').select(totalPoints)
  const count = `${totalPoints} ${pointWord === 'one' ? 'точка' : pointWord === 'few' ? 'точки' : 'точек'}`
  const shortList = variant === 'workspace' && points.length <= 2

  useEffect(() => {
    if (!open) return
    const focus = input.current ?? list.current?.querySelector<HTMLButtonElement>('[aria-pressed=true], button')
    focus?.focus({ preventScroll: true })
    const outside = (event: PointerEvent) => { if (!host.current?.contains(event.target as Node)) setOpen(false) }
    const otherOpened = (event: Event) => { if ((event as CustomEvent<string>).detail !== id) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('staffly:popover-open', otherOpened)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('staffly:popover-open', otherOpened)
    }
  }, [open, id])

  function select(point: Point) {
    onChange(point.id)
    setOpen(false)
    setSearch('')
    trigger.current?.focus({ preventScroll: true })
  }

  if (!variant && points.length <= 4 && !compact) return <div className="location-switcher location-switcher--inline" role="group" aria-label="Точки организации">
    {points.map(point => <button className="location-choice" type="button" key={point.id} title={point.name} aria-label={point.name}
      {...locationAccent(point.id, point.color)} aria-pressed={point.id === value} onClick={() => select(point)}>
      <span className="location-choice__dot" /><span>{point.name}</span>{point.archivedAt && <small>Закрыта</small>}
    </button>)}
  </div>

  const label = <>
    <span className="location-choice__dot" {...locationAccent(value, selected?.color)} />
    <span className="location-switcher__label"><strong>{shortName === pointName ? pointName : <><span className="location-switcher__full-name">{pointName}</span><span className="location-switcher__short-name" aria-hidden="true">{shortName}</span></>}</strong>{!variant && <small>{count} организации</small>}</span>
  </>
  if (variant === 'workspace' && points.length <= 1) return <div className="location-switcher location-switcher--workspace">
    <div className="location-switcher__current" title={selected?.name}>{label}</div>
  </div>

  const query = searchText(search)
  const filtered = points.filter(point => searchText(`${point.name} ${point.address ?? ''}`).includes(query))
  return <div className={`location-switcher${variant ? ` location-switcher--${variant}` : ''}${shortList ? ' location-switcher--short' : ''}`} ref={host}>
    <button ref={trigger} type="button" className="location-switcher__trigger" title={selected?.name}
      aria-label={variant === 'workspace' ? `Рабочая точка: ${pointName}` : undefined}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => {
        setSearch('')
        setOpen(!open)
        if (!open) {
          document.dispatchEvent(new CustomEvent('staffly:popover-open', { detail: id }))
          onOpen?.()
        }
      }}>
      {label}<svg className="location-switcher__chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
    </button>
    {open && <section className="location-switcher__popover" id={id} role="dialog" aria-label="Выбор точки" onKeyDown={event => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
        trigger.current?.focus({ preventScroll: true })
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      const buttons = Array.from(list.current?.querySelectorAll('button') ?? [])
      if (!buttons.length) return
      event.preventDefault()
      const index = buttons.findIndex(button => button === document.activeElement)
      const next = index < 0 ? (event.key === 'ArrowDown' ? 0 : buttons.length - 1) : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
      buttons[next]?.focus()
    }}>
      {!shortList && <>
        {variant && <header className="location-switcher__heading"><strong>Точки организации</strong><small>{count}</small></header>}
        <input ref={input} type="search" aria-label="Найти точку" placeholder="Название или адрес" value={search} onChange={event => {
          setSearch(event.target.value)
          if (list.current) list.current.scrollTop = 0
        }} />
      </>}
      <div className="location-switcher__list" ref={list}>
        {filtered.map(point => <button className="location-choice" type="button" key={point.id} {...locationAccent(point.id, point.color)}
          aria-pressed={point.id === value} onClick={() => select(point)}>
          <span className="location-choice__dot" />
          <span><strong>{point.name}</strong>{(!shortList || point.archivedAt) && <small>{point.archivedAt ? 'Закрыта' : point.address || 'Адрес не указан'}</small>}</span>
        </button>)}
        {!filtered.length && <p>Точка не найдена</p>}
      </div>
    </section>}
  </div>
}
