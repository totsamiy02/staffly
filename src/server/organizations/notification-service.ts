import { notificationPolicy, readableNotificationIds } from '../access/notification-policy.ts'
import { hasPermission } from './access/access.ts'
import { Prisma } from '../../generated/prisma/client.ts'
import { prisma } from '../db.ts'
import { formatNotificationPeriod } from '../../app/organizations/notification-format.ts'
import { getMembership } from './access/permissions.ts'
import { ApiError } from '../api-error.ts'
import { mediaUrl } from '../storage/image-service.ts'
import { syncSubscriptionNotices } from '../subscriptions/notifications.ts'

const labels = { SHIFT_ASSIGNED: 'Назначена смена', SHIFT_CHANGED: 'Смена изменена', SHIFT_CANCELLED: 'Смена отменена' } as const
export type ShiftEventType = keyof typeof labels

type ShiftEvent = { locationId?: string; id: string; organizationId: string; scheduledStartAt: Date; scheduledEndAt: Date; member: { userId: string } }
export async function recordShiftNotification(tx: Prisma.TransactionClient, shift: ShiftEvent & { positionNameSnapshot?: string | null; cancellationReason?: string | null }, type: ShiftEventType, timezone: string, previous?: { scheduledStartAt: Date; scheduledEndAt: Date; positionNameSnapshot?: string | null }, actorMemberId?: string) {
  return tx.accountNotification.create({ data: { userId: shift.member.userId, organizationId: shift.organizationId, shiftId: shift.id, type, title: labels[type], message: formatNotificationPeriod(shift.scheduledStartAt, shift.scheduledEndAt, timezone), emailContext: { actorMemberId, shiftId: shift.id, startAt: shift.scheduledStartAt.toISOString(), endAt: shift.scheduledEndAt.toISOString(), locationId: shift.locationId, timezone, position: shift.positionNameSnapshot ?? null, reason: shift.cancellationReason ?? null, ...(previous ? { previous: { startAt: previous.scheduledStartAt.toISOString(), endAt: previous.scheduledEndAt.toISOString(), position: previous.positionNameSnapshot ?? null } } : {}) } } })
}
export function isUrgentShiftEmail(start: Date, end: Date, now = new Date()) {
  return end > now && start.getTime() <= now.getTime() + 24 * 60 * 60 * 1000
}

type HistoryRow = { availabilityMemberId: string | null; selfExitId: string | null; timesheetMonth: string | null; vacationCampaignId:string|null;vacationYear:number|null; scheduleDraftId: string | null; shiftOfferId: string | null; eventId: string | null; eventLocationIds: string[]; requestSystemCode: string | null; locationId: string | null; locationName: string | null; actionable: boolean; documentId: string | null; absenceId: string | null; id: string; source: 'event' | 'invite'; type: string; title: string; message: string; createdAt: Date; readAt: Date | null; organizationId: string; organizationName: string; logoFileId: string | null; timezone: string; role: string | null; requestId: string | null; shiftId: string | null; shiftStartAt: Date | null; state: string | null; expiresAt: Date | null; inviter: string | null }

export function decodeNotificationCursor(cursor: string | undefined) {
  if (!cursor) return null
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString())
    if (typeof parsed !== 'object' || !parsed || !('date' in parsed) || !('id' in parsed) || typeof parsed.date !== 'string' || typeof parsed.id !== 'string' || !/^(event|invite):[0-9a-f-]{36}$/.test(parsed.id) || !Number.isFinite(Date.parse(parsed.date))) throw new Error()
    return { date: new Date(parsed.date), id: parsed.id }
  } catch { throw new ApiError(400, 'INVALID_CURSOR', 'Некорректная страница уведомлений.') }
}

type NotificationScope = { organizationId?: string; locationId?: string; category?: string }

