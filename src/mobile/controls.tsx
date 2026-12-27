import { useEffect, useState } from 'react'
import type { DocumentName } from '../platform/android'
import { perform, messageOf } from '../platform/android'

const paths = {
  bell: 'M5 10a7 7 0 0 1 14 0v5l2 3H3l2-3zM10 21h4',
  mail: 'M3 5h18v14H3z M3 6l9 7 9-7',
  lock: 'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2M8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12ZM9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  hide: 'M3 3l18 18M6 7Q3 9 2 12q5 8 13 6M10 5Q17 4 22 12l-3 4',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M6 18 18 6',
  org: 'M4 21V4h11v17M15 10h5v11M2 21h20M8 8h3m-3 4h3m-3 4h3',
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
      strokeWidth="1.75"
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
        <rect width="48" height="48" rx="12" fill="#eee7f6" />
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

export function LegalLink({ name, children }: { name: DocumentName; children: string }) {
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
