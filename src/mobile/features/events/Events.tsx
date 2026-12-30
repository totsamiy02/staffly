import { useEffect, useState, useSyncExternalStore } from 'react'
import { onlineManager } from '@tanstack/react-query'
import { useSearchParams, Link } from 'react-router-dom'
import { useEvents } from '../../../app/events/queries'
import { eventDate, eventTime, eventTimezoneLabel } from '../../../app/events/format'
import type { StaffEvent } from '../../../app/events/types'
import { participantLabel } from '../../../app/organizations/format'
import type { OrganizationSummary } from '../../../app/organizations/types'
import { useLocations } from '../../../app/organizations/queries'
import { canAccess } from '../../../app/access/catalog'
import {
  addDays,
  calendarRange,
  displayDate,
  formatMonth,
  moveMonth,
  zonedDateAndTime,
} from '../../../app/schedule/date-utils'
import { EventDateTile } from '../../../pages/app/events/event-elements'
import { EventFailure, EventNotice } from './EventNotice'
import EventForm from './Editor'
import EventDetail from './Detail'
import AnimatedOverlay from '../../../component/ui/modal/animated-overlay'
import DocumentDialog from '../../../component/ui/modal/document-dialog'
import DatePicker from '../../../component/ui/date-picker/date-picker'
import { Icon } from '../../components/controls'
import './events.css'

const subscribeNetwork = (notify: () => void) => onlineManager.subscribe(notify)
const isOnline = () => onlineManager.isOnline()

type Filters = { search: string; pointId: string; day: string }
const empty: Filters = { search: '', pointId: 'all', day: '' }
type Point = { id: string; name: string; archivedAt?: string | null }
function PointPicker({
  points,
  value,
  change,
}: {
  points: Point[]
  value: string
  change: (id: string) => void
}) {
  return (
    <select aria-label="Точка событий" value={value} onChange={(e) => change(e.target.value)}>
      <option value="all">Все точки</option>
      {points.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
          {p.archivedAt ? ' · закрыта' : ''}
        </option>
      ))}
    </select>
  )
}

function FiltersPanel({
  points,
  value,
  apply,
  close,
}: {
  points: Point[]
  value: Filters
  apply: (v: Filters) => void
  close: () => void
}) {
  const [draft, set] = useState(value)
  return (
    <AnimatedOverlay variant="modal" onClose={close}>
      {(dismiss) => (
        <DocumentDialog
          unstyled
          className="ev-screen"
          title="Фильтры"
          onClose={dismiss}
          headerContent={
            <header className="ev-bar">
              <button aria-label="Назад" onClick={dismiss}>
                <Icon name="back" />
              </button>
              <strong>Фильтры</strong>
            </header>
          }
        >
          <div className="ev-group">
            <label>
              Точка
              <PointPicker
                points={points}
                value={draft.pointId}
                change={(pointId) => set({ ...draft, pointId })}
              />
            </label>
            <label>
              Название события
              <input
                maxLength={160}
                placeholder="Поиск событий"
                value={draft.search}
                onChange={(e) => set({ ...draft, search: e.target.value })}
              />
            </label>
            <label>
              Дата
              <DatePicker
                placeholder="Все даты"
                value={draft.day}
                onChange={(e) => set({ ...draft, day: e.target.value })}
              />
            </label>
          </div>
          <button className="ev-submit" onClick={() => apply(draft)}>
            Готово
          </button>
          <button className="ev-clear" onClick={() => apply(empty)}>
            Сбросить
          </button>
        </DocumentDialog>
      )}
    </AnimatedOverlay>
  )
}

function Card({ item, open, offline }: { item: StaffEvent; open: () => void; offline: boolean }) {
  return (
    <button className="ev-card" aria-disabled={offline} onClick={offline ? undefined : open}>
      <EventDateTile event={item} />
      <span className="ev-info">
        <span>
          <b data-state={item.status}>
            {
              { CANCELLED: 'Отменено', PAST: 'Прошедшее', ONGOING: 'Идёт сейчас', UPCOMING: 'Предстоящее' }[
                item.status
              ]
            }
          </b>
          {item.important && <b data-state="important">Важное</b>}
        </span>
        <strong>{item.title}</strong>
        <span>
          {eventTime(item)}
          {item.place ? ' · ' + item.place : item.meetingUrl ? ' · Онлайн' : ''}
        </span>
        <span>{item.shared ? 'Вся организация' : item.locations.map((p) => p.name).join(', ')}</span>
        <span>
          {participantLabel(item.recipientCount)} · {eventTimezoneLabel(item.timezone)}
        </span>
        {item.typeLabel && <span>{item.typeLabel}</span>}
      </span>
      <Icon name="next" />
    </button>
  )
}

