import { Exit, useAction } from './useAction'
import { useContext, useState, useEffect, type ReactNode } from 'react'
import { perform, messageOf, codeOf } from '../platform/android'
import { Icon } from './controls'

export function Skeleton() {
  return (
    <div className="shimmer" role="status" aria-label="Загрузка">
      <i />
      <i />
      <i />
    </div>
  )
}
export function Load<T>({ get, children }: { get: () => Promise<T>; children: (data: T) => ReactNode }) {
  const [fetch] = useState(() => get),
    [result, set] = useState<T>(),
    [attempt, retry] = useState(0),
    [error, fail] = useState('')
  const exit = useContext(Exit)
  useEffect(() => {
    let alive = true
    fetch().then(
      (data) => {
        if (alive) set(data)
      },
      (e) => {
        if (!alive) return
        if (codeOf(e) === '401') exit('Сессия завершена. Войдите снова.')
        else fail(messageOf(e))
      },
    )
    return () => {
      alive = false
    }
  }, [fetch, attempt, exit])
  if (error)
    return (
      <div role="alert">
        {error}
        <button
          className="option"
          onClick={() => {
            fail('')
            retry(attempt + 1)
          }}
        >
          Повторить
        </button>
      </div>
    )
  return result === undefined ? <Skeleton /> : children(result)
}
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
export function Picture({ url, fallback }: { url?: string | null; fallback: string }) {
  const id = url?.match(/^\/api\/media\/v2\/([a-f0-9-]+)$/i)?.[1]
  const [src, set] = useState('')
  useEffect(() => {
    let alive = true
    set('')
    if (id)
      void perform('media', { id }).then(
        (r) => {
          if (alive) set(r.src)
        },
        () => {},
      )
    return () => {
      alive = false
    }
  }, [id])
  return src ? <img className="thumb" src={src} alt="" /> : <>{fallback}</>
}
export function Upload({
  action,
  save,
  pending,
  existing,
}: {
  action: 'avatar' | 'logo'
  save: (id: string | null) => void
  pending: (value: boolean) => void
  existing: boolean
}) {
  const { busy, run, error } = useAction(),
    [src, set] = useState('')
  return (
    <div>
      {src && <img className="thumb" src={src} alt="Предпросмотр" />}
      <label className="option">
        {busy ? 'Загружаем…' : action === 'avatar' ? 'Загрузить фото' : 'Логотип организации'}
        <input
          hidden
          disabled={busy}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file) return
            pending(true)
            void run(async () => {
              if (file.size > 10000000 || !['image/jpeg', 'image/webp', 'image/png'].includes(file.type))
                throw Error('Выберите JPG, PNG или WebP до 10 МБ.')
              const image = await createImageBitmap(file, { resizeWidth: 800 })
              const canvas = document.createElement('canvas')
              canvas.width = 800
              canvas.height = 800
              const ctx = canvas.getContext('2d')!
              const w = Math.min(image.width, image.height)
              ctx.fillStyle = '#fff'
              ctx.fillRect(0, 0, 800, 800)
              ctx.drawImage(image, (image.width - w) / 2, (image.height - w) / 2, w, w, 0, 0, 800, 800)
              image.close()
              const url = canvas.toDataURL('image/jpeg', 0.9)
              const { uploadId } = await perform(action, { body: { image: url.split(',')[1] } })
              set(url)
              save(uploadId)
            }).finally(() => pending(false))
          }}
        />
      </label>
      {existing && (
        <button
          disabled={busy}
          type="button"
          className="option danger"
          onClick={() => {
            set('')
            save(null)
          }}
        >
          Убрать изображение
        </button>
      )}
      {error}
    </div>
  )
}
