import { createContext, type ComponentType, type ReactNode } from 'react'
import type { RequestTab } from '../../../app/requests/navigation.ts'
import type { OrganizationSummary } from '../../../app/organizations/types.ts'

type HeaderProps = {
  organization: OrganizationSummary
  section: RequestTab
  actions?: ReactNode
  toolbar?: ReactNode
}

export const RequestHeader = createContext<ComponentType<HeaderProps> | null>(null)