// One policy and filter for the list, its counter and bulk read (regardless of pagination).
async function scopedHistory(userId: string, email: string, options: NotificationScope & { unread?: boolean }) {
  const { actors, sql: readable } = await notificationPolicy(userId, options.organizationId)
  // Both sources are existing records; invitations can predate the recipient's registration.
  const historySource = Prisma.sql`
    WITH history AS (
      SELECT 'event:' || n.id AS id, 'event'::text AS source, n.type::text AS type, n.title, n.message,
        n.schedule_draft_id AS "scheduleDraftId", n.shift_offer_id AS "shiftOfferId", n.event_id AS "eventId", ARRAY(SELECT el.location_id::text FROM event_locations el WHERE el.event_id = n.event_id) AS "eventLocationIds", n.created_at AS "createdAt", n.read_at AS "readAt", o.id AS "organizationId", o.name AS "organizationName", o.logo_file_id AS "logoFileId", COALESCE(l.timezone, o.timezone) AS timezone,
        CASE WHEN m.role = 'OWNER' THEN 'OWNER' ELSE COALESCE(lm.role::text, 'MEMBER') END AS role, (n.email_context->>'selfExitId') AS "selfExitId", n.request_id AS "requestId", n.shift_id AS "shiftId", n.absence_id AS "absenceId", s.scheduled_start_at AS "shiftStartAt", COALESCE(CASE WHEN e.cancelled_at IS NOT NULL THEN 'CANCELLED' END, CASE WHEN n.document_id IS NOT NULL THEN CASE WHEN da.cancelled_at IS NOT NULL OR d.deleted_at IS NOT NULL THEN 'CANCELLED' WHEN da.acknowledged_at IS NOT NULL THEN 'ACKNOWLEDGED' ELSE 'REQUIRED' END END, sd.status::text, so.status::text, CASE WHEN n.type::text='REQUEST_TASK_REMINDER' THEN r.outcome->>'status' ELSE r.status::text END) AS state,
        n.document_id AS "documentId", (da.id IS NOT NULL AND da.acknowledged_at IS NULL AND da.cancelled_at IS NULL AND d.deleted_at IS NULL) AS actionable,
        r.system_code_snapshot::text AS "requestSystemCode", NULL::timestamptz AS "expiresAt", NULL::text AS inviter, l.id AS "locationId", CASE WHEN e.shared THEN 'Вся организация' WHEN e.id IS NOT NULL THEN (SELECT string_agg(eloc.name, ', ' ORDER BY eloc.created_at) FROM event_locations el JOIN organization_locations eloc ON eloc.id = el.location_id WHERE el.event_id = e.id) ELSE l.name END AS "locationName", n.vacation_campaign_id AS "vacationCampaignId", vc.year AS "vacationYear", tp.month AS "timesheetMonth", n.email_context->>'availabilityMemberId' AS "availabilityMemberId"
      FROM account_notifications n JOIN organizations o ON o.id = n.organization_id AND o.deleted_at IS NULL
      LEFT JOIN organization_members m ON m.organization_id = o.id AND m.user_id = ${userId}::uuid AND m.left_at IS NULL
      LEFT JOIN documents d ON d.id = n.document_id AND d.organization_id = o.id LEFT JOIN document_acknowledgements da ON da.document_id = d.id AND da.member_id = m.id
      LEFT JOIN timesheet_periods tp ON tp.id=n.timesheet_period_id AND tp.organization_id=o.id
      LEFT JOIN vacation_campaigns vc ON vc.id=n.vacation_campaign_id AND vc.organization_id=o.id
      LEFT JOIN requests r ON r.id = n.request_id AND r.organization_id = o.id LEFT JOIN work_shifts s ON s.id = n.shift_id AND s.organization_id = o.id
      LEFT JOIN schedule_drafts sd ON sd.id = n.schedule_draft_id AND sd.organization_id = o.id
      LEFT JOIN shift_offers so ON so.id = n.shift_offer_id AND so.organization_id = o.id
      LEFT JOIN organization_events e ON e.id = n.event_id AND e.organization_id = o.id
      LEFT JOIN employee_absences a ON a.id = n.absence_id AND a.organization_id = o.id
      LEFT JOIN organization_locations l ON l.id = COALESCE(CASE WHEN e.id IS NOT NULL AND NOT e.shared THEN (SELECT el.location_id FROM event_locations el JOIN organization_locations eloc ON eloc.id = el.location_id WHERE el.event_id = e.id AND (eloc.archived_at IS NULL OR m.role = 'OWNER') ORDER BY (el.location_id = ${options.locationId ?? null}::uuid) DESC NULLS LAST, eloc.created_at LIMIT 1) END, CASE WHEN a.id IS NOT NULL AND m.role <> 'OWNER' THEN
        (SELECT alm.location_id FROM location_members alm JOIN location_members emp ON emp.location_id = alm.location_id AND emp.member_id = a.member_id AND emp.left_at IS NULL JOIN organization_locations al ON al.id = alm.location_id AND al.archived_at IS NULL
         WHERE alm.member_id = m.id AND alm.left_at IS NULL AND alm.role = 'ADMIN' ORDER BY (alm.location_id = ${options.locationId ?? null}::uuid) DESC NULLS LAST, alm.joined_at ASC LIMIT 1)
        END, tp.location_id, vc.location_id, sd.location_id, so.location_id, d.location_id, r.location_id, s.location_id)
      LEFT JOIN location_members lm ON lm.member_id = m.id AND lm.location_id = l.id AND lm.left_at IS NULL
      WHERE n.user_id = ${userId}::uuid AND m.id IS NOT NULL AND n.hidden_at IS NULL
      AND ${readable}
      ${options.unread ? Prisma.sql`AND n.read_at IS NULL` : Prisma.empty}
      UNION ALL
      SELECT 'invite:' || i.id, 'invite', 'ORGANIZATION_INVITATION', 'Приглашение в организацию', o.name,
        NULL::uuid, NULL::uuid, NULL::uuid, ARRAY[]::text[], i.created_at, i.read_at, o.id, o.name, o.logo_file_id, COALESCE(il.timezone, o.timezone), m.role::text, NULL::text, NULL::uuid, NULL::uuid, NULL::uuid, NULL::timestamptz,
        CASE WHEN i.accepted_at IS NOT NULL THEN 'ACCEPTED' WHEN i.rejected_at IS NOT NULL THEN 'REJECTED' WHEN i.expires_at <= NOW() AND (i.revoked_at IS NULL OR i.revoked_at >= i.expires_at) THEN 'EXPIRED' WHEN i.revoked_at IS NOT NULL THEN 'REVOKED' ELSE 'ACTIVE' END,
        NULL::uuid, false, NULL::text, i.expires_at, COALESCE(NULLIF(trim(concat_ws(' ', u.last_name, u.first_name, u.middle_name)), ''), u.email), il.id, il.name, NULL::uuid, NULL::int, NULL::text, NULL::text
      FROM organization_invites i JOIN organizations o ON o.id = i.organization_id AND o.deleted_at IS NULL JOIN users u ON u.id = i.invited_by_user_id
      LEFT JOIN organization_members m ON m.organization_id = o.id AND m.user_id = ${userId}::uuid AND m.left_at IS NULL
      LEFT JOIN organization_locations il ON il.id = i.location_id
      WHERE i.notification_hidden_at IS NULL AND ((i.type = 'EMAIL' AND i.invited_email = ${email}) OR (i.type = 'CODE' AND i.accepted_by_user_id = ${userId}::uuid)) ${options.unread ? Prisma.sql`AND i.read_at IS NULL` : Prisma.empty}
    )`
  const filter = Prisma.sql`(${options.organizationId ?? null}::uuid IS NULL OR "organizationId" = ${options.organizationId ?? null}::uuid)
    AND (${options.locationId ?? null}::uuid IS NULL OR "locationId" = ${options.locationId ?? null}::uuid OR ("eventId" IS NULL AND "locationId" IS NULL) OR ("eventId" IS NOT NULL AND cardinality("eventLocationIds") = 0) OR ${options.locationId ?? null}::text = ANY("eventLocationIds") OR "requestSystemCode" = 'STAFFING')
    AND (${options.category ?? null}::text IS NULL OR type LIKE ${options.category ? options.category + '_%' : null})`
  return { actors, historySource, filter }
}

