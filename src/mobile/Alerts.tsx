import { useAction } from './useAction'
import { useState } from 'react'
import { perform } from '../platform/android'
import { emailCategories, type EmailCategory } from '../app/notifications/email-preferences'
import type { EmailSettings } from '../app/notifications/email-preferences-query'
import { Load, Row, Tabs, Toggle } from './WorkspaceUI'
const groups = {
  schedule: 'Расписание',
  requests: 'Заявки и отпуска',
  documents: 'Документы',
  events: 'События',
  management: 'Управление',
}
type Local = { enabled?: boolean; sound?: boolean; vibration?: boolean; preview?: boolean } & Partial<
  Record<EmailCategory, boolean>
>
function read(key: string): Local {
  try {
    return JSON.parse(localStorage.getItem(key) || '{}') || {}
  } catch {
    return {}
  }
}
function Preferences({ user, id, initial }: { user: string; id: string; initial: EmailSettings }) {
  const key = 'push:' + user + ':' + (id || 'all')
  const [settings, set] = useState(initial),
    [tab, select] = useState(0),
    [push, store] = useState(() => read(key)),
    [confirm, ask] = useState(false)
  const { busy, run, error } = useAction()
  const local = tab === 0
  function update(delta: Local) {
    const next = { ...push, ...delta }
    localStorage.setItem(key, JSON.stringify(next))
    store(next)
  }
  function save(change: object) {
    void run(async () => {
      set(
        await perform('saveMail', {
          body: { ...change, revision: settings.revision, ...(id ? { organizationId: id } : {}) },
        }),
      )
      ask(false)
    })
  }
  const enabled = local ? !!push.enabled : settings.enabled
  return (
    <fieldset disabled={busy}>
      <Tabs
        labels={['На телефоне', 'На почту']}
        index={tab}
        select={(i) => {
          ask(false)
          select(i)
        }}
      />
      {local ? (
        <>
          <Row
            click={() =>
              run(async () => {
                await perform('systemAlerts')
              })
            }
          >
            Уведомления Android
          </Row>
          <p>Настройки хранятся на телефоне. Доставка push пока не подключена.</p>
        </>
      ) : (
        id && !settings.masterEnabled && <p>Письма отключены в общих настройках.</p>
      )}
      <div className="group">
        <Toggle
          label={local ? 'Push-уведомления' : 'Рабочие письма'}
          on={enabled}
          change={(on) => (local ? update({ enabled: on }) : on ? save({ enabled: true }) : ask(true))}
        />
        {confirm && (
          <>
            <Row danger click={() => save({ enabled: false, confirmDisable: true })}>
              Подтвердить отключение
            </Row>
            <Row click={() => ask(false)}>Отмена</Row>
          </>
        )}
        {local &&
          enabled &&
          (['sound', 'vibration', 'preview'] as const).map((k, i) => (
            <Toggle
              key={k}
              label={['Звук', 'Вибрация', 'Текст сообщения'][i]}
              on={!!push[k]}
              change={(on) => update({ [k]: on })}
            />
          ))}
      </div>
      {error}
      {Object.entries(groups).map(([group, label]) => {
        const entries = emailCategories.filter(
          (e) => e.group === group && settings.availableCategories.includes(e.key),
        )
        return (
          entries.length > 0 && (
            <section key={group}>
              <h3>{label}</h3>
              <div className="group">
                {entries.map(({ key, title }) => (
                  <Toggle
                    key={key}
                    label={title}
                    on={local ? (push[key] ?? true) : settings.categories[key]}
                    disabled={!enabled || (!local && !!id && !settings.masterEnabled)}
                    change={(on) => (local ? update({ [key]: on }) : save({ categories: { [key]: on } }))}
                  />
                ))}
              </div>
            </section>
          )
        )
      })}
    </fieldset>
  )
}
export function Alerts({ user }: { user: string }) {
  const [id, set] = useState('')
  return (
    <Load key={id} get={() => perform('mail', id ? { id } : {})}>
      {(data) => (
        <>
          <label className="fields">
            Организация
            <select value={id} onChange={(e) => set(e.target.value)}>
              <option value="">Общие настройки</option>
              {data.organizations.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
          <Preferences user={user} id={id} initial={data} />
        </>
      )}
    </Load>
  )
}
