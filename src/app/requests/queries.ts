import { liveQueryOptions } from '../live-query.ts'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../auth/auth-context.tsx'
import type { RequestDetail, RequestList, RequestStatus, RequestTypesResponse } from './types.ts'
import type { OrganizationRole, OrganizationSummary } from '../organizations/types.ts'

export function useRequestTypes(organizationId: string, includeInactive = false, enabled = true) {
  const { locationId, apiRequest } = useAuth()
  return useQuery({ ...liveQueryOptions, enabled, queryKey: ['request-types', organizationId, includeInactive, locationId], queryFn: () => apiRequest<RequestTypesResponse>(`/organizations/${organizationId}/request-types${includeInactive ? '?includeInactive=true' : ''}`) })
}

export function useRequests(organization: OrganizationSummary, scope: 'mine' | 'incoming' | 'history' | 'staffing', filters: { pointId?: string; page: number; pageSize?: number; status?: RequestStatus; typeId?: string; memberId?: string; role?: OrganizationRole; roleId?:string; from?: string; to?: string; search?: string }) {
  const { locationId: requestedLocation, apiRequest } = useAuth()
  const organizationId = organization.id
  // The selected default may not have been written to tab storage yet.
  const locationId = requestedLocation ?? organization.locationId
  const query = new URLSearchParams({ page: String(filters.page), pageSize: String(filters.pageSize ?? 20) })
  if (locationId) query.set('locationId', locationId)
  if (filters.pointId) query.set('pointId', filters.pointId)
  if (filters.status) query.set('status', filters.status)
  if (filters.typeId) query.set('typeId', filters.typeId)
  if (filters.memberId) query.set('memberId', filters.memberId)
  if(filters.roleId)query.set('roleId',filters.roleId)
  if (filters.role) query.set('role', filters.role)
  if (filters.from) query.set('from', filters.from)
  if (filters.to) query.set('to', filters.to)
  if (filters.search) query.set('search', filters.search)
  return useQuery({ ...liveQueryOptions, queryKey: ['requests', organizationId, scope, filters, locationId], queryFn: () => apiRequest<RequestList>(`/organizations/${organizationId}/requests/${scope}?${query}`), placeholderData: (previous, previousQuery) => previousQuery?.queryKey[1] === organizationId && previousQuery.queryKey[2] === scope && previousQuery.queryKey.at(-1) === locationId ? previous : undefined })
}

export function useRequestDetail(organizationId: string, requestId: string | null) {
  const { locationId, apiRequest } = useAuth()
  return useQuery({ ...liveQueryOptions, queryKey: ['request', organizationId, requestId, locationId], queryFn: ({ signal }) => apiRequest<RequestDetail>(`/organizations/${organizationId}/requests/${requestId}?context=request`, { signal }), enabled: Boolean(requestId) })
}
