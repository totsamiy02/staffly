import { Capacitor, registerPlugin } from '@capacitor/core'
import type { AuthUser } from '../app/auth/auth-context'
import type { OrganizationSummary, NotificationPage } from '../app/organizations/types'

export type Versions = { dataConsentVersion: string; termsVersion: string }
export type DocumentName = 'privacy' | 'terms' | 'consent' | 'contacts' | 'guide'
export type Identity = Pick<AuthUser, 'id' | 'email' | 'displayName'>
type SignedIn = { user: Identity }
type Pending = { email: string; mode: 'connect' | 'register' }
type Receipt = { message: string }
type Credentials = { email: string; password: string }
type Confirmation = Credentials & { code: string; confirmPassword: string }
type Terms = Versions & { consentData: true; consentTerms: true }
type Session = { id: string; current: boolean; browser: string; device: string; lastUsedAt: string }
import type { WorkspaceOperations } from './workspace'
type Operations = WorkspaceOperations & {
  versions: [undefined, Versions]
  register: [{ email: string }, Receipt]
  'resend-verification': [{ email: string }, Receipt]
  'verify-email': [Confirmation & Terms, SignedIn]
  'forgot-password': [{ email: string }, Receipt]
  'reset-password': [Confirmation, Receipt]
  login: [Credentials, SignedIn]
  restore: [undefined, Partial<SignedIn>]
  logout: [undefined, object]
  organizations: [undefined, { organizations: OrganizationSummary[] }]
  notifications: [undefined, NotificationPage]
  sessions: [undefined, { sessions: Session[] }]
  document: [{ name: DocumentName }, object]
  yandex: [undefined, SignedIn | Pending]
  cancelYandex: [undefined, object]
  completeYandex: [{ currentPassword: string } | Terms, SignedIn]
}

// The plugin exposes business operations only. No raw HTTP or token getters.
type BarTheme = 'entry' | 'light' | 'dark'
const native = registerPlugin<{
  perform(input: object): Promise<unknown>
  setBars(options: { theme: BarTheme }): Promise<void>
}>('Staffly')

export function setBars(theme: BarTheme) {
  if (Capacitor.isNativePlatform()) void native.setBars({ theme }).catch(() => console.warn('System bars unavailable'))
}

export function perform<K extends keyof Operations>(
  action: K,
  ...args: Operations[K][0] extends undefined ? [] : [Operations[K][0]]
): Promise<Operations[K][1]> {
  return native.perform({ action, payload: args[0] }) as Promise<Operations[K][1]>
}

export function codeOf(error: unknown) {
  return String((error as { code?: string })?.code ?? '')
}
export function messageOf(error: unknown) {
  return error instanceof Error ? error.message : 'Не удалось выполнить запрос. Попробуйте ещё раз.'
}
