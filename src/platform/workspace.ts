import type { AuthUser } from '../app/auth/auth-context'
import type {
  NotificationPage,
  OrganizationLocation,
  OrganizationSummary,
  PendingInvitation,
} from '../app/organizations/types'
import type { EmailSettings } from '../app/notifications/email-preferences-query'
import type { SecurityHistory } from '../app/security/events'
import type { PrivacyRequestItem } from '../shared/privacy-requests'
type Id = { id: string }
type Get<T = object> = [undefined, T]
type Write<T = object> = [{ body: object }, T]
type Profile = { user: AuthUser }
type Challenge = { challengeId: string; expiresAt: string }
type Upload = Write<{ uploadId: string }>
export type WorkspaceOperations = {
  saveAttachment: [{ resource: string; name: string }, object]
  saveWorkbook: [{ resource: string; name: string }, object]
  team: [{ resource: string; verb: string; body?: unknown }, unknown]
  inbox: [{ cursor: string }, NotificationPage]
  mark: [Id & { body: { unread: boolean; organizationId: string } }, object]
  readAll: Get
  profile: Get<Profile>
  saveProfile: Write<Profile>
  avatar: Upload
  logo: Upload
  media: [Id, { src: string }]
  locations: [Id, { locations: OrganizationLocation[] }]
  workspace: [Id & { point?: string }, { organization: OrganizationSummary }]
  createOrg: Write
  invites: Get<{ invitations: PendingInvitation[] }>
  accept: [Id, object]
  reject: [Id, object]
  preview: Write<{ invitation: PendingInvitation }>
  join: Write
  leaveInfo: [
    Id,
    {
      owner: boolean
      employmentPeriodId: string
      shifts: number
      tasks: number
      reviews: number
      locationCount: number
    },
  ]
  leave: [Id & { body: object }, object]
  mail: [{ id?: string }, EmailSettings]
  saveMail: Write<EmailSettings>
  history: [{ page: number }, SecurityHistory]
  privacy: [{ page: number }, { requests: PrivacyRequestItem[]; hasMore: boolean }]
  submit: Write
  lifecycle: Get<{
    ownedOrganizations: number
    policy: {
      departure: string
      account: string
      organization: string
      archives: string
      securityHistoryDays: number
      backupDays: number
    }
  }>
  deleteStart: Write<Challenge>
  deleteConfirm: Write
  methods: Get<{ hasPassword: boolean; yandex: { connected: boolean; email?: string; enabled: boolean } }>
  unlink: Write
  password: Write
  emailStart: Write<Challenge>
  emailConfirm: Write
  emailCancel: Write
  accountSite: Get
  systemAlerts: Get
  logoutAll: Get
  revoke: [Id, object]
  others: Get
}