export async function listNotificationHistory(userId: string, email: string, options: { limit: number; cursor?: string; unread?: boolean; organizationId?: string; locationId?: string; category?: string }) {
  if (options.organizationId) await getMembership(userId, options.organizationId)
  await syncSubscriptionNotices(userId, options.organizationId)
  const cursor = decodeNotificationCursor(options.cursor)
  const { actors, historySource, filter } = await scopedHistory(userId, email, options)
  const rows = await prisma.$queryRaw<HistoryRow[]>(Prisma.sql`${historySource} SELECT * FROM history
    WHERE ${filter}
    ${cursor ? Prisma.sql`AND ("createdAt", id) < (${cursor.date}, ${cursor.id})` : Prisma.empty}
    ORDER BY "createdAt" DESC, id DESC LIMIT ${options.limit + 1}
  `)
  const hasMore = rows.length > options.limit
  const page = rows.slice(0, options.limit)
  const notifications = page.map(row => {
    const organizationPath = `/app/organizations/${row.organizationId}`
    const month = row.shiftStartAt ? new Intl.DateTimeFormat('en-CA', { timeZone: row.timezone, year: 'numeric', month: '2-digit' }).formatToParts(row.shiftStartAt) : []
    const monthText = `${month.find(part => part.type === 'year')?.value}-${month.find(part => part.type === 'month')?.value}`
    const href = row.role ? row.type === 'SHIFT_AVAILABILITY_CHANGED' && row.availabilityMemberId ? `${organizationPath}/schedule?availability=${row.availabilityMemberId}&availabilityConflicts=1` : row.type === 'ORGANIZATION_MEMBER_LEFT' && row.selfExitId ? `${organizationPath}?selfExit=${row.selfExitId}` : row.timesheetMonth ? `${organizationPath}/schedule/timesheet?month=${row.timesheetMonth}` : row.type === 'SUBSCRIPTION_STATUS' ? `${organizationPath}/settings?section=subscription` : row.vacationCampaignId ? `${organizationPath}/requests?tab=vacations&year=${row.vacationYear}&campaign=${row.vacationCampaignId}` : row.scheduleDraftId ? `${organizationPath}/schedule/drafts/${row.scheduleDraftId}` : row.shiftOfferId ? `${organizationPath}/requests?tab=offers&offer=${row.shiftOfferId}` : row.eventId ? `${organizationPath}/events?event=${row.eventId}` : row.documentId ? `${organizationPath}/documents?document=${row.documentId}` : row.absenceId ? `${organizationPath}/schedule?absences=1&absence=${row.absenceId}` : row.shiftId ? `${organizationPath}/schedule?view=mine&month=${monthText}&shift=${row.shiftId}` : row.requestId ? `${organizationPath}/requests?tab=${row.requestSystemCode === 'STAFFING' ? 'staffing' : ['REQUEST_CREATED','REQUEST_REMINDER','REQUEST_BLOCKED'].includes(row.type) && !!actors.get(row.organizationId) && hasPermission(actors.get(row.organizationId)!,'requests.view',row.locationId ?? undefined) ? 'incoming' : 'mine'}&request=${row.requestId}` : organizationPath : row.source === 'invite' && row.state === 'ACTIVE' ? `/app#invitation-${row.id.split(':')[1]}` : null
    return { scheduleDraftId: row.scheduleDraftId, shiftOfferId: row.shiftOfferId, eventId: row.eventId, locationId: row.locationId, locationName: row.locationName, requestId: row.requestId, actionable: row.actionable, documentId: row.documentId, id: row.id, source: row.source, type: row.type, title: row.title, message: row.message, createdAt: row.createdAt, readAt: row.readAt, state: row.state, expiresAt: row.expiresAt, inviter: row.inviter, organization: { id: row.organizationId, name: row.organizationName, logoUrl: mediaUrl(row.logoFileId) },
      href: href && row.locationId && row.role && !row.requestId ? `${href}${href.includes('?') ? '&' : '?'}location=${row.locationId}` : href }
  })
  const last = page.at(-1)
  const [counts] = await prisma.$queryRaw<Array<{ unread: bigint; actionable: bigint; pending: bigint }>>(Prisma.sql`${historySource} SELECT
    count(*) FILTER (WHERE "readAt" IS NULL) AS unread,
    count(*) FILTER (WHERE actionable) AS actionable,
    count(*) FILTER (WHERE "readAt" IS NULL) AS pending
    FROM history WHERE ${filter}`)

  return { notifications, unreadCount: Number(counts.unread), actionableCount: Number(counts.actionable), pendingCount: Number(counts.pending), nextCursor: hasMore && last ? Buffer.from(JSON.stringify({ date: last.createdAt.toISOString(), id: last.id })).toString('base64url') : null }
}

