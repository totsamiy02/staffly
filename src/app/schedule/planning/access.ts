import type { OrganizationSummary } from '../../organizations/types.ts'

export function canConfigureSchedule(organization: OrganizationSummary) {
  return (
    organization.organizationPermissions?.includes('schedule.settings') ||
    [
      'coverage.manage',
      'schedule.settings',
      'schedule.templates',
      'positions.manage',
      'members.positions',
      'offers.settings',
    ].some((key) => organization.owner || organization.permissions?.includes(key))
  )
}
