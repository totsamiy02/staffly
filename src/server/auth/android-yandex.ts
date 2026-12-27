import { createHash, randomBytes } from 'node:crypto'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { prisma } from '../db.ts'
import { ApiError } from '../api-error.ts'
import type { OAuthAttempt, User } from '../../generated/prisma/client.ts'
import type { YandexProfile } from './yandex-provider.ts'

// Independent of the provider's PKCE verifier. The browser only sees a
// challenge; the native client keeps the verifier until the one-time exchange.
export const androidChallenge = z.string().regex(/^[A-Za-z0-9_-]{43}$/)
const digest = (s: string) => createHash('sha256').update(s).digest('hex')
const expired = () => new ApiError(400, 'YANDEX_EXPIRED', 'Повторите вход через Яндекс.')

export async function androidCallback(record: OAuthAttempt, profile: YandexProfile) {
  const code = randomBytes(32).toString('base64url')
  await prisma.oAuthAttempt.update({
    where: { id: record.id },
    data: {
      stage: 'ANDROID_READY',
      browserHash: digest(code),
      profile,
      expiresAt: new Date(Date.now() + 90_000),
    },
  })
  return 'ru.staffly.app://oauth/finish?code=' + code
}

export function androidExchange(
  createSession: (user: User, req: Request, res: Response) => Promise<unknown>,
) {
  return async (req: Request, res: Response) => {
    const { code, verifier } = z
      .object({ code: androidChallenge, verifier: androidChallenge })
      .parse(req.body)
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    const where = {
      purpose: 'ANDROID',
      stage: 'ANDROID_READY',
      browserHash: digest(code),
      returnTo: challenge,
      expiresAt: { gt: new Date() },
    }
    const record = await prisma.oAuthAttempt.findFirst({ where })
    if (!record) throw expired()
    const profile = record.profile as YandexProfile
    const identity = await prisma.authIdentity.findUnique({
      where: { provider_subject: { provider: 'yandex', subject: profile.subject } },
      include: { user: true },
    })
    if (identity) {
      const consumed = await prisma.oAuthAttempt.deleteMany({ where: { ...where, id: record.id } })
      if (!consumed.count) throw expired()
      if (identity.user.deletedAt || !identity.user.emailVerifiedAt) {
        throw new ApiError(403, 'YANDEX_ACCOUNT_UNAVAILABLE', 'Аккаунт недоступен.')
      }
      const updated = await prisma.authIdentity.updateMany({
        where: { id: identity.id, userId: identity.user.id, provider: 'yandex', subject: profile.subject },
        data: { lastLoginAt: new Date() },
      })
      if (!updated.count) throw expired()
      res.json(await createSession(identity.user, req, res))
      return
    }
    if (!profile.email) throw new ApiError(400, 'YANDEX_EMAIL_REQUIRED', 'Яндекс не передал почту.')
    const account = await prisma.user.findUnique({ where: { email: profile.email } })
    if (account && (!account.emailVerifiedAt || account.deletedAt || !account.passwordHash)) {
      await prisma.oAuthAttempt.deleteMany({ where: { ...where, id: record.id } })
      throw new ApiError(
        403,
        'YANDEX_CONFIRM_ACCOUNT',
        'Сначала войдите в Staffly прежним способом или завершите подтверждение почты.',
      )
    }
    const secret = randomBytes(32).toString('base64url')
    const claimed = await prisma.oAuthAttempt.updateMany({
      where: { ...where, id: record.id },
      data: {
        purpose: 'ANDROID',
        stage: 'PENDING',
        returnTo: '/app',
        browserHash: digest(secret),
        expiresAt: new Date(Date.now() + 600_000),
      },
    })
    if (!claimed.count) throw expired()
    res.json({
      pending: record.id + '.' + secret,
      email: profile.email,
      mode: account ? 'connect' : 'register',
    })
  }
}