export async function readHistoryNotification(userId: string, email: string, id: string, unread: boolean, organizationId?: string) {
  if (organizationId) await getMembership(userId, organizationId)
  const [source, recordId] = id.split(':')
  const data = { readAt: unread ? null : new Date() }
  const result = source === 'event'
    ? { count: await prisma.$executeRaw(Prisma.sql`UPDATE account_notifications SET read_at = ${data.readAt} WHERE id = ${recordId}::uuid AND id IN (${await readableNotificationIds(userId,organizationId)})`) }
    : await prisma.organizationInvite.updateMany({ where: { id: recordId, organizationId, notificationHiddenAt: null, organization: { deletedAt: null }, OR: [{ type: 'EMAIL', invitedEmail: email }, { type: 'CODE', acceptedByUserId: userId }] }, data })
  if (!result.count) throw new ApiError(404, 'NOTIFICATION_NOT_FOUND', 'Уведомление не найдено.')
}

export async function updateAllNotifications(userId: string, email: string, options: NotificationScope, removeId?: string) {
  if (options.organizationId) await getMembership(userId, options.organizationId)
  const [source, recordId] = removeId?.split(':') ?? []
  const organizationId = options.organizationId
  const now = new Date()
  if (!removeId && (options.locationId || options.category)) {
    const { historySource, filter } = await scopedHistory(userId, email, { ...options, unread: true })
    await prisma.$executeRaw(Prisma.sql`${historySource},
      selected AS (SELECT source, split_part(id, ':', 2)::uuid AS id FROM history WHERE ${filter}),
      marked AS (
        UPDATE account_notifications SET read_at = ${now}
        WHERE user_id = ${userId}::uuid AND read_at IS NULL AND hidden_at IS NULL
          AND id IN (SELECT id FROM selected WHERE source = 'event')
      )
      UPDATE organization_invites SET read_at = ${now}
      WHERE read_at IS NULL AND notification_hidden_at IS NULL
        AND id IN (SELECT id FROM selected WHERE source = 'invite')`)
    return
  }
  const readable = await readableNotificationIds(userId, organizationId)
  if (removeId && source === 'event' && !(await prisma.$queryRaw<Array<{id:string}>>(Prisma.sql`SELECT id FROM account_notifications WHERE id = ${recordId}::uuid AND id IN (${readable})`)).length) throw new ApiError(404, 'NOTIFICATION_NOT_FOUND', 'Уведомление не найдено.')
  if (removeId && source === 'event') {
    const active = await prisma.accountNotification.findFirst({ where: { id: recordId, userId, organizationId, document: { deletedAt: null, acknowledgements: { some: { member: { userId, leftAt: null }, acknowledgedAt: null, cancelledAt: null } } } } })
    if (active) throw new ApiError(409, 'ACTION_REQUIRED', 'Сначала ознакомьтесь с документом или дождитесь отмены требования.')
  }
  const results = await prisma.$transaction([
    prisma.$executeRaw(Prisma.sql`UPDATE account_notifications SET ${removeId ? Prisma.sql`hidden_at = ${now}` : Prisma.sql`read_at = ${now}`}
      WHERE id IN (${readable}) AND ${removeId ? Prisma.sql`id = ${source === 'event' ? recordId : '00000000-0000-0000-0000-000000000000'}::uuid` : Prisma.sql`read_at IS NULL`}`),
    prisma.organizationInvite.updateMany({ where: { organizationId, notificationHiddenAt: null, ...(removeId ? { id: source === 'invite' ? recordId : '00000000-0000-0000-0000-000000000000' } : { readAt: null }), OR: [{ type: 'EMAIL', invitedEmail: email }, { type: 'CODE', acceptedByUserId: userId }], organization: { deletedAt: null } }, data: removeId ? { notificationHiddenAt: now } : { readAt: now } }),
  ])
  if (removeId && !results.some(result => typeof result === 'number' ? result > 0 : result.count > 0)) throw new ApiError(404, 'NOTIFICATION_NOT_FOUND', 'Уведомление не найдено.')
}
