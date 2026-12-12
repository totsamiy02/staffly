import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { locationAccent } from '../../../app/organizations/format.ts'
import { isCustomLocationColor, type CustomLocationColor, type LocationColor } from '../../../shared/organization-profile.ts'
import './location-color-picker.scss'

const presets = { teal: '#447a76', cyan: '#4f899d', rose: '#ac526d', clay: '#bd715e' } as const
const presetNames = { teal: 'Зелёный', cyan: 'Голубой', rose: 'Розовый', clay: 'Терракотовый' } as const
type Hsl = { hue: number; saturation: number; lightness: number }
const initialColor: Hsl = { hue: 15, saturation: 56, lightness: 59 }

function fromHex(hex: CustomLocationColor): Hsl {
  const [red, green, blue] = [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16) / 255)
  const max = Math.max(red, green, blue), min = Math.min(red, green, blue)
  const delta = max - min, lightness = (max + min) / 2
  if (!delta) return { hue: 15, saturation: 0, lightness: Math.round(lightness * 100) }
  const sector = max === red ? (green - blue) / delta
    : max === green ? (blue - red) / delta + 2
      : (red - green) / delta + 4
  return {
    hue: Math.round(sector * 60 + 360) % 360,
    saturation: Math.round(100 * delta / (1 - Math.abs(2 * lightness - 1))),
    lightness: Math.round(lightness * 100),
  }
}

function toHex({ hue, saturation, lightness }: Hsl): CustomLocationColor {
  const light = lightness / 100
  const amplitude = saturation / 100 * Math.min(light, 1 - light)
  const channels = [0, 8, 4].map(offset => {
    const sector = (offset + hue / 30) % 12
    const channel = light - amplitude * Math.max(-1, Math.min(sector - 3, 9 - sector, 1))
    return Math.round(channel * 255).toString(16).padStart(2, '0')
  })
  return `#${channels.join('')}`
}

function retainFocus(event: ReactPointerEvent<HTMLButtonElement>) {
  // WebKit can blur the wheel before delivering a click on a button.
  if (event.button === 0) event.preventDefault()
}

export default function LocationColorPicker({ children, value, pointId, disabled, onChange }: {
  children: ReactNode
  value?: LocationColor | null
  pointId?: string
  disabled?: boolean
  onChange: (value: LocationColor | null) => void
}) {
  const panelId = useId()
  const host = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [selection, setSelection] = useState<Hsl | null>(null)
  const open = !!selection && !disabled
  const draft = selection ?? initialColor
  const currentColor = value ? isCustomLocationColor(value) ? value : presetNames[value] : 'Авто'
  const accent = value || pointId ? locationAccent(pointId ?? '', value) : undefined

  const pointerInteraction = useRef(false)
  useEffect(() => {
    if (!open) return
    // The mobile palette takes up space in the form. Keep it in place until the
    // click lands so a button below it cannot shift between pointerdown and click.
    const startPointer = () => { pointerInteraction.current = true }
    const resetPointer = () => { pointerInteraction.current = false }
    function outside(event: MouseEvent) {
      resetPointer()
      if (!host.current?.contains(event.target as Node)) setSelection(null)
    }
    function otherOpened(event: Event) {
      if ((event as CustomEvent<string>).detail !== panelId) setSelection(null)
    }
    document.addEventListener('pointerdown', startPointer, true)
    document.addEventListener('pointercancel', resetPointer, true)
    document.addEventListener('keydown', resetPointer, true)
    document.addEventListener('click', outside, true)
    document.addEventListener('staffly:popover-open', otherOpened)
    return () => {
      resetPointer()
      document.removeEventListener('pointerdown', startPointer, true)
      document.removeEventListener('pointercancel', resetPointer, true)
      document.removeEventListener('keydown', resetPointer, true)
      document.removeEventListener('click', outside, true)
      document.removeEventListener('staffly:popover-open', otherOpened)
    }
  }, [open, panelId])

  function close() {
    setSelection(null)
    trigger.current?.focus({ preventScroll: true })
  }

  function toggle() {
    if (open) {
      close()
      return
    }
    document.dispatchEvent(new CustomEvent('staffly:popover-open', { detail: panelId }))
    const hex = isCustomLocationColor(value) ? value : value ? presets[value] : undefined
    trigger.current?.focus({ preventScroll: true })
    setSelection(hex ? fromHex(hex) : initialColor)
  }

  function update(next: Hsl) {
    setSelection(next)
    const color = toHex(next)
    if (color !== value) onChange(color)
  }

  function changeHue(hue: number) {
    update({ ...draft, hue, saturation: draft.saturation || initialColor.saturation })
  }

  function pickHue(event: ReactPointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - rect.x - rect.width / 2
    const y = event.clientY - rect.y - rect.height / 2
    if (Math.hypot(x, y) < rect.width * .32) return
    const degrees = Math.atan2(x, -y) * 180 / Math.PI
    changeHue((Math.round(degrees + 15) + 360) % 360)
  }

  function moveHue(event: KeyboardEvent<HTMLDivElement>) {
    const steps: Record<string, number> = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5, PageUp: 30, PageDown: -30 }
    const hue = event.key === 'Home' ? 0 : event.key === 'End' ? 359
      : Object.hasOwn(steps, event.key) ? Math.max(0, Math.min(359, draft.hue + steps[event.key])) : undefined
    if (hue === undefined) return
    event.preventDefault()
    if (hue !== draft.hue) changeHue(hue)
  }

  return <div className="location-color-picker" ref={host} onBlur={event => {
    if (!pointerInteraction.current && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setSelection(null)
  }} onKeyDown={event => {
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      close()
    }
  }}>
    <div className="location-color-picker__input">
      {children}
      <button className="location-color-picker__trigger" type="button" ref={trigger} disabled={disabled}
        aria-label="Выбрать цвет точки" aria-description={currentColor} title={`Цвет точки · ${currentColor}`}
        aria-expanded={open} aria-controls={open ? panelId : undefined} onPointerDown={retainFocus} onClick={toggle}>
        <span className="location-color-picker__swatch" aria-hidden="true" {...accent} />
      </button>
    </div>
    {open && <div className="location-color-picker__popover" role="group" id={panelId} aria-label="Палитра цвета точки"
      style={{ '--color-hue': draft.hue, '--color-angle': `${draft.hue - 15}deg` } as CSSProperties}>
      <div className="location-color-picker__heading">
        <strong>Палитра</strong>
        <button className="location-color-picker__auto" type="button" aria-pressed={!value} onPointerDown={retainFocus}
          onClick={() => { onChange(null); close() }}>Авто</button>
      </div>
      <div className="location-color-picker__wheel" role="slider" tabIndex={0} aria-label="Цветовой тон"
        aria-valuemin={0} aria-valuemax={359} aria-valuenow={draft.hue} onKeyDown={moveHue}
        onPointerDown={event => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          pickHue(event)
        }}
        onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) pickHue(event) }}>
        <span className="location-color-picker__sample" aria-hidden="true" {...accent} />
        <span className="location-color-picker__marker" aria-hidden="true" />
      </div>
      <label className="location-color-picker__shade">
        <span>Светлота</span>
        <input type="range" min={0} max={100} value={draft.lightness}
          onChange={event => update({ ...draft, lightness: event.currentTarget.valueAsNumber })} />
      </label>
    </div>}
  </div>
}
