import { useAction } from '../../hooks/useAction'
import { useState } from 'react'
import { perform, type Identity } from '../../../platform/android'
import { russianPhone } from '../../../shared/profile-validation'
import type { AuthUser } from '../../../app/auth/auth-context'
import { Picture, Upload } from '../../components/Images'

export type Save = { saved: (v: Identity) => void }
export function Profile({ data, saved }: { data: AuthUser } & Save) {
  const { firstName, lastName, middleName, phone, bio, avatarUrl } = data
  const expectedProfile = { firstName, lastName, middleName, phone, bio, avatarUrl }
  const [form, set] = useState({ firstName, lastName, middleName, phone, bio }),
    [avatarUploadId, avatar] = useState<string | null>()
  const { busy, run, error } = useAction()
  const [uploading, pending] = useState(false)
  return (
    <fieldset disabled={busy || uploading} className="fields">
      <div className="me">
        <span className="face">
          <Picture
            url={avatarUploadId === null ? null : avatarUrl}
            fallback={data.displayName
              .trim()
              .split(/\s+/)
              .slice(0, 2)
              .map((s) => s[0])
              .join('')
              .toUpperCase()}
          />
        </span>
      </div>
      <Upload
        pending={pending}
        existing={!!avatarUploadId || (!!avatarUrl && avatarUploadId !== null)}
        action="avatar"
        save={avatar}
      />
      <div className="group">
        {(['lastName', 'firstName', 'middleName', 'phone', 'bio'] as const).map((k, i) => (
          <label key={k}>
            {['Фамилия', 'Имя', 'Отчество', 'Телефон', 'О себе'][i]}
            {k === 'bio' ? (
              <textarea
                rows={4}
                maxLength={500}
                value={form.bio || ''}
                onChange={(e) => set({ ...form, bio: e.target.value })}
              />
            ) : (
              <input
                maxLength={80}
                type={k === 'phone' ? 'tel' : 'text'}
                value={form[k] || ''}
                onChange={(e) => set({ ...form, [k]: e.target.value })}
              />
            )}
          </label>
        ))}
      </div>
      {error}
      <button
        className="main"
        onClick={() =>
          run(async () => {
            const parsed = russianPhone.safeParse(form.phone)
            if (!parsed.success) throw Error(parsed.error.issues[0].message)
            const result = await perform('saveProfile', {
              body: { ...form, phone: parsed.data, avatarUploadId, expectedProfile },
            })
            saved(result.user)
          })
        }
      >
        Сохранить
      </button>
    </fieldset>
  )
}
