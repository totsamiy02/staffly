import { useAction } from '../hooks/useAction'
import { useState, useEffect } from 'react'
import { perform } from '../../platform/android'
import { Icon } from './controls'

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
      {action === 'logo' && (
        <div className="me">
          <span className="orglogo">
            {src ? <img className="pic" src={src} alt="Предпросмотр" /> : <Icon name="org" />}
          </span>
        </div>
      )}
      {action === 'avatar' && src && <img className="thumb" src={src} alt="Предпросмотр" />}
      <label className="photoBar">
        {busy
          ? 'Загружаем…'
          : action === 'avatar'
            ? 'Загрузить фото'
            : src
              ? 'Изменить логотип'
              : 'Добавить логотип'}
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
