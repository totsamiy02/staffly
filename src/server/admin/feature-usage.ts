import type { RequestHandler } from 'express'
import type { AuthenticatedRequest } from '../auth.ts'
import type { MonitoredFeature } from '../../shared/monitored-features.ts'
import { safeError } from '../security/safe-error.ts'
import { recordFeature } from './collection.ts'

const routePrefix = '/organizations/:organizationId/'
const planningSections = new Set(['planning', 'workload', 'demand', 'coverage', 'team-settings', 'drafts', 'discussions'])
const workTimeSections = new Set(['attendance', 'time-correction', 'actual'])

export function featureForRoute(route: unknown, method: string): MonitoredFeature | undefined {
  if (typeof route !== 'string' || !route.startsWith(routePrefix) || method === 'OPTIONS') return

  const [module, section, resource, action] = route.slice(routePrefix.length).split('/')
  switch (module) {
    case 'schedule':
      if (section === 'timesheets') return 'timesheets'
      if (section === 'shifts' && workTimeSections.has(action)) return 'work-time'
      return planningSections.has(section) ? 'planning' : 'schedule'
    case 'shifts':
      return workTimeSections.has(resource) ? 'work-time' : 'schedule'
    case 'availability':
    case 'availability-members':
    case 'availability-shifts':
      return 'availability'
    case 'statistics':
      if (section === 'reports') return 'reports'
      if (section === 'work-time') return 'work-time'
      break
    case 'me':
      if (section === 'work-time') return 'work-time'
      break
    case 'members':
      if (resource === 'work-time') return 'work-time'
      if (resource === 'personnel') return 'employees'
      if (resource === 'departure') return 'departures'
      break
    case 'member-actions':
      return 'employees'
    case 'self-exits':
      return 'departures'
    case 'leave':
      if (method === 'POST') return 'departures'
      break
    case 'requests':
    case 'request-types':
      return 'requests'
    case 'vacations':
    case 'vacation-balance':
    case 'vacation-balances':
    case 'vacation-settings':
    case 'vacation-warnings':
    case 'vacation-campaigns':
      return 'vacations'
    case 'documents':
    case 'documents-members':
    case 'document-folders':
      return 'documents'
    case 'events':
    case 'attention':
      return module
    case 'subscription':
      if (method !== 'GET' && method !== 'HEAD') return 'subscription'
  }
}

export const collectFeatureUsage: RequestHandler = (request: AuthenticatedRequest, response, next) => {
  const organizationId = String(request.params.organizationId)
  response.once('finish', () => {
    if (!request.auth || response.statusCode < 200 || (response.statusCode >= 300 && response.statusCode !== 304)) return
    const feature = featureForRoute(request.route?.path, request.method)
    if (feature) {
      void recordFeature(organizationId, feature).catch(error => console.warn('Monitoring activity unavailable:', safeError(error)))
    }
  })
  next()
}
