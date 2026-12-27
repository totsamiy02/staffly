import { availabilityAgreementSchema } from '../../shared/availability.ts'
import { isCalendarDate } from '../../shared/date-time.ts'
import { z } from 'zod'

export const uuid = z.string().uuid()
export const date = z.string().refine(isCalendarDate, 'Некорректная дата.')

const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Некорректное время.')
const breakMinutes = z.coerce.number().int().min(0).max(10_080)
const description = z.union([z.string().trim().min(1).max(500), z.literal(''), z.null()]).transform((value) => value || null)

export const organizationParams = z.object({ organizationId: uuid })
export const shiftParams = organizationParams.extend({ shiftId: uuid })
export const memberWorkTimeParams = organizationParams.extend({ memberId: uuid })

export const scheduleRangeQuery = z.object({ from: date, to: date, mode: z.enum(['current', 'history']).optional() }).superRefine((value, context) => {
  const days = (Date.parse(`${value.to}T00:00:00Z`) - Date.parse(`${value.from}T00:00:00Z`)) / 86_400_000
  if (days <= 0 || days > 62) context.addIssue({ code: 'custom', message: 'Диапазон расписания должен содержать от 1 до 62 дней.' })
})

export const shiftBody = z.object({
  ...availabilityAgreementSchema.shape,
  memberId: uuid,
  positionId: uuid.nullish(),
  acknowledgeAbsence: z.boolean().optional().default(false),
  acknowledgeWorkload: z.boolean().default(false),
  openingHoursConfirmation: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  startDate: date,
  startTime: time,
  endDate: date,
  endTime: time,
  breakMinutes: breakMinutes.optional().default(0),
  description,
})

export const cancelShiftBody = z.object({ expectedUpdatedAt: z.iso.datetime().optional(), reason: z.string().trim().min(3).max(500) })
export const actualShiftBody = z.object({
  startDate: date,
  startTime: time,
  endDate: date,
  endTime: time,
  breakMinutes: breakMinutes.optional().default(0),
  reason: z.string().trim().min(3).max(500),
})

export const historyPaginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
})

export const cancelledShiftsQuery = historyPaginationQuery.extend({
  memberId: uuid.optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
})

export const statisticsQuery = z.object({
  search: z.string().trim().max(200).optional(),
  historyOrder: z.enum(['asc', 'desc']).default('desc'),
  from: date.optional(),
  to: date.optional(),
  memberState: z.enum(['active', 'all', 'former']).default('active'),
  sort: z.enum(['name', 'workedMinutes', 'workedShifts', 'averageMinutes', 'plannedMinutes', 'plannedShifts', 'estimatedMinutes', 'pendingShifts']).default('name'),
  direction: z.enum(['asc', 'desc']).default('asc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).superRefine((value, context) => {
  if (Boolean(value.from) !== Boolean(value.to)) context.addIssue({ code: 'custom', message: 'Укажите обе границы периода.' })
  if (value.from && value.to && value.from >= value.to) context.addIssue({ code: 'custom', message: 'Конец периода должен быть позже начала.' })
})

export const batchShiftBody = z.object({ ...availabilityAgreementSchema.shape, openingHoursConfirmation:z.string().regex(/^[a-f0-9]{64}$/).optional(), shifts: z.array(shiftBody).min(1).max(62), acknowledgeWorkload: z.boolean().default(false), acknowledgeAbsence: z.boolean().default(false) })
