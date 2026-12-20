import { checkAvailabilityAssignments, availabilityPeriodKey, validAvailabilityOverride } from './availability/checks.ts'
import type { AvailabilityAgreement, AvailabilityOverride } from '../../shared/availability.ts'
import { calculateWorkTime, intervalMinutes } from '../../shared/work-time.ts'
import { assertPartialShiftBounds } from './partial-shift-bounds.ts'
import {requireLocationInPlan} from '../subscriptions/access.ts'
import {checkOpeningHours} from './opening-hours.ts'
import { hasPermission, requirePermission } from '../organizations/access/access.ts'
import { displayDate, shiftTimeRange, zonedDateAndTime } from '../../app/schedule/date-utils.ts'
import { requireLocationManager } from '../organizations/location-service.ts'
import { locationWhere, locationMemberWhere, scopedLocationId } from '../organizations/location-context.ts'
import { mediaUrl } from '../storage/image-service.ts'
import { absenceLabels } from './absence-service.ts'
import { checkMonthlyWorkload } from './workload.ts'
import { cancelShiftRequests, lockShift } from '../requests/shift-conflicts.ts'
import { Prisma, type WorkShift, type ShiftOfferKind, type ShiftOfferStatus } from '../../generated/prisma/client.ts'
import { prisma } from '../db.ts'
import { cachedRead } from '../read-cache.ts'
import { ApiError, isTransactionConflict } from '../api-error.ts'
import { getMembership } from '../organizations/access/permissions.ts'
import { addCalendarDays, startOfZonedDate, zonedDateTimeToUtc } from './timezone.ts'
import { recordShiftNotification } from '../organizations/notification-service.ts'

const dateText = (value: Date) => value.toISOString().slice(0, 10)
export function shiftConflictMessage(shift: {scheduledStartAt:Date|string;scheduledEndAt:Date|string}, timezone:string) {
  const start=new Date(shift.scheduledStartAt).toISOString(),end=new Date(shift.scheduledEndAt).toISOString()
  return `Уже назначена смена ${displayDate(zonedDateAndTime(start,timezone).date)}, ${shiftTimeRange(start,end,timezone)}. Две смены одного сотрудника не могут совпадать по времени. Измените время или выберите другого сотрудника.`
}

export type ShiftInput = AvailabilityAgreement & { memberId: string; startDate: string; startTime: string; endDate: string; endTime: string; breakMinutes: number; description: string | null; positionId?: string | null; acknowledgeWorkload?: boolean; acknowledgeAbsence?: boolean; openingHoursConfirmation?:string }
export type ActualInput = Omit<ShiftInput, 'memberId' | 'description'> & { reason: string }

function isOverlapError(error: unknown) {
  try { return JSON.stringify(error).includes('23P01') || JSON.stringify(error).includes('work_shifts_no_overlap') } catch { return false }
}

function displayName(user: { firstName: string | null; lastName: string | null; middleName: string | null; email: string }) {
  return [user.lastName, user.firstName, user.middleName].filter(Boolean).join(' ') || user.email.split('@')[0]
}

export function countedMinutes(start: Date, end: Date) {
  return intervalMinutes(start, end)
}

export function validateDuration(startAt: Date, endAt: Date, breakMinutes: number) {
  if (endAt <= startAt) throw new ApiError(400, 'INVALID_SHIFT_RANGE', 'Окончание смены должно быть позже начала.')
  const durationMinutes = Math.floor((endAt.getTime() - startAt.getTime()) / 60_000)
  if (breakMinutes >= durationMinutes) throw new ApiError(400, 'INVALID_SHIFT_BREAK', 'Перерыв должен быть короче смены.')
}

export async function activeTarget(tx: Prisma.TransactionClient | typeof prisma, organizationId: string, memberId: string, startAt?: Date, endAt?: Date) {
  const member = await tx.organizationMember.findFirst({ where: { id: memberId, organizationId, leftAt: null, user: { deletedAt: null } }, include: { user: { select: { email: true } } } })
  if (!member) throw new ApiError(404, 'MEMBER_NOT_FOUND', 'Активный сотрудник организации не найден.')
  const locationId = scopedLocationId(organizationId)
  if (locationId && member.role !== 'OWNER') {
    const permanent = await tx.locationMember.findFirst({ where: { locationId, memberId, leftAt: null } })
    const temporary = startAt && endAt ? await tx.locationTransfer.findFirst({ where: { organizationId, memberId, toLocationId: locationId, temporary: true, revokedAt: null, startAt: { lte: startAt }, endAt: { gte: endAt } } }) : await tx.locationTransfer.findFirst({ where: { organizationId, memberId, toLocationId: locationId, temporary: true, revokedAt: null, endAt: { gt: new Date() } } })
    if (!permanent && !temporary) throw new ApiError(400, 'MEMBER_NOT_IN_LOCATION', 'Сотрудник не назначен в эту точку на период смены.')
  }
  return member
}

