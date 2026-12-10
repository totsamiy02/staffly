import { z } from 'zod'
import type { Prisma } from '../../generated/prisma/client.ts'
import { bundledLegalVersions, pendingRegistrationDays } from '../../shared/legal.ts'
import { ApiError } from '../api-error.ts'
import { prisma } from '../db.ts'

export const registrationVersionFields = {
  dataConsentVersion: z.string().min(1).max(80),
  termsVersion: z.string().min(1).max(80),
}

type Versions = { dataConsentVersion?: string; termsVersion?: string }

export async function registrationVersions(db: Pick<Prisma.TransactionClient, '$queryRaw'> = prisma) {
  const rows = await db.$queryRaw<{ key: string; revision: number }[]>`
    SELECT key, revision FROM public.platform_public_content WHERE key IN ('legal:terms', 'legal:consent')
  `
  const data = rows.find(row => row.key === 'legal:consent')
  const terms = rows.find(row => row.key === 'legal:terms')
  return {
    dataConsentVersion: data ? `publish:${data.revision}` : bundledLegalVersions.data,
    termsVersion: terms ? `publish:${terms.revision}` : bundledLegalVersions.terms,
  }
}

export async function registrationEvidence(tx: Prisma.TransactionClient, input: Versions, now: Date, source: 'EMAIL' | 'YANDEX') {
  const versions = await registrationVersions(tx)
  if (input.dataConsentVersion !== versions.dataConsentVersion
    || input.termsVersion !== versions.termsVersion) {
    throw new ApiError(409, 'LEGAL_VERSION_CHANGED', 'Документы обновились. Откройте актуальные версии и подтвердите выбор снова.')
  }
  return { ...versions, dataConsentAt: now, termsAcceptedAt: now, registrationConsentSource: source }
}

export async function expirePendingRegistrations(now = new Date()) {
  const cutoff = new Date(+now - pendingRegistrationDays * 86400_000)
  // Recheck the conditions under the row lock while allowing an in-flight registration to finish first.
  return prisma.$executeRaw`
    WITH expired AS (
      SELECT id FROM users WHERE email_verified_at IS NULL AND deleted_at IS NULL
        AND created_at <= ${cutoff} AND (last_security_email_at IS NULL OR last_security_email_at <= ${cutoff})
        AND NOT EXISTS (SELECT 1 FROM organization_members WHERE user_id = users.id)
        AND NOT EXISTS (SELECT 1 FROM auth_identities WHERE user_id = users.id)
        AND NOT EXISTS (SELECT 1 FROM organizations WHERE created_by_user_id = users.id)
      ORDER BY created_at LIMIT 200 FOR UPDATE SKIP LOCKED
    )
    DELETE FROM users WHERE id IN (SELECT id FROM expired)
  `
}
