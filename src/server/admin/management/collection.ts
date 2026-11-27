import { databasePool } from '../../db.ts'
import { startBackgroundTask } from '../../background-task.ts'

export async function collectAdminAlerts() {
  await databasePool.query('SELECT public.platform_reconcile_admin_alerts()')
}

export function startAdminAlerts() {
  const local = process.env.NODE_ENV === 'development'
  let lastPollAt: number | undefined
  return startBackgroundTask({
    name: 'Admin alerts',
    intervalMs: 15000,
    async run() {
      const now = Date.now()
      const resumed = lastPollAt === undefined || now - lastPollAt > 45000
      lastPollAt = now
      // The local API and collector pause together. Let its heartbeat refresh first.
      if (local && resumed) return
      await collectAdminAlerts()
    },
  })
}