async function shiftInOrganization(tx: Prisma.TransactionClient | typeof prisma, organizationId: string, shiftId: string) {
  const shift = await tx.workShift.findFirst({ where: { id: shiftId, organizationId, ...locationWhere(organizationId) } })
  if (!shift) throw new ApiError(404, 'SHIFT_NOT_FOUND', 'Смена не найдена.')
  return shift
}

export async function assertNoApprovedAbsence(organizationId: string, memberId: string, startAt: Date, endAt: Date, timezone: string, client: Prisma.TransactionClient | typeof prisma = prisma, acknowledge = false) {
  const absences = await client.employeeAbsence.findMany({ where: { organizationId, memberId, cancelledAt: null }, orderBy: { startDate: 'asc' } })
  const absence = absences.find((item) => {
    const absenceStart = startOfZonedDate(dateText(item.startDate), timezone)
    const absenceEnd = startOfZonedDate(addCalendarDays(dateText(item.endDate), 1), timezone)
    return startAt < absenceEnd && endAt > absenceStart
  })
  if(absence?.type==='VACATION')throw new ApiError(409,'VACATION_CONFLICT','На эти даты согласован отпуск. Сначала оформите перенос или отзыв; обычное подтверждение не разрешает назначить смену.',{absenceId:absence.id})
  if (absence && !acknowledge) throw new ApiError(409, 'EMPLOYEE_ABSENT', `Сотрудник отсутствует ${dateText(absence.startDate)}–${dateText(absence.endDate)}: ${absenceLabels[absence.type] ?? 'Отсутствие'}. Подтвердите назначение смены несмотря на отсутствие.`, { absenceId: absence.id })
}

export function publicShift(shift: WorkShift & { member: { user: { email: string; firstName: string | null; lastName: string | null; middleName: string | null; avatarFileId: string | null } }; _count?: { adjustments: number }; offerReservation?: { offer: { id: string; kind: string; status: string } } | null }) {
  const accounting = calculateWorkTime(shift)
  return {
    id: shift.id,
    selfExitId: shift.selfExitId,
    availabilityOverride: validAvailabilityOverride(shift.availabilityOverride, shift.memberId, shift.scheduledStartAt, shift.scheduledEndAt) ? shift.availabilityOverride : null,
    updatedAt: shift.updatedAt,
    replacementOfId: shift.replacementOfId,
    replacementCutoffAt: shift.replacementCutoffAt,
    activeOffer: shift.offerReservation?.offer ?? null,
    attendance:shift.attendance,attendanceReason:shift.attendanceReason,
    locationId: shift.locationId,
    positionId: shift.positionId,
    positionName: shift.positionNameSnapshot,
    memberId: shift.memberId,
    memberName: displayName(shift.member.user),
    memberAvatarUrl: mediaUrl(shift.member.user.avatarFileId),
    scheduledStartAt: shift.scheduledStartAt,
    scheduledEndAt: shift.scheduledEndAt,
    breakMinutes: shift.breakMinutes,
    actualStartAt: shift.actualStartAt,
    actualEndAt: shift.actualEndAt,
    actualBreakMinutes: shift.actualBreakMinutes,
    effectiveMinutes: accounting.estimatedMinutes,
    accounting,
    description: shift.description,
    status: shift.status,
    cancelledAt: shift.cancelledAt,
    cancellationReason: shift.cancellationReason,
    adjusted: Boolean(shift._count?.adjustments),
  }
}

export const shiftInclude = { offerReservation: { select: { offer: { select: { id: true, kind: true, status: true } } } }, member: { include: { user: { select: { email: true, firstName: true, lastName: true, middleName: true, avatarFileId: true } } } }, _count: { select: { adjustments: true } } } as const

