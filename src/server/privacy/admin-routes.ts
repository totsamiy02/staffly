import { Router, type Request } from 'express'
import { z } from 'zod'
import { ApiError } from '../api-error.ts'
import { adminPool, adminTransaction } from '../admin/database.ts'
import { audit, requireAdminSession } from '../admin/security.ts'
import { purgeEnabled } from './policy.ts'
import { legalOperator } from './operator.ts'

const resolution = z.object({
  status: z.enum(['IN_REVIEW', 'RESOLVED', 'DECLINED']),
  result: z.string().trim().max(1000).optional(),
  expectedUpdatedAt: z.iso.datetime(),
}).strict().refine(value => value.status === 'IN_REVIEW' || Boolean(value.result), { message: 'Укажите результат рассмотрения.' })

async function requirePrivacyOperator(request: Request) {
  const access = await requireAdminSession(request)
  if (!access.actor.privacyOperator) {
    await audit(adminPool(), access.actor.userId, 'ACCESS_DENIED', 'DENIED', access.session.id, 'PRIVACY_REQUEST')
    throw new ApiError(403, 'PRIVACY_ROLE_REQUIRED', 'Раздел доступен оператору персональных данных.')
  }
  return access
}

export function createPrivacyAdminRouter() {
  const router = Router()
  router.get('/', async (request, response) => {
    const { actor, session } = await requirePrivacyOperator(request)
    const page = z.coerce.number().int().min(1).max(10000).default(1).parse(request.query.page)
    const { rows } = await adminPool().query(`SELECT id, user_id AS "userId", kind, status, comment, result,
      created_at AS "createdAt", updated_at AS "updatedAt"
      FROM public.privacy_requests ORDER BY created_at DESC, id DESC LIMIT 26 OFFSET $1`, [(page - 1) * 25])
    await audit(adminPool(), actor.userId, 'PRIVACY_REQUESTS_VIEWED', 'SUCCEEDED', session.id, 'PRIVACY_REQUEST')
    await requirePrivacyOperator(request)
    response.json({ requests: rows.slice(0, 25), hasMore: rows.length > 25, cleanupEnabled: purgeEnabled(), operator: legalOperator() })
  })
  router.patch('/:id', async (request, response) => {
    const { actor, session } = await requirePrivacyOperator(request)
    const id = z.uuid().parse(request.params.id)
    const input = resolution.parse(request.body)
    await adminTransaction(async db => {
      const { rowCount } = await db.query(`UPDATE public.privacy_requests SET status=$2, result=$3, updated_at=clock_timestamp()
        WHERE id=$1 AND updated_at=$4 AND status IN ('RECEIVED','IN_REVIEW')
        AND EXISTS (SELECT 1 FROM staffly_admin.accounts a JOIN staffly_admin.sessions s ON s.user_id=a.user_id
          WHERE a.enabled AND a.privacy_operator AND a.version=s.grant_version AND s.id=$5 AND s.user_id=$6
            AND s.revoked_at IS NULL AND s.locked_at IS NULL AND s.expires_at>now() AND s.activity_at>now()-interval '5 minutes')`,
      [id, input.status, input.result || null, input.expectedUpdatedAt, session.id, actor.userId])
      if (!rowCount) throw new ApiError(409, 'PRIVACY_REQUEST_STALE', 'Состояние обращения изменилось. Обновите список.')
      await audit(db, actor.userId, 'PRIVACY_REQUEST_UPDATED', 'SUCCEEDED', session.id, 'PRIVACY_REQUEST', id)
    })
    response.json({ saved: true })
  })
  return router
}