export default function Events({
  organization: o,
  home,
}: {
  organization: OrganizationSummary
  home: boolean
}) {
  const [params, setParams] = useSearchParams()
  const online = useSyncExternalStore(subscribeNetwork, isOnline)
  const today = zonedDateAndTime(new Date().toISOString(), o.organizationTimezone ?? o.timezone).date
  const [month, setMonth] = useState(today.slice(0, 7))
  const [show, setShow] = useState(false),
    [filter, setFilter] = useState(false)
  const [form, setForm] = useState<StaffEvent | 'new' | null>(null)
  const [tab, setTab] = useState('upcoming'),
    [page, setPage] = useState(1)
  const [values, setValues] = useState(empty)
  const { day, search, pointId } = values
  const [term, setTerm] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setTerm(search), 250)
    return () => clearTimeout(timer)
  }, [search])
  const locations = useLocations(o.id)
  const points = locations.data?.locations ?? []
  const manager =
    canAccess(o, 'events.create') ||
    points.some((p) => !p.archivedAt && p.permissions?.includes('events.create'))
  const options = { tab, pointId, search: term }
  const list = useEvents(o.id, {
    ...options,
    page,
    pageSize: home ? 3 : 10,
    ...(day ? { from: day, to: addDays(day, 1) } : {}),
  })
  const range = calendarRange(month)
  const calendar = useEvents(o.id, { ...options, from: range.from, to: range.to, pageSize: 1 }, !home)
  const eventId = params.get('event')
  function open(id?: string) {
    const next = new URLSearchParams(params)
    if (id) next.set('event', id)
    else next.delete('event')
    setParams(next, { replace: true })
  }
  function apply(next: Filters) {
    setValues(next)
    setPage(1)
    setFilter(false)
    if (next.day) setMonth(next.day.slice(0, 7))
  }
  function move(n: number) {
    setMonth(moveMonth(month, n))
    apply({ ...values, day: '' })
  }
  const count = Number(!!day) + Number(!!search) + Number(pointId !== 'all')
  const pending = term !== search || list.isLoading
  const offline = !online || list.fetchStatus === 'paused'
  // Only reuse this exact account, organization, point and filter query in memory.
  const data = !pending && !list.isError && (!offline || tab === 'upcoming') ? list.data : undefined
  useEffect(() => {
    if (data && page > Math.max(1, data.pagination.pages)) setPage(Math.max(1, data.pagination.pages))
  }, [page, data])
  const groups = new Map<string, StaffEvent[]>()
  for (const item of data?.events ?? []) {
    const key = home ? 'Ближайшие события' : formatMonth(eventDate(item).slice(0, 7))
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(item)
  }
  const href = '/app/organizations/' + o.id + '/events' + (o.locationId ? '?location=' + o.locationId : '')
  return (
    <>
      <div className="ev-title">
        <h1>{home ? 'Главная' : 'События'}</h1>
        {!home && manager && !offline && !list.isError && (
          <button aria-label="Создать событие" onClick={() => setForm('new')}>
            <Icon name="plus" />
          </button>
        )}
      </div>
      {!home && (
        <>
          <div className="ev-tabs">
            {['upcoming', 'past'].map((key, i) => (
              <button
                key={key}
                aria-pressed={tab === key}
                onClick={() => {
                  setTab(key)
                  apply({ ...values, day: '' })
                }}
              >
                {i ? 'Прошедшие' : 'Предстоящие'}
              </button>
            ))}
          </div>
          <div className="ev-tools">
            <label>
              <Icon name="search" />
              <input
                aria-label="Поиск событий"
                placeholder="Поиск событий"
                maxLength={160}
                value={search}
                onChange={(e) => apply({ ...values, search: e.target.value })}
              />
            </label>
            <button aria-expanded={show} onClick={() => setShow(!show)}>
              <Icon name="cal" />
              Календарь
            </button>
          </div>
          <div className="ev-point">
            <Icon name="org" />
            <PointPicker
              points={points}
              value={pointId}
              change={(pointId) => apply({ ...values, pointId })}
            />
          </div>
          {locations.isError && (
            <button className="ev-inline-error" onClick={() => void locations.refetch()}>
              Не удалось загрузить точки. Повторить
            </button>
          )}
          <div className="ev-count">
            <span>{data ? 'Событий · ' + data.pagination.total : ''}</span>
            <button onClick={() => setFilter(true)}>
              <Icon name="settings" />
              Фильтры{count ? ' · ' + count : ''}
            </button>
          </div>
        </>
      )}

      <div className="ev-layout">
        {!home && (
          <aside className="ev-calendar" data-open={show}>
            <div>
              <button aria-label="Предыдущий месяц" onClick={() => move(-1)}>
                <Icon name="back" />
              </button>
              <strong>{formatMonth(month)}</strong>
              <button aria-label="Следующий месяц" onClick={() => move(1)}>
                <Icon name="next" />
              </button>
            </div>
            <section>
              {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((d) => (
                <small key={d}>{d}</small>
              ))}
              {range.days.map((d) => (
                <button
                  key={d}
                  aria-label={displayDate(d)}
                  aria-current={d === today ? 'date' : undefined}
                  aria-pressed={day === d}
                  data-marked={!calendar.isError && calendar.data?.markedDays.includes(d)}
                  data-out={d.slice(0, 7) !== month}
                  onClick={() => apply({ ...values, day: d === day ? '' : d })}
                >
                  {Number(d.slice(8))}
                </button>
              ))}
            </section>
            {calendar.isError && (
              <div className="ev-inline-error">
                Не удалось загрузить отметки.{' '}
                <button onClick={() => void calendar.refetch()}>Повторить</button>
              </div>
            )}
            <div>
              <button
                onClick={() => {
                  setMonth(today.slice(0, 7))
                  apply({ ...values, day: '' })
                }}
              >
                Сегодня
              </button>
              <button onClick={() => apply({ ...values, day: '' })}>Все даты</button>
            </div>
          </aside>
        )}
        <div>
          {day && (
            <div className="ev-count">
              <button onClick={() => apply({ ...values, day: '' })}>{displayDate(day)} ×</button>
              <button onClick={() => apply(empty)}>Сбросить</button>
            </div>
          )}
          {offline && !list.isError && (
            <div className="ev-message" role="status">
              <strong>Нет подключения</strong>.{' '}
              {data && list.dataUpdatedAt
                ? 'Показаны сохранённые данные на ' +
                  new Date(list.dataUpdatedAt).toLocaleTimeString('ru-RU', {
                    hour: '2-digit',
                    minute: '2-digit',
                  }) +
                  '.'
                : 'Обновим события при восстановлении связи.'}
            </div>
          )}
          {list.isError ? (
            <EventFailure error={list.error} retry={() => void list.refetch()} />
          ) : offline && !data ? null : pending ? (
            <div className="ev-loading" role="status" aria-label="Загружаем события…">
              {[1, 2, 3].map((key) => (
                <div key={key}>
                  <i />
                  <span>
                    <b />
                    <b />
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <>
              {data && !data.events.length && (
                <EventNotice
                  title={
                    count
                      ? 'По выбранным условиям событий нет'
                      : tab === 'past'
                        ? 'История событий пока пуста'
                        : 'Предстоящих событий пока нет'
                  }
                  hint={count ? 'Попробуйте изменить условия поиска.' : 'Новые события появятся здесь.'}
                >
                  {count ? (
                    <button onClick={() => apply(empty)}>Сбросить фильтры</button>
                  ) : (
                    !home &&
                    !offline &&
                    manager &&
                    tab === 'upcoming' && <button onClick={() => setForm('new')}>Создать событие</button>
                  )}
                </EventNotice>
              )}
              {[...groups].map(([key, items]) => (
                <section key={key}>
                  <h2>{key}</h2>
                  {items.map((item) => (
                    <Card key={item.id} item={item} offline={offline} open={() => open(item.id)} />
                  ))}
                </section>
              ))}
              {data && !home && data.pagination.pages > 1 && (
                <nav className="ev-count">
                  <button disabled={page <= 1} onClick={() => setPage(page - 1)}>
                    Назад
                  </button>
                  {page} / {data.pagination.pages}
                  <button disabled={page >= data.pagination.pages} onClick={() => setPage(page + 1)}>
                    Далее
                  </button>
                </nav>
              )}
            </>
          )}
          {home && (
            <Link className="ev-clear" to={href}>
              Все события
            </Link>
          )}
        </div>
      </div>
      {filter && <FiltersPanel points={points} value={values} apply={apply} close={() => setFilter(false)} />}
      {eventId && !form && (
        <EventDetail organizationId={o.id} eventId={eventId} onClose={() => open()} onEdit={setForm} />
      )}
      {form && (
        <EventForm
          organization={o}
          event={form === 'new' ? undefined : form}
          onClose={() => setForm(null)}
          onSaved={(item) => {
            setForm(null)
            open(item.id)
          }}
        />
      )}
    </>
  )
}
