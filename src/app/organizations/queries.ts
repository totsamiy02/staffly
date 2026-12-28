import { useState } from 'react'
import { liveQueryOptions } from '../live-query.ts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/auth-context.tsx'
import { withLocationScope } from './location-scope.ts'
import type { ActiveOrganizationInvitation, MemberPagination, OrganizationMember, OrganizationRole, OrganizationSummary, PendingInvitation } from './types.ts'

export function useOrganizations() {
  const { apiRequest, user } = useAuth()
  return useQuery({ ...liveQueryOptions, queryKey: ['organizations'], queryFn: () => apiRequest<{ organizations: OrganizationSummary[] }>('/organizations'), enabled: Boolean(user) })
}

export function usePendingInvitations() {
  const { apiRequest, user } = useAuth()
  return useQuery({ ...liveQueryOptions,
    queryKey: ['invitations'],
    queryFn: () => apiRequest<{ invitations: PendingInvitation[] }>('/invitations'),
    enabled: Boolean(user),
  })
}

export function useOrganization(organizationId: string | undefined) {
  const { locationId, apiRequest, user } = useAuth()
  return useQuery({ ...liveQueryOptions, queryKey: ['organization', organizationId, locationId], queryFn: ({ signal }) => apiRequest<{ organization: OrganizationSummary }>(`/organizations/${organizationId}`, { signal }), enabled: Boolean(user && organizationId), placeholderData: (previous, previousQuery) => previousQuery?.queryKey[1] === organizationId ? previous : undefined })
}

export function useOrganizationMembers(organizationId: string | undefined, options?: { page: number; pageSize: number; search?: string; role?: OrganizationRole; accessRoleId?:string; positionId?: string; directory?: boolean; order?: string; former?:boolean; departedFrom?:string; departedTo?:string; pointId?: string }) {
  const { locationId, apiRequest, user } = useAuth()
  const query = new URLSearchParams()
  if (options) {
    query.set('page', String(options.page)); query.set('pageSize', String(options.pageSize))
    if (options.search) query.set('search', options.search)
    if (options.accessRoleId) query.set('accessRoleId',options.accessRoleId)
    if (options.role) query.set('role', options.role)
    if (options.former) {
      query.set('state','former')
      if(options.departedFrom) query.set('departedFrom',options.departedFrom)
      if(options.departedTo) query.set('departedTo',options.departedTo)
    }
    if (options.order) query.set('order', options.order)
    if (options.directory) query.set('directory', 'true')
    if (options.pointId) query.set('pointId', options.pointId)
    if (options.positionId) query.set('positionId', options.positionId)
  }
  const suffix = query.size ? `?${query}` : ''
  return useQuery({ ...liveQueryOptions, queryKey: ['organization-members', organizationId, options, locationId], queryFn: () => apiRequest<{ members: OrganizationMember[]; pagination?: MemberPagination }>(`/organizations/${organizationId}/members${suffix}`), enabled: Boolean(user && organizationId), placeholderData: (previous, previousQuery) => previousQuery?.queryKey.at(-1) === locationId ? previous : undefined })
}

export function activeOrganizationInvitationsKey(organizationId: string | undefined, locationId?: string) {
  return ['organization-invitations', organizationId, locationId] as const
}

export function useActiveOrganizationInvitations(organizationId: string | undefined, enabled = true, pointId?: string) {
  const { locationId: activeLocationId, apiRequest, user } = useAuth()
  const locationId = pointId ?? activeLocationId
  return useQuery({
    ...liveQueryOptions,
    queryKey: activeOrganizationInvitationsKey(organizationId, locationId),
    queryFn: ({ signal }) => apiRequest<{ invitations: ActiveOrganizationInvitation[] }>(
      withLocationScope(`/organizations/${organizationId}/invitations`, locationId), { signal },
    ),
    enabled: Boolean(user && organizationId && enabled),
  })
}

export function useNotificationHistory(options: { limit?: number; cursor?: string; unread?: boolean; organizationId?: string; category?: string; locationId?: string | null } = {}) {
  const { apiRequest, user, locationId } = useAuth()
  const params = new URLSearchParams({ limit: String(options.limit ?? 20), unread: String(options.unread ?? false) })
  const filterLocationId = options.locationId === undefined ? locationId : options.locationId
  if (options.organizationId && filterLocationId) params.set('locationId', filterLocationId)
  if (options.cursor) params.set('cursor', options.cursor)
  if (options.organizationId) params.set('organizationId', options.organizationId)
  if (options.category) params.set('category', options.category)
  return useQuery({ ...liveQueryOptions, queryKey: ['notifications', options, options.organizationId ? filterLocationId : undefined], queryFn: () => apiRequest<import('./types.ts').NotificationPage>(`/notifications?${params}`), enabled: Boolean(user) })
}

export function useNotificationActions(organizationId?: string, category?: string, locationId?: string | null) {
  const [removingId, setRemovingId] = useState<string | null>(null)
  const { apiRequest, locationId: activePoint } = useAuth()
  const point = locationId === undefined ? activePoint : locationId
  const client = useQueryClient()
  const refresh = () => Promise.all(['notifications', 'invitations', 'organizations'].map(key => client.invalidateQueries({ queryKey: [key] })))
  const read = useMutation({ mutationFn: ({ id, unread = false }: { id: string; unread?: boolean }) => apiRequest(`/notifications/${id}/read`, { method: 'POST', body: { unread, organizationId } }), onSuccess: refresh })
  const invitation = useMutation({ mutationFn: ({ id, action }: { id: string; action: 'accept' | 'reject' }) => apiRequest(`/invitations/${id.replace('invite:', '')}/${action}`, { method: 'POST', body: {} }), onSuccess: refresh })
  const readAll = useMutation({ mutationFn: () => apiRequest('/notifications/read-all', { method: 'POST', body: { organizationId, category, locationId: organizationId ? point ?? undefined : undefined } }), onSuccess: refresh })
  const remove = useMutation({ mutationFn: async (id: string) => { await apiRequest(`/notifications/${id}${organizationId ? `?organizationId=${organizationId}` : ''}`, { method: 'DELETE' }); setRemovingId(id); await new Promise(resolve => window.setTimeout(resolve, 180)) }, onSuccess: refresh })
  return { read, invitation, readAll, remove, removingId, error: invitation.error || read.error || readAll.error || remove.error }
}

export function useLocations(organizationId: string | undefined) {
  const { apiRequest } = useAuth()
  return useQuery({ ...liveQueryOptions, queryKey: ['locations', organizationId], queryFn: ({ signal }) => apiRequest<{ locations: import('./types.ts').OrganizationLocation[] }>(`/organizations/${organizationId}/locations`, { signal }), enabled: Boolean(organizationId) })
}
export function useLocationTeams(organizationId: string) {
  const { apiRequest, locationId } = useAuth()
  return useQuery({ ...liveQueryOptions, queryKey: ['location-teams', organizationId, locationId], queryFn: () => apiRequest<{ teams: import('./types.ts').LocationTeam[] }>(`/organizations/${organizationId}/teams`) })
}

export function useOrganizationDirectory(organizationId: string, enabled = true, pointId?: string) {
  const { apiRequest, locationId } = useAuth()
  return useQuery({ ...liveQueryOptions, queryKey: ['location-directory', organizationId, pointId ?? locationId], queryFn: () => apiRequest<{ members: import('./types.ts').DirectoryMember[] }>(withLocationScope(`/organizations/${organizationId}/all-members`, pointId)), enabled })
}
