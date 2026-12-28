import { useAction } from '../../hooks/useAction'
import { useState } from 'react'
import { perform } from '../../../platform/android'
import { RUSSIAN_TIMEZONES } from '../../../app/organizations/russian-timezones'
import {
  emptyOpeningHours,
  weekDayNames,
  hoursLabel,
  type OpeningHours,
} from '../../../shared/organization-profile'
import { createOrganizationBody } from '../../../shared/create-organization'
import { Tabs, Toggle } from '../../components/Fields'
import { Upload } from '../../components/Images'

type Props = { done: () => void }
function fresh() {
  return {
    name: 'Основная точка',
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
        <input
          placeholder={key === 'name' ? 'Например, Мята' : key === 'industry' ? 'Общественное питание' : ''}
          type={type}
          value={org[key]}
          onChange={(e) => update({ ...org, [key]: e.target.value })}
        />
      </label>
    )
  }
  function zone(value: string, set: (v: string) => void, label = 'Часовой пояс организации *') {
    return (
      <label>
        {label}
        <select value={value} onChange={(e) => set(e.target.value)}>
          {RUSSIAN_TIMEZONES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label.replace(' — ', ' · ')}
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
          go(path.includes('openingHours') ? 2 : path.includes('phone') ? 1 : 0)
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
      <Tabs labels={['Основное', 'Контакты', 'Часы работы']} index={tab} select={go} />
      <div className="fields creator">
        <div hidden={tab !== 0}>
          <Upload pending={pending} existing={!!logoUploadId} action="logo" save={logo} />
          <div className="group">
            {field('name', 'Название организации *')}
            {field('industry', 'Сфера деятельности')}
            {zone(org.timezone, (timezone) => update({ ...org, timezone }))}
          </div>{' '}
        </div>
        {tab === 1 && (
          <>
            <h2>Контакты организации</h2>
            <div className="group">
              {field('contactEmail', 'Рабочая почта', 'email')}
              {field('phone', 'Телефон', 'tel')}
              {field('website', 'Сайт', 'url')}
              {field('address', 'Адрес')}
              {field('description', 'Описание')}
            </div>
            <h2>Контакты точки</h2>
            <div className="group">
              <label>
                Телефон точки
                <input type="tel" value={point.phone} onChange={(e) => patch({ phone: e.target.value })} />
              </label>
              <label>
                Описание для сотрудников
                <textarea
                  maxLength={1000}
                  value={point.description}
                  onChange={(e) => patch({ description: e.target.value })}
                />
              </label>
            </div>
          </>
        )}
        {points.length > 1 && (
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
        {tab === 0 && (
          <>
            <h2>{index === 0 ? 'Первая точка' : 'Точка ' + (index + 1)}</h2>
            <div className="group">
              <label>
                Название точки *
                <input
                  placeholder="Основная точка"
                  value={point.name}
                  onChange={(e) => patch({ name: e.target.value })}
                />
              </label>
              <div className="colors" role="group" aria-label="Цвет точки">
                {['#8558b5', '#3976bb', '#208579', '#b06438', '#b9476d', '#565872'].map((color, i) => (
                  <button
                    type="button"
                    aria-label={['Сиреневый', 'Синий', 'Зелёный', 'Медный', 'Розовый', 'Графитовый'][i]}
                    key={color}
                    style={{
                      background: color,
                      color: 'white',
                      outline: point.color === color ? '2px solid ' + color : undefined,
                      outlineOffset: 2,
                    }}
                    aria-pressed={point.color === color}
                    onClick={() => patch({ color })}
                  >
                    {point.color === color ? '✓' : ''}
                  </button>
                ))}
              </div>
              <label className="colorChoice">
                Свой цвет точки
                <input type="color" value={point.color} onChange={(e) => patch({ color: e.target.value })} />
              </label>
            </div>
            <div className="sect">Формат точки</div>
            <Tabs
              labels={['По адресу', 'Удалённо']}
              index={Number(point.kind === 'REMOTE')}
              select={(i) => patch({ kind: i ? 'REMOTE' : 'PHYSICAL' })}
            />
            {point.kind === 'PHYSICAL' && (
              <div className="group">
                <label>
                  Город *<input value={point.city} onChange={(e) => patch({ city: e.target.value })} />
                </label>
                <label>
                  Адрес *<input value={point.address} onChange={(e) => patch({ address: e.target.value })} />
                </label>
              </div>
            )}
            <div className="group">
              {' '}
              <Toggle
                label="Часовой пояс организации"
                on={point.inheritsTimezone}
                change={(inheritsTimezone) => patch({ inheritsTimezone })}
              />
              {!point.inheritsTimezone &&
                zone(point.timezone, (timezone) => patch({ timezone }), 'Часовой пояс точки *')}
            </div>
            <div className="group">
              <label>
                Команды через запятую
                <input value={point.teams} onChange={(e) => patch({ teams: e.target.value })} />
              </label>{' '}
              <label>
                Тариф
                <select
                  value={org.initialPlan}
                  onChange={(e) => update({ ...org, initialPlan: e.target.value })}
                >
                  <option value="FREE">Бесплатный</option>
                  <option value="TRIAL">Пробный</option>
                </select>
              </label>
            </div>
            {points.length < 50 && (
              <button
                className="option"
                onClick={() => {
                  pick(points.length)
                  setPoints([...points, { ...fresh(), name: '' }])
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
        {tab === 2 && (
          <>
            <h2>Часы работы точки</h2>
            <p className="formHint">
              Незаданные дни не ограничивают смены. Закрытие раньше открытия означает следующий день.
            </p>
          </>
        )}
        {tab === 2 &&
          point.openingHours.map((h, i) => (
            <details className="day" key={index + '-' + i}>
              <summary>
                <span>{weekDayNames[i]}</span>
                <span>{hoursLabel(h)} ›</span>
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
      <button className="main" onClick={() => (tab < 2 ? go(tab + 1) : submit())}>
        {tab < 2 ? 'Далее' : 'Создать организацию'}
      </button>
    </fieldset>
  )
}
