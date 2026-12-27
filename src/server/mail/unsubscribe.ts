import { createHmac } from 'node:crypto'
import { jwtVerify, SignJWT } from 'jose'
import { z } from 'zod'
import { ApiError } from '../api-error.ts'
import { prisma } from '../db.ts'

const audience = 'staffly-work-email-opt-out'
const lifetime = 90 * 86400
const key = () => createHmac('sha256', process.env.JWT_SECRET!).update(audience).digest()
const claims = z.object({ sub: z.uuid(), version: z.number().int().nonnegative() })
export const unsubscribeBody = z.object({ token: z.string().max(512), confirm: z.literal(true) }).strict()

export async function workEmailUnsubscribePath(userId: string, securityVersion: number, now = new Date()) {
  const issued = Math.floor(+now / 1000)
  const token = await new SignJWT({ version: securityVersion }).setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId).setAudience(audience).setIssuedAt(issued).setExpirationTime(issued + lifetime).sign(key())
  return `/email/unsubscribe#${token}`
}

export async function unsubscribeWorkEmail(token: string) {
  const invalid = () => new ApiError(400, 'UNSUBSCRIBE_LINK_INVALID', 'Ссылка недействительна или истекла. Управляйте письмами в настройках аккаунта.')
  const verified = await jwtVerify(token, key(), { audience, algorithms: ['HS256'], maxTokenAge: lifetime }).catch(() => null)
  const result = claims.safeParse(verified?.payload)
  if (!result.success) throw invalid()
  await prisma.$transaction(async tx => {
    const { sub: id, version } = result.data
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${id}::uuid FOR UPDATE`
    const user = await tx.user.findUnique({ where: { id }, select: { deletedAt: true, emailVerifiedAt: true, securityVersion: true, emailNotificationsEnabled: true } })
    if (!user || user.deletedAt || !user.emailVerifiedAt || user.securityVersion !== version) throw invalid()
    if (!user.emailNotificationsEnabled) return
    await tx.user.update({ where: { id }, data: { emailNotificationsEnabled: false, emailPreferencesRevision: { increment: 1 } } })
    await tx.emailDelivery.updateMany({ where: { userId: id, status: 'PENDING', category: { not: null } }, data: { status: 'SKIPPED', lockedUntil: null } })
  })
  return { enabled: false as const }
}
