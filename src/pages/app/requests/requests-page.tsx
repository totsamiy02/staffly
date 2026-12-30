import { useContext } from 'react'
import { RequestHeader } from './request-header-context.ts'
import { RequestsSkeleton } from '../shared/list-skeleton.tsx'
import ModuleIcon from '../../../component/ui/module-icon.tsx'
import type { RequestListState } from './requests-route.tsx'
import AsyncPanel from '../../../component/ui/async-panel.tsx'
import { useAccessRoles } from '../../../app/access/queries.ts'
import Skeleton from '../../../component/ui/skeleton.tsx'
import { canAccess } from '../../../app/access/catalog.ts'
import RequestsWorkspace from './requests-workspace.tsx'
import { useLocations, useOrganizationDirectory } from '../../../app/organizations/queries.ts'
import EmployeePicker from '../shared/employee-picker.tsx'
import DatePicker from '../../../component/ui/date-picker/date-picker.tsx'
import Select from '../../../component/ui/select/select.tsx'
import { lazy, Suspense, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { OrganizationSummary } from '../../../app/organizations/types.ts'
import { useRequestTypes } from '../../../app/requests/queries.ts'
import type { RequestStatus, StaffRequest } from '../../../app/requests/types.ts'
import AnimatedOverlay from '../../../component/ui/modal/animated-overlay.tsx'
import DocumentDialog from '../../../component/ui/modal/document-dialog.tsx'
import './requests.scss'
import './requests-redesign.scss'
import { requestCountLabel, statusLabels } from './request-format.ts'
import RequestCard from './request-card.tsx'

const VacationPlanning = lazy(() => import('./vacations/vacation-planning.tsx'))
const RequestOffers = lazy(() => import('./request-offers.tsx'))
const RequestForm = lazy(() => import('./request-form.tsx').then(module => ({ default: module.RequestForm })))
const RequestDrawer = lazy(() => import('./request-drawer.tsx').then(module => ({ default: module.RequestDrawer })))

type Props = { organization: OrganizationSummary } & (
  | { section: 'list'; state: RequestListState }
  | { section: 'vacations' | 'offers' }
)

function PendingRequest({ close }: { close: () => void }) {
  return <DocumentDialog title="Заявка" eyebrow="Заявки" onClose={close} className="request-form-dialog">
    <Skeleton label="Загружаем заявку…" />
  </DocumentDialog>
}

export default function RequestsPage(props: Props) {
  const { organization } = props
  if (props.section === 'list') return <RequestListPage organization={organization} state={props.state} />
  if (props.section === 'offers') return <RequestOffers organization={organization} />
  return <RequestsWorkspace organization={organization} section="vacations">
    <VacationPlanning organization={organization} />
  </RequestsWorkspace>
}

function RequestListPage({ organization, state }: { organization: OrganizationSummary; state: RequestListState }) {
  const mobile = !!useContext(RequestHeader)
  const { scope, filters, list, debouncedSearch, reviewer } = state
  const [params, setParams] = useSearchParams()
  const points = useLocations(organization.id)
  const [pointId, setPointId] = filters.field('pointId')
  const [extraFilters, setExtraFilters] = useState(false)
  const authorFilters = reviewer && (scope === 'incoming' || scope === 'history')
  const members = useOrganizationDirectory(organization.id, extraFilters && authorFilters)
  const filterMembers = members.data?.members.filter(member => member.locations.some(point => pointId === 'all' || !pointId || point.locationId === pointId)) ?? []
  const [memberId, setMemberId] = filters.field('memberId')
  const [from, setFrom] = filters.field('from'), [to, setTo] = filters.field('to')
  const [pageSize,setPageSize]=filters.field('pageSize')
  const [page, setPage] = filters.field('page')
  const [typeId, setTypeId] = filters.field('typeId')
  const [role, setRole] = filters.field('role')
  const types = useRequestTypes(organization.id, false, extraFilters)
  const accessRoles = useAccessRoles(organization.id, extraFilters && authorFilters)
  const [search, setSearch] = filters.field('search')
  const [status, setStatus] = filters.field('status')
  const [creating, setCreating] = useState(Boolean(params.get('changeShift') || params.get('proposeShift') || params.get('dayOffShift') || params.get('reportAbsence') || params.get('staffing')))
  const [editingRequest, setEditingRequest] = useState<StaffRequest | null>(null)
  const selectedId = params.get('request')
  function openRequest(id: string) {
    setParams((current) => {
      const result = new URLSearchParams(current)
      result.set('tab', scope)
      result.set('request', id)
      return result
    })
  }
  function closeRequest() {
    setParams((current) => {
      const result = new URLSearchParams(current)
      result.delete('request')
      return result
    }, { replace: true })
  }

  const allPoints = !pointId || pointId === 'all'
  const filteredPoint = points.data?.locations.find(point => point.id === pointId)
  const activeLabels = [
    typeId && (types.data?.types.find(item => item.id === typeId)?.name ?? 'Тип заявки'),
    status && (statusLabels[status as keyof typeof statusLabels] ?? 'Статус'),
    role && (role === 'OWNER' ? 'Владелец' : accessRoles.data?.roles.find(item => item.id === role)?.name ?? 'Роль автора'),
    memberId && (filterMembers.find(item => item.id === memberId)?.displayName ?? 'Сотрудник'),
    search,
    (from || to) && [from, to].map(date => date ? date.split('-').reverse().join('.') : '…').join(' – '),
  ].filter(Boolean)
  const appliedFilters = mobile ? activeLabels.length : [from, to, memberId, role, typeId, status, search, !mobile && scope === 'incoming' && !allPoints].filter(Boolean).length
  function resetPoint() {
    setPointId('all')
    setMemberId('')
    setPage(1)
  }
  function resetFilters() {
    setFrom('')
    setTo('')
    setMemberId('')
    setRole('')
    setTypeId('')
    setStatus('')
    setSearch('')
    resetPoint()
  }
  const createAction = (scope === 'mine' && canAccess(organization, 'requests.create') && (organization.assignedToLocation !== false || organization.owner) || scope === 'staffing' && canAccess(organization, 'staffing.create')) && <button aria-label="Создать заявку" className="app-primary app-action-icon" onClick={() => {
      if (scope === 'staffing') setParams(current => {
        const next = new URLSearchParams(current)
        next.set('staffing', '1')
        return next
      })
      setCreating(true)
    }}><ModuleIcon section="requests" />Создать заявку</button>

  return <RequestsWorkspace
    organization={organization}
    section={scope}
    actions={createAction}
    toolbar={<div className="request-list-toolbar">
      <span>
        {list.data ? mobile ? 'Заявок · ' + list.data.pagination.total : requestCountLabel(list.data.pagination.total) : 'Заявки'}
      </span>
      {mobile ? <span className="request-list-area">
        <button className="rq-scope" type="button" aria-label="Фильтр по точке" onClick={() => setExtraFilters(true)}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M3 21V3h11v18M14 8h6v13M1 21h22M7 7h3M7 11h3M7 15h3"/></svg>
          <span>{allPoints ? authorFilters ? 'Все управляемые точки' : 'Все точки' : filteredPoint?.name ?? organization.location?.name ?? 'Выбранная точка'}</span>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
        </button>
        {!allPoints && <button type="button" className="rq-clear" onClick={resetPoint} aria-label="Сбросить фильтр точки">×</button>}
      </span> : scope === 'incoming' && <span className="request-list-area">
        <span aria-label={allPoints ? 'Область входящих заявок: все управляемые точки' : undefined}>
          {allPoints ? 'Все точки' : filteredPoint?.name ?? 'Выбранная точка'}
        </span>
        {!allPoints && <button type="button" className="app-secondary" onClick={resetPoint} aria-label="Сбросить фильтр точки">×</button>}
      </span>}
      <button
        className="app-secondary"
        aria-label="Фильтры"
        aria-description={appliedFilters > 0 ? `Активных фильтров: ${appliedFilters}` : undefined}
        aria-expanded={extraFilters}
        onClick={() => setExtraFilters(true)}><svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          aria-hidden="true">
          {mobile ? <><path d="M2 7h5m5 0h10M2 17h10m5 0h5"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/></> : <path d="M4 6h16M7 12h10M10 18h4" />}
        </svg>Фильтры{appliedFilters > 0 && <small aria-hidden="true">
          {appliedFilters}
        </small>}</button>
    </div>}>
    {mobile && activeLabels.length > 0 && <div className="rq-tags">
      {activeLabels.map((label, index) => <button key={index} onClick={() => setExtraFilters(true)}>{label}</button>)}
      <button onClick={resetFilters}>Сбросить все</button>
    </div>}
    {extraFilters && <AnimatedOverlay variant="modal" onClose={() => setExtraFilters(false)}>
      {close => <DocumentDialog
        title="Фильтры"
        className="request-filters-dialog"
        eyebrow=""
        scrollBody
        onClose={close}
        footer={
          <footer>
            <button className="app-secondary" onClick={resetFilters}>Сбросить</button>
            <button className="app-primary" onClick={close}>Готово</button>
          </footer>
        }>
        <div className="request-filter-dialog-fields filter-grid">
          {authorFilters && <>
            <label className={scope === 'incoming' ? 'filter-grid__wide' : undefined}>
              <span>{mobile ? 'Имя, фамилия или почта' : 'Поиск заявки'}</span>
              <input
                type="search" maxLength={100}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value)
                  setPage(1)
                }}
                placeholder={mobile ? undefined : 'Имя, фамилия или почта'}
                autoComplete="off" />
            </label>
          </>}
          <label className={scope === 'mine' || scope === 'staffing' ? 'filter-grid__wide' : undefined}>
            <span>Точка</span>
            <Select value={pointId} onChange={event => {
              setPointId(event.target.value)
              setMemberId('')
              setPage(1)
            }}>
              <option value="all">
                {scope === 'mine' || scope === 'staffing' ? 'Все точки' : 'Все управляемые точки'}
              </option>
              {points.data?.locations.filter(point => !point.archivedAt && (scope === 'mine' || scope === 'staffing' || point.permissions?.includes('requests.view'))).map(point => <option key={point.id} value={point.id}>
                {point.name}
              </option>)}
            </Select>
          </label>
          <label>
            <span>Тип заявки</span>
            <Select value={typeId} onChange={(event) => {
              setTypeId(event.target.value)
              setPage(1)
            }}>
              <option value="">Все типы</option>
              {types.data?.types.map((type) => <option value={type.id} key={type.id}>
                {type.name}
              </option>)}
            </Select>
          </label>
          {scope !== 'incoming' && <label>
            <span>Статус</span>
            <Select value={status} onChange={(event) => {
              setStatus(event.target.value as RequestStatus | '')
              setPage(1)
            }}>
              <option value="">Все статусы</option>
              {Object.entries(statusLabels).filter(([value]) => scope === 'mine' || scope === 'staffing' || value !== 'PENDING').map(([value, label]) => <option value={value} key={value}>
                {label}
              </option>)}
            </Select>
          </label>}
          {authorFilters && <>
            <label>
              <span>Роль автора</span>
              <Select value={role} onChange={(event) => {
                setRole(event.target.value)
                setPage(1)
              }}>
                <option value="">Все роли</option>
                <option value="OWNER">Владелец</option>
                {accessRoles.data?.roles.filter(r => r.systemCode !== 'OWNER').map(r => <option key={r.id} value={r.id}>
                  {r.name}
                </option>)}
              </Select>
            </label>
            <div>
              <EmployeePicker
                members={filterMembers}
                value={memberId}
                onChange={value => {
                  setMemberId(value)
                  setPage(1)
                }}
                required={false}
                emptyLabel="Все сотрудники" />
            </div>
          </>}
          <label>
            <span>Период с</span>
            <DatePicker placeholder={mobile ? 'ДД.ММ.ГГГГ' : undefined} value={from} onChange={event => {
              setFrom(event.target.value)
              setPage(1)
            }} />
          </label>
          <label>
            <span>По</span>
            <DatePicker placeholder={mobile ? 'ДД.ММ.ГГГГ' : undefined}
              min={from}
              value={to}
              onChange={event => {
                setTo(event.target.value)
                setPage(1)
              }} />
          </label>
          <label><span>{mobile ? 'Записей на странице' : 'Показывать по'}</span>
            <Select aria-label="Показывать по" value={String(pageSize)} onChange={event=>{setPageSize(Number(event.target.value));setPage(1)}}>
              {[5,10,20,50].map(n=><option key={n} value={String(n)}>{n}</option>)}
            </Select>
          </label>
        </div>
      </DocumentDialog>}
    </AnimatedOverlay>}
    <AsyncPanel
      pending={list.isLoading} label="Загружаем заявки…" pendingContent={<RequestsSkeleton />}
      identity={`${scope}:${page}:${pointId}:${memberId}:${from}:${to}:${status}:${typeId}:${role}:${debouncedSearch}`}
      minHeight={320}>
      {list.isError ? <div className="app-state">
        <p>Не удалось загрузить заявки.</p>
        <button className="app-secondary" onClick={() => void list.refetch()}>Повторить</button>
      </div> : !list.data?.requests.length ? <div className="requests-empty">
        <h2>
          {scope === 'staffing' ? 'Открытых подмен пока нет' : scope === 'mine' ? 'У вас пока нет заявок' : scope === 'incoming' ? 'Нет заявок для рассмотрения' : 'В архиве пока пусто'}
        </h2>
        <p>
          {scope === 'staffing' ? 'Здесь появятся заявки точек, которым нужны сотрудники на смену.' : scope === 'mine' ? 'Создайте заявку, когда потребуется отпуск, отгул или изменение смены.' : scope === 'incoming' ? 'Новые заявки участников организации появятся здесь, в том числе ваши.' : 'Здесь появятся решённые и отменённые заявки организации.'}
        </p>
      </div> : <div className="requests-list">
        <div className="request-table-header" aria-hidden="true">
          <span>Сотрудник</span>
          <span>Тип / точка</span>
          <span>Период</span>
          <span>Дней</span>
          <span>Статус</span>
          <span>Дата подачи</span>
          <span />
        </div>
        {list.data.requests.map((request) => <RequestCard
          key={request.id}
          request={request}
          incoming={scope !== 'mine'}
          onOpen={() => openRequest(request.id)} />)}
      </div>}
      {list.data && list.data.pagination.pages > 1 && <nav className="members-pagination">
        <button
          className="app-secondary"
          disabled={page === 1}
          onClick={() => setPage((value) => value - 1)}>Назад</button>
        <span>Показано {list.data.requests.length} из {list.data.pagination.total} · Страница {page} из {Math.max(1, list.data.pagination.pages)}</span>
        <button
          className="app-secondary"
          disabled={page >= list.data.pagination.pages}
          onClick={() => setPage((value) => value + 1)}>Далее</button>
      </nav>}
    </AsyncPanel>
    {creating && <AnimatedOverlay variant="modal" onClose={() => setCreating(false)}>
      {close => <Suspense fallback={<PendingRequest close={close} />}>
        <RequestForm
          organization={organization}
          initialSystemCode={params.has('staffing') || scope === 'staffing' ? 'STAFFING' : params.has('dayOffShift') ? 'DAY_OFF' : params.has('reportAbsence') ? 'SICK' : undefined}
          initialShiftId={params.get('changeShift') ?? params.get('dayOffShift') ?? undefined}
          initialProposal={params.has('proposeShift')}
          initialProposalDate={params.get('proposalDate') ?? undefined}
          onClose={() => {
            setParams(current => {
              const next = new URLSearchParams(current)
              next.delete('staffing')
              next.delete('dayOffShift')
              next.delete('reportAbsence')
              next.delete('changeShift')
              next.delete('proposeShift')
              next.delete('proposalDate')
              return next
            }, { replace: true })
            close()
          }} />
      </Suspense>}
    </AnimatedOverlay>}
    {editingRequest && <AnimatedOverlay variant="modal" onClose={() => setEditingRequest(null)}>
      {close => <Suspense fallback={<PendingRequest close={close} />}>
        <RequestForm
          organization={organization}
          request={editingRequest}
          onClose={close} />
      </Suspense>}
    </AnimatedOverlay>}
    {selectedId && <AnimatedOverlay variant="modal" onClose={closeRequest}>
      {close => <Suspense fallback={<PendingRequest close={close} />}>
        <RequestDrawer
          organization={organization}
          requestId={selectedId}
          scope={params.get('tab') === 'incoming' ? 'incoming' : scope}
          onEdit={(item) => {
            closeRequest()
            setEditingRequest(item)
          }}
          onClose={closeRequest} />
      </Suspense>}
    </AnimatedOverlay>}
  </RequestsWorkspace>
}
