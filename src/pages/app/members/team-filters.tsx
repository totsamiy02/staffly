import { BackChevron } from '../../../component/ui/back-chevron.tsx'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useOrganizationMembers } from '../../../app/organizations/queries'

type Option = { id: string; name: string }
type Values = {
  from?: string
  to?: string
  role: string
  positionId: string
  pointId: string
  order: string
  pageSize: number
}
const initial: Values = { role: '', positionId: '', pointId: '', order: '', pageSize: 10 }
const orders = [
  { id: 'name', name: 'Имя · А–Я' },
  { id: 'new', name: 'Сначала новые' },
  { id: 'old', name: 'Сначала старые' },
]
type Props = {
  archive?: boolean
  org: string
  search: string
  value: Values
  apply: (v: Values) => void
  roles: Option[]
  positions: Option[]
  points: Option[]
}

export default function TeamFilters(props: Props) {
  const { value, apply, roles, positions, points } = props
  const [editing, setEditing] = useState(false)
  const dismiss = useCallback(() => setEditing(false), [])
  const allFields = [
    ['order', 'Сортировка', 'По умолчанию', orders],
    ['role', 'Роль', 'Все роли', roles],
    ['pointId', 'Рабочая точка', 'Все точки', points],
    ['positionId', 'Должность', 'Все должности', [{ id: 'unassigned', name: 'Без должности' }, ...positions]],
  ] as const
  const fields = allFields.filter(([key]) => !props.archive || key === 'order' || key === 'pointId')
  return (
    <>
      <button className="team-filter" aria-label="Фильтры и сортировка" onClick={() => setEditing(true)}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M3 7h5m4 0h9M3 17h9m4 0h5" />
          <circle cx="10" cy="7" r="2" />
          <circle cx="14" cy="17" r="2" />
        </svg>
      </button>
      {fields.map(
        ([key, label, , items]) =>
          value[key] && (
            <button className="team-chip" key={key} onClick={() => apply({ ...value, [key]: '' })}>
              {items.find((i) => i.id === value[key])?.name ?? label} ×
            </button>
          ),
      )}
      {(['from', 'to'] as const).map(
        (key) =>
          value[key] && (
            <button className="team-chip" key={key} onClick={() => apply({ ...value, [key]: '' })}>
              {key === 'from' ? 'С' : 'По'} {value[key]} ×
            </button>
          ),
      )}
      {editing && <Panel {...props} fields={fields} close={dismiss} />}
    </>
  )
}
function Panel({
  archive,
  value,
  org,
  search,
  apply,
  close,
  fields,
}: Props & {
  close: () => void
  fields: ReadonlyArray<readonly [Exclude<keyof Values, 'pageSize'>, string, string, readonly Option[]]>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const start = useRef(0)
  const [draft, setDraft] = useState(value)
  const invalid = !!(draft.from && draft.to && draft.from > draft.to)
  const preview = useOrganizationMembers(invalid ? undefined : org, {
    directory: !archive,
    former: archive,
    departedFrom: draft.from,
    departedTo: draft.to,
    search: search.trim() || undefined,
    page: 1,
    pageSize: draft.pageSize,
    accessRoleId: draft.role || undefined,
    pointId: draft.pointId || undefined,
    positionId: draft.positionId || undefined,
    order: draft.order || undefined,
  })
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('keydown', escape)
    return () => {
      dialog.close()
      document.removeEventListener('keydown', escape)
    }
  }, [close])
  const total = preview.isPlaceholderData ? undefined : preview.data?.pagination?.total
  return (
    <dialog
      className="team-panel"
      ref={ref}
      onCancel={close}
      aria-label="Фильтры"
      onClick={(e) => {
        if (e.target === ref.current && e.clientY < ref.current.getBoundingClientRect().top) close()
      }}
    >
      <header
        onTouchStart={(e) => (start.current = e.touches[0].clientY)}
        onTouchEnd={(e) => {
          if (e.changedTouches[0].clientY - start.current > 55) close()
        }}
      >
        <button onClick={close} aria-label="Назад"><BackChevron /></button>
        <strong>Фильтры</strong>
      </header>
      {fields.map(([key, label, all, items]) => (
        <label key={key}>
          {label}
          <select value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}>
            <option value="">{all}</option>
            {items.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
      ))}
      {archive && (
        <>
          <label>
            Исключён с
            <input
              type="date"
              value={draft.from ?? ''}
              onChange={(e) => setDraft({ ...draft, from: e.target.value })}
            />
          </label>
          <label>
            Исключён по
            <input
              type="date"
              value={draft.to ?? ''}
              onChange={(e) => setDraft({ ...draft, to: e.target.value })}
            />
          </label>
        </>
      )}
      <label>
        Показывать по
        <select
          value={draft.pageSize}
          onChange={(e) => setDraft({ ...draft, pageSize: Number(e.target.value) })}
        >
          {[10, 20, 50].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      {invalid ? (
        <p role="alert">Проверьте период исключения.</p>
      ) : preview.isError ? (
        <button onClick={() => void preview.refetch()}>Не удалось посчитать. Повторить</button>
      ) : (
        <button
          className="team-apply"
          disabled={total === undefined}
          onClick={() => {
            apply(draft)
            close()
          }}
        >
          Показать · {total ?? '…'}
        </button>
      )}
      <button onClick={() => setDraft(initial)}>Сбросить фильтры</button>
    </dialog>
  )
}