// A calendar returns many shifts. Read the projection in one query rather than
// hydrating separate shift/member/user/offer relation graphs for every refresh.
async function calendarShifts(organizationId: string, locationId: string | undefined, from: Date, to: Date, history: boolean, team: boolean, memberId: string) {
  type Row = WorkShift & { userEmail: string; userFirstName: string | null; userLastName: string | null; userMiddleName: string | null; userAvatarId: string | null;
    adjustmentCount: number; offerId: string | null; offerKind: ShiftOfferKind | null; offerStatus: ShiftOfferStatus | null }
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT s.replacement_of_id AS "replacementOfId", s.replacement_cutoff_at AS "replacementCutoffAt", s.replacement_floor_at AS "replacementFloorAt", s.id, s.organization_id AS "organizationId", s.location_id AS "locationId", s.member_id AS "memberId",
      s.created_by_member_id AS "createdByMemberId", s.attendance::text AS attendance, s.attendance_reason AS "attendanceReason",
      s.scheduled_start_at AS "scheduledStartAt", s.scheduled_end_at AS "scheduledEndAt", s.break_minutes AS "breakMinutes",
      s.actual_start_at AS "actualStartAt", s.actual_end_at AS "actualEndAt", s.actual_break_minutes AS "actualBreakMinutes",
      s.position_id AS "positionId", s.position_name_snapshot AS "positionNameSnapshot", s.description, s.status::text AS status,
      s.self_exit_id AS "selfExitId", s.cancelled_at AS "cancelledAt", s.cancelled_by_member_id AS "cancelledByMemberId", s.cancellation_reason AS "cancellationReason",
      s.assignment_read_at AS "assignmentReadAt", s.created_at AS "createdAt", s.updated_at AS "updatedAt",
      u.email AS "userEmail", u.first_name AS "userFirstName", u.last_name AS "userLastName", u.middle_name AS "userMiddleName", u.avatar_file_id AS "userAvatarId",
      (SELECT count(*)::int FROM work_shift_adjustments a WHERE a.shift_id=s.id) AS "adjustmentCount",
      o.id AS "offerId", o.kind::text AS "offerKind", o.status::text AS "offerStatus"
    FROM work_shifts s JOIN organization_members m ON m.id=s.member_id AND m.organization_id=s.organization_id
    JOIN users u ON u.id=m.user_id
    LEFT JOIN shift_offer_reservations r ON r.shift_id=s.id AND r.organization_id=s.organization_id
    LEFT JOIN shift_offers o ON o.id=r.offer_id AND o.organization_id=s.organization_id
    WHERE s.organization_id=${organizationId}::uuid AND (${locationId ?? null}::uuid IS NULL OR s.location_id=${locationId ?? null}::uuid)
      AND (${team}::boolean OR s.member_id=${memberId}::uuid) AND (s.status::text=${history ? 'CANCELLED' : 'SCHEDULED'} OR ${!history && team}::boolean AND s.status::text='UNASSIGNED')
      AND s.scheduled_start_at < ${to} AND s.scheduled_end_at > ${from}
    ORDER BY s.scheduled_start_at ASC, u.last_name ASC`
  return rows.map(row => ({ ...row, member: { user: { email: row.userEmail, firstName: row.userFirstName, lastName: row.userLastName, middleName: row.userMiddleName, avatarFileId: row.userAvatarId } },
    _count: { adjustments: row.adjustmentCount }, offerReservation: row.offerId ? { offer: { id: row.offerId, kind: row.offerKind!, status: row.offerStatus! } } : null }))
}

export async function listCancelledShifts(userId: string, organizationId: string, query: { page: number; limit: number; memberId?: string; order: 'asc' | 'desc' }) {
  const actor = await getMembership(userId, organizationId)
  requirePermission(actor, 'schedule.history')
  const where = { organizationId, ...locationWhere(organizationId), status: 'CANCELLED' as const, ...(query.memberId ? { memberId: query.memberId } : {}) }
  const [total, shifts] = await Promise.all([
    prisma.workShift.count({ where }),
    prisma.workShift.findMany({ where, include: shiftInclude, orderBy: [{ cancelledAt: query.order }, { id: query.order }], skip: (query.page - 1) * query.limit, take: query.limit }),
  ])
  return { timezone: actor.organization.timezone, shifts: shifts.map(publicShift), pagination: { page: query.page, limit: query.limit, total, pages: Math.ceil(total / query.limit) } }
}

export async function listSchedule(userId: string, organizationId: string, fromDate: string, toDate: string, mode?: 'current' | 'history') {
  const actor = await getMembership(userId, organizationId)
  const from = startOfZonedDate(fromDate, actor.organization.timezone)
  const to = startOfZonedDate(toDate, actor.organization.timezone)
  if (mode === 'history') requirePermission(actor, 'schedule.history')
  if (!hasPermission(actor,'schedule.view') && !hasPermission(actor,'schedule.own') && hasPermission(actor,'coverage.view')) return {timezone:actor.organization.timezone,shifts:[],absences:[]}
  if (!hasPermission(actor, 'schedule.view')) requirePermission(actor, 'schedule.own')
  const scope = `${organizationId}:${scopedLocationId(organizationId) ?? 'all'}:${fromDate}:${toDate}:${mode ?? 'current'}:${hasPermission(actor, 'schedule.view') ? 'team' : actor.id}`
  const shifts = await cachedRead(organizationId, `shifts:${scope}`, async () => (await calendarShifts(organizationId, scopedLocationId(organizationId), from, to, mode === 'history', hasPermission(actor, 'schedule.view'), actor.id)).map(publicShift))
  const absenceScope = `${organizationId}:${scopedLocationId(organizationId) ?? 'all'}:${fromDate}:${toDate}:${hasPermission(actor, 'absences.view') || hasPermission(actor, 'schedule.view') ? 'team' : actor.id}`
  const absences = await cachedRead(organizationId, `absences:${absenceScope}`, () => prisma.employeeAbsence.findMany({ where: { organizationId, member: locationMemberWhere(organizationId), ...(!hasPermission(actor, 'absences.view') && !hasPermission(actor, 'schedule.view') ? { memberId: actor.id } : {}), cancelledAt: null, startDate: { lt: new Date(`${toDate}T00:00:00.000Z`) }, endDate: { gte: new Date(`${fromDate}T00:00:00.000Z`) } }, include: { member: { include: { user: { select: { email: true, firstName: true, lastName: true, middleName: true, avatarFileId: true } } } } }, orderBy: { startDate: 'asc' } }))
  return { timezone: actor.organization.timezone, shifts, absences: (mode === 'history' ? [] : absences).map((item) => ({ id: item.id, memberId: item.memberId, memberName: displayName(item.member.user), memberAvatarUrl: mediaUrl(item.member.user.avatarFileId), reason: !hasPermission(actor, 'absences.details') && item.memberId !== actor.id ? null : item.reason, type: !hasPermission(actor, 'absences.details') && item.memberId !== actor.id ? 'ABSENCE' as const : item.type, startDate: dateText(item.startDate), endDate: dateText(item.endDate) })) }
}

export async function listMyUpcomingShifts(userId: string, organizationId: string) {
  const actor = await getMembership(userId, organizationId)
  requirePermission(actor, 'schedule.own')
  const shifts = await prisma.workShift.findMany({
    where: { organizationId, ...locationWhere(organizationId), memberId: actor.id, status: 'SCHEDULED', scheduledEndAt: { gt: new Date() } },
    include: shiftInclude,
    orderBy: { scheduledStartAt: 'asc' },
  })
  return { timezone: actor.organization.timezone, shifts: shifts.map(publicShift) }
}

export async function createShift(userId: string, organizationId: string, input: ShiftInput) {
  return (await createShiftBatch(userId, organizationId, [input], input.acknowledgeWorkload,input.openingHoursConfirmation, input)).shifts[0]
}

export async function createShiftBatch(userId: string, organizationId: string, inputs: ShiftInput[], acknowledgeWorkload = false,openingHoursConfirmation?:string, availabilityAgreement: AvailabilityAgreement = {}) {
  const actor = await getMembership(userId, organizationId)
  requirePermission(actor, 'schedule.create')
  if (!inputs.length || inputs.length > 62) throw new ApiError(400, 'BATCH_SIZE', 'Выберите от 1 до 62 смен.')
  const prepared = inputs.map(input => {
    const start = zonedDateTimeToUtc(input.startDate, input.startTime, actor.organization.timezone)
    const end = zonedDateTimeToUtc(input.endDate, input.endTime, actor.organization.timezone)
    validateDuration(start, end, input.breakMinutes)
    return { input, start, end }
  })
  try {
    const result = await prisma.$transaction(async tx => {
      if (scopedLocationId(organizationId)) { await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${organizationId}, 1))::text`; await requireLocationManager(tx, userId, organizationId, actor.locationId, 'schedule.create') }
      await requireLocationInPlan(tx,organizationId,actor.locationId)
      await checkOpeningHours(tx,organizationId,actor.locationId,prepared,openingHoursConfirmation)
      const records = []
      for (const memberId of [...new Set(inputs.map(input => input.memberId))].sort()) {
        await activeTarget(tx, organizationId, memberId)
        await checkMonthlyWorkload(tx, organizationId, memberId, actor.organization.timezone, actor.organization.monthlyWorkMinutes, prepared.filter(item => item.input.memberId === memberId), [], acknowledgeWorkload)
      }
      const availability = await checkAvailabilityAssignments(tx, actor, prepared.map(item => ({
        memberId: item.input.memberId, locationId: actor.locationId, start: item.start, end: item.end,
      })), availabilityAgreement)
      for (const { input, start, end } of prepared) {
        try {
          await activeTarget(tx, organizationId, input.memberId, start, end)
          await assertNoApprovedAbsence(organizationId, input.memberId, start, end, actor.organization.timezone, tx, input.acknowledgeAbsence)
          const conflict = await tx.workShift.findFirst({ where: { organizationId, memberId: input.memberId, status: 'SCHEDULED', scheduledStartAt: { lt: end }, scheduledEndAt: { gt: start } } }); if (conflict) throw new ApiError(409, 'SHIFT_OVERLAP', shiftConflictMessage(conflict,actor.organization.timezone))
          const position = input.positionId ? await tx.organizationPosition.findFirst({ where: { id: input.positionId, organizationId, isActive: true, members: { some: { memberId: input.memberId } } } }) : null
          if (input.positionId && !position) throw new ApiError(400, 'POSITION_NOT_ASSIGNED', 'Должность не назначена сотруднику или неактивна.')
          const period = { memberId: input.memberId, locationId: actor.locationId, start, end }
          const mutation = await mutatePlannedShift(tx, actor, {
            input, startAt: start, endAt: end,
            openingHoursValidated: true,
            availabilityChecked: true,
            availabilityOverride: availability.get(availabilityPeriodKey(period)),
          })
          records.push({ created: mutation.changed, notification: mutation.notification! })
        } catch (error) {
          if (error instanceof ApiError) throw new ApiError(error.status, error.code, input.startDate + ': ' + error.message + ' Пакет не сохранён.', { ...(error.details&&typeof error.details==='object'?error.details:{}),date: input.startDate })
          throw error
        }
      }
      return records
    }, { isolationLevel: 'Serializable' })
    return { shifts: result.map(item => publicShift(item.created)) }
  } catch (error) {
    if (isOverlapError(error) || isTransactionConflict(error)) throw new ApiError(409, 'SHIFT_CONFLICT', 'Расписание изменилось или смены пересекаются. Пакет не сохранён. Проверьте даты и повторите.')
    throw error
  }
}

