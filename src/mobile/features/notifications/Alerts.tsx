import { useAction } from '../../hooks/useAction'
import { useState } from 'react'
import { perform } from '../../../platform/android'
import { emailCategories, type EmailCategory } from '../../../app/notifications/email-preferences'
import type { EmailSettings } from '../../../app/notifications/email-preferences-query'
import { Load } from '../../components/Load'
import { Row, Tabs, Toggle } from '../../components/Fields'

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
function Preferences({
  user,
  id,
  initial,
  setId,
  tab,
  select,
}: {
  setId: (id: string) => void
  tab: number
  select: (n: number) => void
  user: string
  id: string
  initial: EmailSettings
}) {
  const key = 'push:' + user + ':' + (id || 'all')
  const [settings, set] = useState(initial),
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
        labels={['Push', 'Почта']}
        index={tab}
        select={(i) => {
          ask(false)
          select(i)
        }}
      />
      <div className="group">
        <Toggle
          label={local ? 'Разрешить Push' : 'Рабочие письма'}
          on={enabled}
          change={(on) => (local ? update({ enabled: on }) : on ? save({ enabled: true }) : ask(true))}
        />
        {confirm && (
          <>
            <p className="formHint">Доставка push пока не подключена.</p>
            <Row danger click={() => save({ enabled: false, confirmDisable: true })}>
              Подтвердить отключение
            </Row>
            <p className="formHint">Доставка push пока не подключена.</p>
            <Row click={() => ask(false)}>Отмена</Row>
          </>
        )}
        {local &&
          (['sound', 'vibration', 'preview'] as const).map((k, i) => (
            <Toggle
              key={k}
              label={['Звук', 'Вибрация', 'Текст на экране блокировки'][i]}
              disabled={!enabled}
              on={push[k] ?? k !== 'preview'}
              change={(on) => update({ [k]: on })}
            />
          ))}
      </div>
      {error}
      {!enabled && <p className="formHint">Уведомления отключены. Выбранные категории сохранены.</p>}
      {local && <p className="formHint">Только для этого телефона.</p>}
      <div className="group">
        {' '}
        <label className="fields">
          Настройки для
          <select value={id} onChange={(e) => setId(e.target.value)}>
            <option value="">Все организации</option>
            {settings.organizations.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
      </div>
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
      {local ? (
        <>
          <p className="formHint">Доставка push пока не подключена.</p>
          <Row
            click={() =>
              run(async () => {
                await perform('systemAlerts')
              })
            }
          >
            Уведомления Android
          </Row>
        </>
      ) : (
        id && !settings.masterEnabled && <p>Письма отключены в общих настройках.</p>
      )}
    </fieldset>
  )
}
export function Alerts({ user }: { user: string }) {
  const [id, set] = useState(''),
    [tab, select] = useState(0)
  return (
    <Load key={id} get={() => perform('mail', id ? { id } : {})}>
      {(data) => (
        <>
          <Preferences tab={tab} select={select} setId={set} user={user} id={id} initial={data} />
        </>
      )}
    </Load>
  )
}
