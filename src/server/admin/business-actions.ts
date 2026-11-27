import type { Prisma } from '../../generated/prisma/client.ts'
import { businessActions, type BusinessAction, type BusinessActionMetric } from '../../shared/business-action-metrics.ts'
import { databasePool } from '../db.ts'

export async function recordBusinessAction(db: Prisma.TransactionClient, organizationId: string, action: BusinessAction) {
  await db.$executeRaw`
    INSERT INTO public.platform_business_action_days (organization_id, day, action, total)
    VALUES (${organizationId}::uuid, (now() AT TIME ZONE 'Europe/Moscow')::date, ${action}, 1)
    ON CONFLICT (organization_id, day, action) DO UPDATE
    SET total = platform_business_action_days.total + EXCLUDED.total
  `
}

export async function businessActionMetrics(days: number, organizationId?: string): Promise<BusinessActionMetric[]> {
  const { rows } = await databasePool.query<{ action: BusinessAction | null; total: string; started_at: Date }>(`
    SELECT s.started_at, events.action, sum(events.total)::bigint AS total
    FROM public.platform_observation_state s
    LEFT JOIN public.platform_business_action_days events
      ON ($1::int = 0 OR events.day >= (now() AT TIME ZONE 'Europe/Moscow')::date - ($1::int - 1))
      AND ($2::uuid IS NULL OR events.organization_id = $2)
    WHERE s.id = 1
    GROUP BY s.started_at, events.action
  `, [days, organizationId ?? null])
  if (!rows.length) return []
  const startedAt = rows[0].started_at.toISOString()
  const counts = new Map(rows.map(row => [row.action, Number(row.total)]))
  return (Object.keys(businessActions) as BusinessAction[]).map(action => ({ action, total: counts.get(action) ?? 0, startedAt }))
}
