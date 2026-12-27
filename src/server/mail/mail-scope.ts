import { normalizeEmailCategories } from '../../app/notifications/email-preferences.ts'

type Scope = { enabled: boolean; categories: ReturnType<typeof normalizeEmailCategories> }

export function organizationOverrides(value: unknown): Record<string, Scope> {
  const stored = (value as { organizations?: Record<string, Scope> } | null)?.organizations
  return { ...stored }
}

export function mailScope(value: unknown, organizationId?: string | null): Scope {
  const custom = organizationId && organizationOverrides(value)[organizationId]
  return custom || { enabled: true, categories: normalizeEmailCategories(value) }
}

export function receivesMail(user: { emailNotificationsEnabled: boolean; emailNotificationCategories: unknown },
  organizationId: string | null | undefined, category: keyof Scope['categories']) {
  const scope = mailScope(user.emailNotificationCategories, organizationId)
  return user.emailNotificationsEnabled && scope.enabled && scope.categories[category]
}