export async function updateShift(userId: string, organizationId: string, shiftId: string, input: ShiftInput) {
  const actor = await getMembership(userId, organizationId)
  requirePermission(actor, 'schedule.edit')
  const current = await shiftInOrganization(prisma, organizationId, shiftId)
  if (current.status === 'CANCELLED') throw new ApiError(409, 'SHIFT_CANCELLED', 'Отменённую смену нельзя изменить.')
  if (current.scheduledEndAt <= new Date()) throw new ApiError(409, 'SHIFT_ALREADY_FINISHED', 'Для завершённой смены измените фактическое время.')
  await activeTarget(prisma, organizationId, input.memberId)
  const startAt = zonedDateTimeToUtc(input.startDate, input.startTime, actor.organization.timezone)
  const endAt = zonedDateTimeToUtc(input.endDate, input.endTime, actor.organization.timezone)
  validateDuration(startAt, endAt, input.breakMinutes)
  await assertNoApprovedAbsence(organizationId, input.memberId, startAt, endAt, actor.organization.timezone, prisma, input.acknowledgeAbsence)
  const conflict = await prisma.workShift.findFirst({ where: { id: { not: shiftId }, memberId: input.memberId, status: 'SCHEDULED', scheduledStartAt: { lt: endAt }, scheduledEndAt: { gt: startAt } } })
  if (conflict) throw new ApiError(409, 'SHIFT_OVERLAP', shiftConflictMessage(conflict,actor.organization.timezone))
  try {
    const shift = await prisma.$transaction(async tx => {
      if (scopedLocationId(organizationId)) { await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${organizationId}, 1))::text`; await requireLocationManager(tx, userId, organizationId, actor.locationId, 'schedule.edit') }
    await lockShift(tx, shiftId)
      const fresh = await shiftInOrganization(tx, organizationId, shiftId)
      if (fresh.updatedAt.getTime() !== current.updatedAt.getTime() || fresh.status !== 'SCHEDULED') throw new ApiError(409, 'SHIFT_CHANGED', 'Смена уже изменилась. Откройте её заново.')
      await activeTarget(tx, organizationId, input.memberId, startAt, endAt)
      await assertNoApprovedAbsence(organizationId, input.memberId, startAt, endAt, actor.organization.timezone, tx, input.acknowledgeAbsence)
      await checkMonthlyWorkload(tx, organizationId, input.memberId, actor.organization.timezone, actor.organization.monthlyWorkMinutes, [{ start: startAt, end: endAt }], [shiftId], input.acknowledgeWorkload)
      const position = input.positionId ? await tx.organizationPosition.findFirst({ where: { id: input.positionId, organizationId, isActive: true, members: { some: { memberId: input.memberId } } } }) : null
      if (input.positionId && !position) throw new ApiError(400, 'POSITION_NOT_ASSIGNED', 'Выберите назначенную сотруднику должность.')
      return mutatePlannedShift(tx, actor, { current: fresh, input, startAt, endAt })
    }, { isolationLevel: 'Serializable' })
    return publicShift(shift.changed)
  } catch (error) {
    if (isOverlapError(error)) throw new ApiError(409, 'SHIFT_OVERLAP', 'У сотрудника уже есть пересекающаяся смена.')
    throw error
  }
}

export async function listShiftNotifications(userId: string) {
  const notifications = await prisma.accountNotification.findMany({
    where: { userId, hiddenAt: null, readAt: null, type: { in: ['SHIFT_ASSIGNED', 'SHIFT_CHANGED'] }, shift: { member: { userId, leftAt: null }, status: 'SCHEDULED', scheduledEndAt: { gt: new Date() } }, organization: { deletedAt: null } },
    include: { shift: true, organization: { select: { id: true, name: true, timezone: true } } },
    distinct: ['shiftId'], orderBy: { createdAt: 'desc' }, take: 50,
  })
  const filtered = []
  for (const notification of notifications) {const actor=await getMembership(userId,notification.organization.id);if(notification.shift && hasPermission(actor,'schedule.own',notification.shift.locationId)) filtered.push(notification)}
  return filtered.flatMap(notification => notification.shift ? [{ id: notification.shift.id, organization: notification.organization, scheduledStartAt: notification.shift.scheduledStartAt, scheduledEndAt: notification.shift.scheduledEndAt, createdAt: notification.createdAt }] : [])
}

export async function readShiftNotification(userId: string, shiftId: string) {
  const shift = await prisma.workShift.findFirst({ where: { id: shiftId, member: { userId, leftAt: null }, organization: { deletedAt: null } }, select: { id: true } })
  if (!shift) throw new ApiError(404, 'SHIFT_NOTIFICATION_NOT_FOUND', 'Уведомление о смене не найдено.')
  await prisma.$transaction([
    prisma.workShift.update({ where: { id: shiftId }, data: { assignmentReadAt: new Date() } }),
    prisma.accountNotification.updateMany({ where: { shiftId, userId, type: { in: ['SHIFT_ASSIGNED', 'SHIFT_CHANGED'] }, readAt: null }, data: { readAt: new Date() } }),
  ])
}

export async function getShift(userId: string, organizationId: string, shiftId: string, page = 1, limit = 20) {
  const actor = await getMembership(userId, organizationId)
  if (!hasPermission(actor, 'schedule.history')) {
    const shift = await prisma.workShift.findFirst({ where: { id: shiftId, organizationId, ...locationWhere(organizationId) }, include: shiftInclude })
    if (!shift) throw new ApiError(404, 'SHIFT_NOT_FOUND', 'Смена не найдена.')
    requirePermission(actor, shift.memberId === actor.id ? 'schedule.own' : 'schedule.view')
    return { ...publicShift(shift), adjustments: [], adjustmentPagination: { page: 1, limit, total: 0, pages: 1 } }
  }
  const shift = await prisma.workShift.findFirst({ where: { id: shiftId, organizationId, ...locationWhere(organizationId) }, include: { ...shiftInclude, adjustments: { include: { changedByMember: { include: { user: { select: { email: true, firstName: true, lastName: true, middleName: true, avatarFileId: true } } } } }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit } } })
  if (!shift) throw new ApiError(404, 'SHIFT_NOT_FOUND', 'Смена не найдена.')
  requirePermission(actor, shift.memberId === actor.id ? 'schedule.own' : 'schedule.view')
  const total = shift._count.adjustments
  return { ...publicShift(shift), adjustments: shift.adjustments.map((item) => ({ ...item, assignmentChange: ['TRANSFER', 'SWAP'].includes(item.kind) ? item.assignmentChange : null, timeCorrection: item.kind === 'TIME_CORRECTION' ? item.assignmentChange : null, changedByName: displayName(item.changedByMember.user) })), adjustmentPagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) } }
}

export async function cancelShift(userId: string, organizationId: string, shiftId: string, reason: string, expectedUpdatedAt?: string) {
  const actor = await getMembership(userId, organizationId)
  requirePermission(actor, 'schedule.cancel')
  const current = await shiftInOrganization(prisma, organizationId, shiftId)
  if (current.status === 'CANCELLED') throw new ApiError(409, 'SHIFT_CANCELLED', 'Смена уже отменена.')
  const shift = await prisma.$transaction(async tx => {
    if (scopedLocationId(organizationId)) { await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${organizationId}, 1))::text`; await requireLocationManager(tx, userId, organizationId, actor.locationId, 'schedule.cancel') }
    await lockShift(tx, shiftId)
    const fresh = await shiftInOrganization(tx, organizationId, shiftId)
    if (fresh.status === 'CANCELLED') throw new ApiError(409, 'SHIFT_CANCELLED', 'Смена уже отменена.')
    if (expectedUpdatedAt && fresh.updatedAt.toISOString() !== expectedUpdatedAt)
      throw new ApiError(409, 'SHIFT_CHANGED', 'Смена изменилась. Обновите табель и проверьте её ещё раз.')
    return mutatePlannedShift(tx, actor, { current: fresh, reason })
  }, { isolationLevel: 'Serializable' })
  return publicShift(shift.changed)
}

