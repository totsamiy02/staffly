import { useEffect, useState } from 'react'
import type { DocumentName } from '../../platform/android'
import { perform, messageOf } from '../../platform/android'

const paths = {
  gear: 'M9 3l.6-1h4.8l.6 2 2.2 1.3 2-.4 2.4 4.2-1.6 1.5v2.8l1.6 1.5-2.4 4.2-2-.4L15 20l-.6 2H9.6L9 20l-2.2-1.3-2 .4-2.4-4.2L4 13.4v-2.8L2.4 9.1l2.4-4.2 2 .4L9 4zM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  mapMarker: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  menu: 'M3 4H21V20H3ZM9 4V20',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
  moon: 'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2l-2 2v1M12 17v.1',
  pc: 'M2 4H22V18H2ZM12 18V21M8 21H16',
  phone: 'M7 2H17Q19 2 19 4V20Q19 22 17 22H7Q5 22 5 20V4Q5 2 7 2M11 19H13',
  home: 'M3 10l9-7 9 7v11h-7v-7h-4v7H3z',
  cal: 'M4 5h16v16H4zM8 3v4m8-4v4M4 11h16m-10 5h4',
  list: 'M5 4h14v17H5zM9 9h6m-6 4h6m-6 4h4',
  file: 'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h5',
  web: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
  book: 'M12 6Q7 2 2 4v15q5-2 10 2 5-4 10-2V4Q17 2 12 6V21',
  plus: 'M12 4v16M4 12h16',
  clip: 'M21 11 11 21A6 6 0 0 1 3 13L14 2a4 4 0 0 1 6 6L9 19a2 2 0 0 1-3-3L16 6',
  more: 'M5 12h.2M12 12h.2M19 12h.2',
  camera: 'M3 7h5l2-3h4l2 3h5v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l4 2',
  ok: 'M4 12l5 5L20 6',
  down: 'M6 9l6 6 6-6',
  send: 'M3 11 21 3l-7 18-3-8-8-2M11 13 21 3',
  settings: 'M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8zM13 15h4v4h-4z',

  bell: 'M5 10a7 7 0 0 1 14 0v5l2 3H3l2-3zM10 21h4',
  mail: 'M3 5h18v14H3z M3 6l9 7 9-7',
  lock: 'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2M8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12ZM9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  hide: 'M3 3l18 18M6 7Q3 9 2 12q5 8 13 6M10 5Q17 4 22 12l-3 4',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M6 18 18 6',
  org: 'M4 21V4h11v17M15 10h5v11M2 21h20M8 8h3m-3 4h3m-3 4h3',
  users: 'M15 20v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M16 4q6 3 0 6M17 13q5 1 5 7',
  user: 'M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
  refresh: 'M20 5v6h-6M4 19v-6h6M5 8a8 8 0 0 1 15 3M4 13a8 8 0 0 0 15 3',
}
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'more' ? 3.6 : 1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  )
}

export function Brand() {
  return (
    <div className="brand">
      <svg width="37" height="37" viewBox="0 0 48 48" aria-hidden="true">
        <rect width="48" height="48" rx="12" fill="#f3eef7" />
        <g fill="#372c43" transform="translate(3 3)">
          <circle cx="11" cy="15" r="5" />
          <path d="M3 31C3 25.5 6.6 21 11 21S19 25.5 19 31V38H3Z" />
          <circle cx="28" cy="11" r="7" />
          <path d="M18 29C18 21.8 22.5 16 28 16S38 21.8 38 29V38H18Z" />
        </g>
      </svg>
      Staffly
    </div>
  )
}

export function PasswordField({
  label,
  repeat = false,
  existing = false,
}: {
  label: string
  repeat?: boolean
  existing?: boolean
}) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="cell">
      <Icon name="lock" />
      <input
        type={visible ? 'text' : 'password'}
        name={repeat ? 'confirmPassword' : 'password'}
        aria-label={label}
        placeholder={label}
        autoComplete={existing ? 'current-password' : 'new-password'}
        maxLength={256}
        required
      />
      <button
        type="button"
        aria-label={visible ? 'Скрыть пароль' : 'Показать пароль'}
        aria-pressed={visible}
        onClick={() => setVisible(!visible)}
      >
        <Icon name={visible ? 'hide' : 'eye'} />
      </button>
    </div>
  )
}

export function CodeField({ until, resend, busy }: { until: number; resend: () => void; busy: boolean }) {
  const [code, setCode] = useState('')
  const [now, setNow] = useState(Date.now)
  const seconds = Math.max(0, Math.ceil((until - now) / 1000))
  useEffect(() => {
    if (!seconds) return
    const timer = setTimeout(() => setNow(Date.now()), 1000)
    return () => clearTimeout(timer)
  }, [seconds])
  return (
    <>
      <div className="pin">
        {Array.from({ length: 6 }, (_, i) => (
          <i aria-hidden key={i} className={i === Math.min(code.length, 5) ? 'active' : ''}>
            {code[i]}
          </i>
        ))}
        <input
          aria-label="Шестизначный код"
          inputMode="numeric"
          name="code"
          autoComplete="one-time-code"
          value={code}
          required
          pattern="[0-9]{6}"
          onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
        />
      </div>
      <button className="resend" type="button" disabled={busy || seconds > 0} onClick={resend}>
        {seconds ? 'Повторная отправка через ' + seconds + ' с' : 'Отправить код повторно'}
      </button>
    </>
  )
}

export function LegalLink({ name, children }: { name: DocumentName; children: React.ReactNode }) {
  const [error, setError] = useState('')
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError('')
          void perform('document', { name }).catch((e) => setError(messageOf(e)))
        }}
      >
        {children}
      </button>
      {error && <span role="alert">{error}</span>}
    </>
  )
}
