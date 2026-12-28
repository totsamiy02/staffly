import { useEffect, useState } from 'react'
import { perform } from '../../../platform/android'
import { Icon } from '../../components/controls'

export function Entry({
  icon,
  label,
  note,
  click,
}: {
  icon: Parameters<typeof Icon>[0]['name']
  label: string
  note?: React.ReactNode
  click: () => void
}) {
  return (
    <button className="option" aria-label={label} onClick={click}>
      <Icon name={icon} />
      <span>
        {label}
        {note && <small className="muted">{note}</small>}
      </span>
      <Icon name="next" />
    </button>
  )
}
export function CopyId({ value }: { value?: number }) {
  const [info, set] = useState('')
  return (
    <Entry
      icon="clip"
      label="ID пользователя"
      note={info || String(value ?? '—')}
      click={async () => {
        if (!value) return
        try {
          await navigator.clipboard.writeText(String(value))
          set('Скопировано')
        } catch {
          set(String(value))
        }
      }}
    />
  )
}
export function SessionCount() {
  const [count, set] = useState<number>()
  useEffect(() => {
    let active = true
    void perform('sessions').then(
      (v) => {
        if (active) set(v.sessions.length)
      },
      () => {},
    )
    return () => {
      active = false
    }
  }, [])
  return <>Активных сеансов: {count ?? '…'}</>
}