export async function correctActualTime(userId: string, organizationId: string, shiftId: string, input: ActualInput) {
  const actor = await getMembership(userId, organizationId)
  requirePermission(actor, 'schedule.actual')
  const current = await shiftInOrganization(prisma, organizationId, shiftId)
  if (current.status === 'CANCELLED') throw new ApiError(409, 'SHIFT_CANCELLED', 'Отменённую смену нельзя корректировать.')
  if (current.scheduledEndAt > new Date()) throw new ApiError(409, 'SHIFT_NOT_FINISHED', 'Фактическое время можно указать после окончания смены.')
  const startAt = zonedDateTimeToUtc(input.startDate, input.startTime, actor.organization.timezone)
  const endAt = zonedDateTimeToUtc(input.endDate, input.endTime, actor.organization.timezone)
  validateDuration(startAt, endAt, input.breakMinutes)
  if (endAt > new Date()) throw new ApiError(400, 'ACTUAL_TIME_IN_FUTURE', 'Фактическое окончание не может быть в будущем.')
  return prisma.$transaction(async (tx) => {
    if (scopedLocationId(organizationId)) { await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${organizationId}, 1))::text`; await requireLocationManager(tx, userId, organizationId, actor.locationId, 'schedule.actual') }
    await lockShift(tx, shiftId)
    const fresh = await shiftInOrganization(tx, organizationId, shiftId)
    if (fresh.status === 'CANCELLED') throw new ApiError(409, 'SHIFT_CANCELLED', 'Отменённую смену нельзя корректировать.')
    assertPartialShiftBounds(fresh, startAt, endAt)
    const previousStartAt = fresh.actualStartAt ?? fresh.scheduledStartAt
    const previousEndAt = fresh.actualEndAt ?? fresh.scheduledEndAt
    const previousBreakMinutes = fresh.actualBreakMinutes ?? fresh.breakMinutes
    await tx.workShiftAdjustment.create({ data: { shiftId, changedByMemberId: actor.id, previousStartAt, previousEndAt, previousBreakMinutes, newStartAt: startAt, newEndAt: endAt, newBreakMinutes: input.breakMinutes, reason: input.reason } })
    const shift = await tx.workShift.update({ where: { id: shiftId }, data: { attendance:'WORKED', attendanceReason:input.reason, actualStartAt: startAt, actualEndAt: endAt, actualBreakMinutes: input.breakMinutes }, include: shiftInclude })
    return publicShift(shift)
  }, { isolationLevel: 'Serializable' })
}

// The transaction-level operation is shared by ordinary assignment and draft application.
// Callers validate the complete final set and workload before invoking it.
type PlannedShiftMutation = {
  current?: WorkShift
  input?: ShiftInput
  startAt?: Date
  endAt?: Date
  reason?: string
  openingHoursValidated?: boolean
  restoreAssignment?: boolean
  availabilityChecked?: boolean
  availabilityOverride?: AvailabilityOverride
}
export async function mutatePlannedShift(tx: Prisma.TransactionClient, actor: Awaited<ReturnType<typeof getMembership>>, change: PlannedShiftMutation) {
  const { current, input, startAt, endAt } = change
  let previousAssignment = null
  if (!input) {
    if (!current) throw new ApiError(400, 'SHIFT_REQUIRED', 'Выберите исходную смену.')
    if (current.replacementCutoffAt || current.replacementOfId && current.scheduledStartAt <= new Date()) throw new ApiError(409, 'PARTIAL_WORK_RECORDED', 'Работа части смены сохраняется. Уточните время или назначьте замену на остаток.')
    const changed = await tx.workShift.update({ where: { id: current.id }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelledByMemberId: actor.id, cancellationReason: change.reason ?? 'Отмена в предварительном графике' }, include: shiftInclude })
    await cancelShiftRequests(tx, actor.organizationId, [current.id], actor.id, 'Исходная смена отменена.')
    const notification = await recordShiftNotification(tx, changed, 'SHIFT_CANCELLED', actor.organization.timezone, undefined, actor.id)
    return { changed, notification, previousAssignment }
  }
  if (current?.status === 'UNASSIGNED' && !change.restoreAssignment) {
    throw new ApiError(409, 'ASSIGNMENT_UNAVAILABLE', 'Назначьте замену в списке оставшихся смен.')
  }
  if (!startAt || !endAt) throw new ApiError(400, 'SHIFT_RANGE', 'Укажите время смены.')
  if (current) assertPartialShiftBounds(current, startAt, endAt, undefined, input.memberId)
  validateDuration(startAt, endAt, input.breakMinutes)
  await activeTarget(tx, actor.organizationId, input.memberId, startAt, endAt)
  if (current && (current.actualStartAt || current.actualEndAt)) validateDuration(current.actualStartAt ?? startAt, current.actualEndAt ?? endAt, current.actualBreakMinutes ?? 0)
  await assertNoApprovedAbsence(actor.organizationId, input.memberId, startAt, endAt, actor.organization.timezone, tx, input.acknowledgeAbsence)
  const position = input.positionId ? await tx.organizationPosition.findFirst({ where: { id: input.positionId, organizationId: actor.organizationId, isActive: true, members: { some: { memberId: input.memberId } } } }) : null
  if (input.positionId && !position) throw new ApiError(400, 'POSITION_NOT_ASSIGNED', 'Должность не назначена сотруднику или неактивна.')
  if(!current)await requireLocationInPlan(tx,actor.organizationId,actor.locationId)
  if(!change.openingHoursValidated&&(!current||+current.scheduledStartAt!==+startAt||+current.scheduledEndAt!==+endAt))await checkOpeningHours(tx,actor.organizationId,current?.locationId??actor.locationId,[{start:startAt,end:endAt}],input.openingHoursConfirmation)
  const availabilityChanged = !!change.restoreAssignment || !current || current.memberId !== input.memberId
    || +current.scheduledStartAt !== +startAt || +current.scheduledEndAt !== +endAt
  const period = { memberId: input.memberId, locationId: current?.locationId ?? actor.locationId, start: startAt, end: endAt }
  let availabilityOverride = change.availabilityOverride
  if ((availabilityChanged || input.availabilityConfirmation) && !change.availabilityChecked) {
    const agreements = await checkAvailabilityAssignments(tx, actor, [period], input)
    availabilityOverride = agreements.get(availabilityPeriodKey(period))
  }
  const assignmentChanged = !!change.restoreAssignment || !current || current.memberId !== input.memberId || +current.scheduledStartAt !== +startAt || +current.scheduledEndAt !== +endAt || current.positionId !== (input.positionId ?? null)
  const availabilityUpdated = availabilityChanged || !!availabilityOverride
  const data = {
    ...(availabilityUpdated ? { availabilityOverride: availabilityOverride ?? Prisma.DbNull } : {}),
    ...(change.restoreAssignment ? { status: 'SCHEDULED' as const, selfExitId: null } : {}),
    memberId: input.memberId,
    positionId: position?.id ?? null,
    positionNameSnapshot: position?.name ?? null,
    scheduledStartAt: startAt,
    scheduledEndAt: endAt,
    breakMinutes: input.breakMinutes,
    description: input.description,
    ...(assignmentChanged ? { assignmentReadAt: null } : {}),
  }
  const changed = current ? await tx.workShift.update({ where: { id: current.id }, data, include: shiftInclude }) : await tx.workShift.create({ data: { ...data, organizationId: actor.organizationId, locationId: actor.locationId, createdByMemberId: actor.id }, include: shiftInclude })
  if (availabilityUpdated && availabilityOverride) {
    await tx.accessAudit.create({ data: {
      organizationId: actor.organizationId, actorMemberId: actor.id, action: 'SHIFT_AVAILABILITY_OVERRIDE',
      details: { shiftId: changed.id, ...availabilityOverride },
    } })
  }
  if (current && assignmentChanged) {
    await cancelShiftRequests(tx, actor.organizationId, [current.id], actor.id, 'Исходная смена изменена. Создайте новую заявку при необходимости.')
    if (current.memberId !== input.memberId) {
      const member = await tx.organizationMember.findUniqueOrThrow({ where: { id: current.memberId }, include: { user: { select: { email: true } } } })
      const shift = { ...current, member }
      previousAssignment = { shift, notification: await recordShiftNotification(tx, { ...shift, cancellationReason: 'Смена переназначена другому сотруднику' }, 'SHIFT_CANCELLED', actor.organization.timezone, undefined, actor.id) }
    }
  }
  const notification = assignmentChanged ? await recordShiftNotification(tx, changed, !current || change.restoreAssignment || current.memberId !== input.memberId ? 'SHIFT_ASSIGNED' : 'SHIFT_CHANGED', actor.organization.timezone, current, actor.id) : null
  return { changed, notification, previousAssignment }
}

export async function setShiftAttendance(userId:string,organizationId:string,shiftId:string,input:{attendance:'WORKED'|'PARTIAL'|'NO_SHOW';reason:string;startAt?:string;endAt?:string}){
  const actor=await getMembership(userId,organizationId);requirePermission(actor,'schedule.actual')
  return prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${organizationId},1))::text`
    await lockShift(tx,shiftId)
    const shift=await shiftInOrganization(tx,organizationId,shiftId)
    requirePermission(actor,'schedule.actual',shift.locationId)
    if(shift.status!=='SCHEDULED'||shift.scheduledStartAt>new Date())throw new ApiError(409,'ATTENDANCE_UNAVAILABLE','Результат можно указать после начала действующей смены.')
    const start=input.attendance==='NO_SHOW'?shift.scheduledStartAt:new Date(input.startAt??shift.scheduledStartAt.toISOString()),end=input.attendance==='NO_SHOW'?shift.scheduledEndAt:new Date(input.endAt??shift.scheduledEndAt.toISOString())
    if(Number.isNaN(start.getTime())||Number.isNaN(end.getTime())||input.attendance!=='NO_SHOW'&&(end<=start||end>new Date())||input.attendance==='PARTIAL'&&(!input.startAt||!input.endAt))throw new ApiError(400,'INVALID_ACTUAL','Укажите прошедший период фактической работы.')
    assertPartialShiftBounds(shift, start, end, input.attendance)
    await tx.workShiftAdjustment.create({data:{shiftId,changedByMemberId:actor.id,previousStartAt:shift.actualStartAt??shift.scheduledStartAt,previousEndAt:shift.actualEndAt??shift.scheduledEndAt,previousBreakMinutes:shift.actualBreakMinutes??shift.breakMinutes,newBreakMinutes:0,newStartAt:start,newEndAt:end,reason:input.reason,kind:"ATTENDANCE",assignmentChange:{before:shift.attendance,after:input.attendance}}})
    return tx.workShift.update({where:{id:shiftId},data:{attendance:input.attendance,attendanceReason:input.reason,actualStartAt:input.attendance==='NO_SHOW'?null:start,actualEndAt:input.attendance==='NO_SHOW'?null:end,actualBreakMinutes:input.attendance==='NO_SHOW'?null:0}})
  },{isolationLevel:'Serializable'})
}
