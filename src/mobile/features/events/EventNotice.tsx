import type { ReactNode } from 'react'
import { Icon } from '../../components/controls'

export function EventNotice({
  title,
  hint,
  children,
  alert = false,
}: {
  title: string
  hint: string
  children?: ReactNode
  alert?: boolean
}) {
  return (
    <div className="ev-empty" role={alert ? 'alert' : 'status'}>
      <Icon name="cal" />
      <strong>{title}</strong>
      <p>{hint}</p>
      {children}
    </div>
  )
}

export function EventFailure({
  error,
  retry,
  detail = false,
}: {
  error: Error
  retry: () => void
  detail?: boolean
}) {
  const failure = error as Error & { status?: number; data?: { status?: number }; code?: string }
  const status = failure.status ?? failure.data?.status ?? Number(failure.code)
  if (status === 403 || status === 401 || failure.code === 'ORGANIZATION_NOT_FOUND') {
    return (
      <EventNotice alert title="Нет доступа к событиям" hint="Обратитесь к администратору организации." />
    )
  }
  return (
    <EventNotice
      alert
      title={detail ? 'Не удалось загрузить событие' : 'Не удалось загрузить события'}
      hint={
        status >= 400 && status < 500
          ? error.message
          : detail
            ? 'Проверьте подключение и повторите запрос.'
            : 'Проверьте подключение.'
      }
    >
      <button onClick={retry}>Повторить</button>
    </EventNotice>
  )
}
