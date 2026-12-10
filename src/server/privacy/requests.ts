import { z } from 'zod'
import { privacyRequestKinds } from '../../shared/privacy-requests.ts'
import { lockAccount, type AccountSession } from '../auth/account-security.ts'
import { ApiError } from '../api-error.ts'
import { prisma } from '../db.ts'

export const privacyRequestBody = z.object({
  submissionKey: z.uuid(),
  kind: z.enum(privacyRequestKinds),
  comment: z.string().trim().max(1000).optional().transform(value => value || null),
}).strict()

const select = { id: true, kind: true, status: true, comment: true, result: true, createdAt: true, updatedAt: true } as const
export async function listPrivacyRequests(userId: string, page: number) {
  const requests = await prisma.privacyRequest.findMany({
    where: { userId }, select, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * 25, take: 26,
  })
  return { requests: requests.slice(0, 25), hasMore: requests.length > 25 }
}

export async function submitPrivacyRequest(auth: AccountSession, body: z.infer<typeof privacyRequestBody>) {
  return prisma.$transaction(async tx => {
    await lockAccount(tx, auth)
    const userId = auth.userId
    const existing = await tx.privacyRequest.findUnique({
      where: { userId_submissionKey: { userId, submissionKey: body.submissionKey } }, select,
    })
    if (existing) {
      if (existing.kind !== body.kind || existing.comment !== body.comment) {
        throw new ApiError(409, 'PRIVACY_REQUEST_CHANGED', 'Обращение с этим номером уже отправлено.')
      }
      return existing
    }
    return tx.privacyRequest.create({ data: { userId, ...body }, select })
  })
}
