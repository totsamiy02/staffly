import { z } from 'zod'
import { normalizedEmail } from '../../shared/create-organization.ts'
export { normalizedEmail, locationBody, createOrganizationBody, updateOrganizationBody } from '../../shared/create-organization.ts'
export const uuid = z.string().uuid()
export const organizationIdParams = z.object({ organizationId: uuid })
export const memberParams = organizationIdParams.extend({ memberId: uuid })
export const memberListQuery = z.object({
  order: z.enum(['name', 'new', 'old']).optional(),
  directory: z.enum(['true', 'false']).optional(),
  pointId: uuid.optional(),
  positionId: z.union([uuid, z.literal("unassigned")]).optional(),
  page: z.coerce.number().int().min(1).max(100_000).optional(),
  pageSize: z.coerce.number().int().min(1).max(50).optional(),
  role: z.enum(['OWNER', 'ADMIN', 'MEMBER']).optional(),
  accessRoleId:uuid.optional(),
  search: z.string().trim().max(100).optional(),
})
export const inviteParams = z.object({ inviteId: uuid })
export const emailInvitationBody = z.object({ email: normalizedEmail, minor: z.literal(false).optional() }).strict()
export const codeInvitationBody = z.object({ minor: z.literal(false).optional() }).strict()
export const roleBody = z.object({ role: z.enum(['ADMIN', 'MEMBER']) })
export const inviteCodeBody = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z2-9]{4}(?:-[A-Z2-9]{4}){2}$/) })
export const ownershipRequestBody = z.object({ targetMemberId: uuid })
export const sensitiveCodeBody = z.object({ code: z.string().regex(/^\d{6}$/) })
