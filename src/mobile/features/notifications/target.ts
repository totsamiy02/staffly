import type { HistoryNotification } from '../../../app/organizations/types'

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
export type InboxTarget = {
  org: string
  point?: string
  module: 'requests' | 'schedule' | 'events' | 'documents'
  url: string
}

export function inboxTarget(n: HistoryNotification): InboxTarget | null {
  const org = n.organization.id
  const prefix = '/app/organizations/' + org + '/'
  if (!n.href || !uuid.test(org) || (n.locationId && !uuid.test(n.locationId))) return null
  const href = n.href.startsWith(prefix.slice(0, -1) + '?selfExit=')
    ? prefix + 'schedule?' + n.href.split('?')[1]
    : n.href
  if (!href.startsWith(prefix)) return null
  const [path, query] = href.slice(prefix.length).split('?')
  const module = path.split('/')[0]
  if (module !== 'requests' && module !== 'schedule' && module !== 'events' && module !== 'documents')
    return null
  if (
    path !== module &&
    path !== 'schedule/timesheet' &&
    !(path.startsWith('schedule/drafts/') && uuid.test(path.slice(16)))
  )
    return null
  const params = new URLSearchParams(query)
  if (module === 'events') {
    // Point-scoped event notifications already include the selected location.
    if (params.has('location')) {
      if (params.getAll('location').length !== 1 || params.get('location') !== n.locationId) return null
      params.delete('location')
    }
    const eventId = params.get('event')
    if (!eventId || !uuid.test(eventId) || Array.from(params).length !== 1) return null
    if (n.eventId && eventId !== n.eventId) return null
  }
  for (const [key, value] of params) {
    if (key === 'tab' && ['mine', 'history', 'incoming', 'staffing', 'offers', 'vacations'].includes(value))
      continue
    if (
      (key === 'view' && value === 'mine') ||
      (key === 'month' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)) ||
      (key === 'year' && /^\d{4}$/.test(value))
    )
      continue
    if (['absences', 'availabilityConflicts'].includes(key) && value === '1') continue
    if (
      ![
        'request',
        'campaign',
        'offer',
        'selfExit',
        'availability',
        'shift',
        'absence',
        'document',
        'event',
      ].includes(key) ||
      !uuid.test(value)
    )
      return null
  }
  if (n.locationId) params.set('location', n.locationId)
  return { org, point: n.locationId ?? undefined, module, url: prefix + path + '?' + params }
}
