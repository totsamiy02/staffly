import type { PoolClient } from 'pg'
import { DAY, MINUTE, type HistoryPoint } from '../../../shared/monitoring-history.ts'
import { databasePool } from '../../db.ts'

const floorMinute = (at: number) => Math.floor(at / MINUTE) * MINUTE
const memoryWindow = DAY + 60 * MINUTE
export const API_FAILURE_RETENTION_DAYS = 2

type FailureMinute = { bucket: Date; covered_from: Date; covered_until: Date; errors: number }

export function createApiFailureRecorder(startedAt = Date.now()) {
  const failures = new Map<number, number>()
  let savedThrough = startedAt

  return {
    startedAt: new Date(startedAt),
    record(at = Date.now()) {
      const bucket = floorMinute(at)
      failures.set(bucket, (failures.get(bucket) ?? 0) + 1)
    },
    capture(through: Date) {
      const end = +through
      const firstBucket = floorMinute(Math.max(savedThrough, end - memoryWindow))
      const minutes: FailureMinute[] = []
      for (const bucket of failures.keys()) {
        if (bucket < firstBucket) failures.delete(bucket)
      }
      for (let bucket = firstBucket; bucket < end; bucket += MINUTE) {
        const from = Math.max(bucket, startedAt)
        const until = Math.min(end, bucket + MINUTE)
        if (from >= until) continue
        minutes.push({ bucket: new Date(bucket), covered_from: new Date(from), covered_until: new Date(until), errors: failures.get(bucket) ?? 0 })
      }
      return {
        minutes,
        acknowledge() {
          savedThrough = Math.max(savedThrough, end)
        },
      }
    },
  }
}

export type ApiFailureRecorder = ReturnType<typeof createApiFailureRecorder>

export async function persistApiFailureMinutes(db: PoolClient, nodeId: string, minutes: FailureMinute[]) {
  if (!minutes.length) return
  await db.query(`
    INSERT INTO public.platform_api_failure_minutes AS existing (node_id, bucket, covered_from, covered_until, errors)
    SELECT $1::uuid, bucket, covered_from, covered_until, errors
    FROM jsonb_to_recordset($2::jsonb) AS sample(bucket timestamptz, covered_from timestamptz, covered_until timestamptz, errors int)
    ON CONFLICT (node_id, bucket) DO UPDATE SET
      covered_from = LEAST(existing.covered_from, EXCLUDED.covered_from),
      covered_until = GREATEST(existing.covered_until, EXCLUDED.covered_until),
      errors = GREATEST(existing.errors, EXCLUDED.errors)
  `, [nodeId, JSON.stringify(minutes)])
}

export async function apiFailureHistory(now = Date.now()) {
  const to = new Date(floorMinute(now))
  const from = new Date(+to - DAY)
  const { rows } = await databasePool.query<{ at: Date; errors: string | null; incomplete: boolean; started_at: Date }>(`
    WITH nodes AS (
      SELECT id, started_at, COALESCE(stopped_at, heartbeat_at + interval '45 seconds') AS expected_until
      FROM public.platform_runtime_nodes
      WHERE role = 'api' AND started_at < $2 AND COALESCE(stopped_at, heartbeat_at + interval '45 seconds') > $1
    ), minutes AS (
      SELECT minute AS at, sum(sample.errors) AS errors,
        count(nodes.id) > 0 AND bool_and(COALESCE(
          sample.covered_from <= GREATEST(minute, nodes.started_at)
            AND sample.covered_until >= LEAST(minute + interval '1 minute', nodes.expected_until), false
        )) AS complete
      FROM generate_series($1::timestamptz, $2::timestamptz - interval '1 minute', interval '1 minute') AS minute
      LEFT JOIN nodes ON nodes.started_at < minute + interval '1 minute' AND nodes.expected_until > minute
      LEFT JOIN public.platform_api_failure_minutes sample ON sample.node_id = nodes.id AND sample.bucket = minute
      GROUP BY minute
    )
    SELECT date_bin(interval '5 minutes', minutes.at, $1::timestamptz) AS at,
      sum(minutes.errors)::bigint AS errors, NOT bool_and(minutes.complete) AS incomplete, state.started_at
    FROM minutes CROSS JOIN public.platform_observation_state state
    WHERE state.id = 1
    GROUP BY 1, state.started_at ORDER BY 1
  `, [from, to])
  const points: HistoryPoint[] = rows.map(row => ({ at: row.at.toISOString(), errors: row.errors === null ? null : Number(row.errors), incomplete: row.incomplete }))
  const known = points.filter(point => point.errors !== null)
  return {
    total: known.length ? known.reduce((sum, point) => sum + Number(point.errors), 0) : null,
    incomplete: !rows.length || rows.some(row => row.incomplete),
    startedAt: rows[0]?.started_at.toISOString() ?? null,
    points,
    range: { from: from.toISOString(), to: to.toISOString(), stepMs: 5 * MINUTE },
  }
}
