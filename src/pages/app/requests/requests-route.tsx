import { RequestHeader } from './request-header-context.ts'
import { lazy, Suspense, useContext, useEffect, useLayoutEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { canAccess } from '../../../app/access/catalog.ts'
import type { OrganizationRole, OrganizationSummary } from '../../../app/organizations/types.ts'
import { requestSections } from '../../../app/requests/navigation.ts'
import { useRequests } from '../../../app/requests/queries.ts'
import type { RequestStatus } from '../../../app/requests/types.ts'
import { useModuleFilters } from '../../../app/workspace/module-filters.ts'
import Skeleton from '../../../component/ui/skeleton.tsx'

const RequestsPage = lazy(() => import('./requests-page.tsx'))

export default function RequestsRoute({ organization }: { organization: OrganizationSummary }) {
  const [params] = useSearchParams()
  const sections = requestSections(organization)
  const selected = sections.find(section => section.id === params.get('tab'))?.id ?? sections[0]?.id ?? 'mine'
  if (selected === 'vacations' || selected === 'offers') {
    return <RequestsPage organization={organization} section={selected} />
  }
  return <RequestListRoute organization={organization} />
}

function RequestListRoute({ organization }: { organization: OrganizationSummary }) {
  // Commit the observer while React loads the view. Only one query owns the
  // current URL, saved filters and debounced search, including on deep links.
  const state = useRequestList(organization)
  return <Suspense fallback={<Skeleton label="Загрузка раздела…" variant="page" className="route-loading" />}>
    <RequestsPage organization={organization} section="list" state={state} />
  </Suspense>
}

function useRequestList(organization: OrganizationSummary) {
  const reviewer = canAccess(organization, 'requests.view')
  const ownRequests = canAccess(organization, 'requests.own'), staffingAccess = canAccess(organization, 'staffing.respond') || canAccess(organization, 'staffing.create')
  const defaultScope = ownRequests ? 'mine' : reviewer ? 'incoming' : 'staffing'
  const [params, setParams] = useSearchParams()
  const initialScope = params.get('tab')
  const scope = initialScope === 'staffing' && staffingAccess ? 'staffing' : reviewer && (initialScope === 'incoming' || initialScope === 'history') ? initialScope : defaultScope
  const mobile = !!useContext(RequestHeader)
  const filters = useModuleFilters(scope === 'staffing' ? 'requests-staffing' : 'requests', organization.id, {
    pointId: scope === 'staffing' ? 'all' : organization.locationId ?? 'all',
    memberId: '',
    from: '',
    to: '',
    page: 1,
    pageSize: mobile ? 5 : 20,
    typeId: '',
    role: '',
    search: '',
    status: '' as RequestStatus | ''
  }, {pageSize: n => [5,10,20,50].includes(Number(n)),page: n=> Number(n)<=100000,search:s=>String(s).length<=100}, mobile)
  const [pointId] = filters.field('pointId')
  const [memberId] = filters.field('memberId')
  const [from] = filters.field('from'), [to] = filters.field('to')
  const [page] = filters.field('page')
  const [typeId] = filters.field('typeId')
  const [role] = filters.field('role')
  const [search] = filters.field('search')
  const [status] = filters.field('status')
  const [debouncedSearch, setDebouncedSearch] = useState(() => search.trim())
  useLayoutEffect(() => {
    if (initialScope === 'absences') setParams(current => {
      const next = new URLSearchParams(current)
      next.set('tab', 'mine')
      return next
    }, { replace: true })
  }, [initialScope, setParams])
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim())
    }, 250)
    return () => window.clearTimeout(timer)
  }, [search])
  const list = useRequests(organization, scope, {
    page,
    pageSize: filters.field('pageSize')[0],
    pointId: pointId || undefined,
    memberId: memberId || undefined,
    from: from || undefined,
    to: to || undefined,
    status: scope === 'incoming' ? undefined : status || undefined,
    typeId: typeId || undefined,
    role: scope === 'mine' || !['OWNER', 'ADMIN', 'MEMBER'].includes(role) ? undefined : role as OrganizationRole,
    roleId: scope === 'mine' || ['OWNER', 'ADMIN', 'MEMBER'].includes(role) ? undefined : role || undefined,
    search: scope === 'mine' ? undefined : debouncedSearch || undefined
  })
  return { scope, filters, list, debouncedSearch, reviewer } as const
}

export type RequestListState = ReturnType<typeof useRequestList>
