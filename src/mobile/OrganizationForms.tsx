import { useAction } from './useAction'
import { useState } from 'react'
import { perform } from '../platform/android'
import { RUSSIAN_TIMEZONES } from '../app/organizations/russian-timezones'
import {
  emptyOpeningHours,
  weekDayNames,
  hoursLabel,
  type OpeningHours,
} from '../shared/organization-profile'
import { createOrganizationBody } from '../shared/create-organization'
import type { PendingInvitation } from '../app/organizations/types'
import { Load, Tabs, Toggle, Upload } from './WorkspaceUI'

type Props = { done: () => void }
function fresh() {
  return {
    name: '',
    city: '',
    address: '',
    kind: 'PHYSICAL',
    color: '#8558b5',
    description: '',
    phone: '',
    inheritsTimezone: true,
    timezone: 'Europe/Moscow',
    openingHours: emptyOpeningHours(),
    teams: '',
  }
}
export function Create({ done }: Props) {
  const [creationKey] = useState(() => crypto.randomUUID()),
    [logoUploadId, logo] = useState<string | null>(null)
  const [tab, go] = useState(0),
    [index, pick] = useState(0),
    [points, setPoints] = useState([fresh()])
  const [org, update] = useState({
    name: '',
    industry: '',
    timezone: 'Europe/Moscow',
    contactEmail: '',
    phone: '',
    website: '',
    description: '',
    address: '',
    initialPlan: 'FREE',
  })
  const point = points[index]
  function patch(values: Partial<typeof point>) {
    setPoints(points.map((p, i) => (i === index ? { ...p, ...values } : p)))
  }
  function day(d: OpeningHours[number]) {
    patch({ openingHours: point.openingHours.map((h) => (h.day === d.day ? d : h)) })
  }
  function field(key: keyof typeof org, label: string, type = 'text') {
    return (
      <label>
        {label}
        <input type={type} value={org[key]} onChange={(e) => update({ ...org, [key]: e.target.value })} />
      </label>
    )
  }
  function zone(value: string, set: (v: string) => void) {
    return (
      <label>
        Часовой пояс
        <select value={value} onChange={(e) => set(e.target.value)}>
          {RUSSIAN_TIMEZONES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
    )
  }
  const { run, busy, error } = useAction()
  function submit() {
    void run(async () => {
      const locations = points.map(({ teams, ...p }) => ({
        ...p,
        timezone: p.inheritsTimezone ? org.timezone : p.timezone,
        teamNames: teams.split(','),
      }))
      const result = createOrganizationBody.safeParse({
        ...org,
        creationKey,
        logoUploadId,
        firstLocation: locations[0],
        locations: locations.slice(1),
      })
      if (!result.success) {
        const issue = result.error.issues[0],
          path = issue.path
        if (path[0] === 'firstLocation' || path[0] === 'locations') {
          pick(path[0] === 'firstLocation' ? 0 : Number(path[1]) + 1)
          go(path.includes('openingHours') ? 3 : 2)
        } else go(['website', 'contactEmail', 'phone', 'address'].includes(String(path[0])) ? 1 : 0)
        throw Error(
          /[а-я]/i.test(issue.message) ? issue.message : 'Проверьте поля и название (от 2 до 120 символов).',
        )
      }
      await perform('createOrg', { body: result.data })
      done()
    })
  }
  const [uploading, pending] = useState(false)
  return (
    <fieldset disabled={busy || uploading}>
      <Tabs labels={['Основное', 'Контакты', 'Точки', 'Часы']} index={tab} select={go} />
      <div className="fields scene" key={tab}>
        <div hidden={tab !== 0}>
          <Upload pending={pending} existing={!!logoUploadId} action="logo" save={logo} />
          {field('name', 'Название организации')}
          {field('industry', 'Сфера деятельности')}
          {field('description', 'Описание')}
          {zone(org.timezone, (timezone) => update({ ...org, timezone }))}
          <label>
            Тариф
            <select value={org.initialPlan} onChange={(e) => update({ ...org, initialPlan: e.target.value })}>
              <option value="FREE">Бесплатный</option>
              <option value="TRIAL">Пробный</option>
            </select>
          </label>
        </div>
        {tab === 1 && (
          <>
            {field('contactEmail', 'Почта', 'email')}
            {field('phone', 'Телефон', 'tel')}
            {field('website', 'Сайт', 'url')}
            {field('address', 'Адрес')}
          </>
        )}
        {tab >= 2 && (
          <label>
            Точка
            <select value={index} onChange={(e) => pick(+e.target.value)}>
              {points.map((p, i) => (
                <option value={i} key={i}>
                  {p.name || 'Точка ' + (i + 1)}
                </option>
              ))}
            </select>
          </label>
        )}
        {tab === 2 && (
          <>
            <Tabs
              labels={['По адресу', 'Удалённо']}
              index={Number(point.kind === 'REMOTE')}
              select={(i) => patch({ kind: i ? 'REMOTE' : 'PHYSICAL' })}
            />
            {(
              [
                ['name', 'Название точки'],
                ['city', 'Город'],
                ['address', 'Адрес'],
                ['phone', 'Телефон'],
                ['description', 'Описание'],
                ['teams', 'Команды через запятую'],
                ['color', 'Цвет'],
              ] as const
            ).map(
              ([k, l]) =>
                (point.kind === 'PHYSICAL' || !['city', 'address'].includes(k)) && (
                  <label key={k}>
                    {l}
                    <input
                      type={k === 'color' ? 'color' : 'text'}
                      value={point[k]}
                      onChange={(e) => patch({ [k]: e.target.value })}
                    />
                  </label>
                ),
            )}
            <Toggle
              label="Часовой пояс организации"
              on={point.inheritsTimezone}
              change={(inheritsTimezone) => patch({ inheritsTimezone })}
            />
            {!point.inheritsTimezone && zone(point.timezone, (timezone) => patch({ timezone }))}
            {points.length < 50 && (
              <button
                className="option"
                onClick={() => {
                  pick(points.length)
                  setPoints([...points, fresh()])
                }}
              >
                ＋ Добавить точку
              </button>
            )}
            {points.length > 1 && (
              <button
                className="option danger"
                onClick={() => {
                  setPoints(points.filter((p) => p !== point))
                  pick(0)
                }}
              >
                Удалить точку
              </button>
            )}
          </>
        )}
        {tab === 3 &&
          point.openingHours.map((h, i) => (
            <details key={index + '-' + i}>
              <summary>
                {weekDayNames[i]} · {hoursLabel(h)}
              </summary>
              <select
                aria-label={weekDayNames[i]}
                value={h.status}
                onChange={(e) => {
                  const status = e.target.value as typeof h.status
                  day(
                    status === 'OPEN' ? { day: i, status, start: '09:00', end: '18:00' } : { day: i, status },
                  )
                }}
              >
                <option value="UNSET">Не заданы</option>
                <option value="OPEN">По времени</option>
                <option value="CLOSED">Выходной</option>
                <option value="ALL_DAY">Круглосуточно</option>
              </select>
              {h.status === 'OPEN' &&
                (['start', 'end', 'breakStart', 'breakEnd'] as const).map((k, n) => (
                  <label key={k}>
                    {['С', 'До', 'Перерыв с', 'Перерыв до'][n]}
                    <input
                      type="time"
                      value={h[k] || ''}
                      onChange={(e) => day({ ...h, [k]: e.target.value || undefined })}
                    />
                  </label>
                ))}
              <button
                className="option"
                onClick={() => patch({ openingHours: point.openingHours.map(({ day }) => ({ ...h, day })) })}
              >
                Для всей недели
              </button>
            </details>
          ))}
      </div>
      {error}
      <button className="main" onClick={() => (tab < 3 ? go(tab + 1) : submit())}>
        {tab < 3 ? 'Продолжить' : 'Создать организацию'}
      </button>
    </fieldset>
  )
}
function Preview({ invite }: { invite: PendingInvitation }) {
  return (
    <p>
      <b>{invite.organization.name}</b>
      <br />
      {invite.invitedBy} · до {new Date(invite.expiresAt).toLocaleString('ru')}
    </p>
  )
}
export function Join({ done }: Props) {
  const [code, set] = useState(''),
    [invite, show] = useState<PendingInvitation>()
  const { busy, run, error } = useAction()
  return (
    <fieldset className="fields" disabled={busy}>
      <label>
        Код приглашения
        <input
          value={code}
          placeholder="XXXX-XXXX-XXXX"
          onChange={(e) => {
            show(undefined)
            set(
              e.target.value
                .toUpperCase()
                .replace(/[^A-Z2-9]/g, '')
                .slice(0, 12)
                .match(/.{1,4}/g)
                ?.join('-') || '',
            )
          }}
        />
      </label>
      {invite && <Preview invite={invite} />}
      <button
        disabled={code.length !== 14}
        className="main"
        onClick={() =>
          run(async () => {
            if (!invite) {
              show((await perform('preview', { body: { code } })).invitation)
              return
            }
            await perform('join', { body: { code } })
            done()
          })
        }
      >
        {invite ? 'Вступить' : 'Проверить код'}
      </button>
      {error}
      <Load get={() => perform('invites')}>
        {({ invitations }) =>
          invitations.map((v) => (
            <div key={v.id} className="group">
              <Preview invite={v} />
              {(['accept', 'reject'] as const).map((action) => (
                <button
                  key={action}
                  className="option"
                  onClick={() =>
                    run(async () => {
                      await perform(action, { id: v.id })
                      done()
                    })
                  }
                >
                  {action === 'accept' ? 'Принять' : 'Отклонить'}
                </button>
              ))}
            </div>
          ))
        }
      </Load>
    </fieldset>
  )
}
export function Leave({ id, done }: Props & { id: string }) {
  const { busy, run, error } = useAction()
  return (
    <Load get={() => perform('leaveInfo', { id })}>
      {(v) =>
        v.owner ? (
          'Сначала передайте владение организацией.'
        ) : (
          <>
            <p>
              Точки — {v.locationCount}, смены — {v.shifts}, задачи — {v.tasks}, согласования — {v.reviews}.
              Вы потеряете доступ к организации.
            </p>
            {error}
            <button
              className="option danger"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await perform('leave', { id, body: { employmentPeriodId: v.employmentPeriodId } })
                  done()
                })
              }
            >
              Подтвердить выход
            </button>
          </>
        )
      }
    </Load>
  )
}
