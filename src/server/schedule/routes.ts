import { createPartialOffer, partialOfferBody } from './partial-shifts.ts'
import { setShiftAttendance } from './service.ts'
import { getTimeCorrection, saveTimeCorrection, timeCorrectionBody } from './time/time-correction-service.ts'
import { offerBody, offerModesBody, offerListQuery, offerActionBody, getOfferModes, saveOfferModes, offerCandidates, createOffer, listOffers, getOffer, actOnOffer } from './offer-service.ts'
import { reportSickness, listAbsences, changeAbsence, absenceReportBody, absenceEditBody, absenceCancelBody, absenceListQuery } from './absence-service.ts'
import { planningData, savePosition, saveTemplate, assignPositions, saveWorkload, positionBody, templateBody, assignmentBody, workloadBody } from './planning/planning.ts'
import { Router, type Request } from 'express'
import { accountRateLimit } from '../security/rate-limit.ts'
import { z } from 'zod'
import { requireAuth, type AuthenticatedRequest } from '../auth.ts'
import { ApiError } from '../api-error.ts'
import { batchShiftBody, actualShiftBody, cancelShiftBody, historyPaginationQuery, memberWorkTimeParams, organizationParams, scheduleRangeQuery, shiftBody, shiftParams, statisticsQuery } from './schemas.ts'
import { createShiftBatch, cancelShift, correctActualTime, createShift, getShift, listMyUpcomingShifts, listSchedule, listShiftNotifications, readShiftNotification, updateShift } from './service.ts'
import { memberStatistics, myStatistics, organizationStatistics } from './time/statistics.ts'
import { cancelledShiftsQuery } from './schemas.ts'
import { listCancelledShifts } from './service.ts'

const router = Router()
const mutationLimiter = accountRateLimit('schedule', 120, 60000)
router.use(requireAuth)

router.get('/organizations/:organizationId/schedule/shifts/:shiftId/time-correction', async (request, response) => {
  const { organizationId, shiftId } = parse(shiftParams, request.params)
  response.set('Cache-Control', 'private, no-store').json(await getTimeCorrection(auth(request).userId, organizationId, shiftId))
})
router.post('/organizations/:organizationId/schedule/shifts/:shiftId/time-correction', mutationLimiter, async (request, response) => {
  const { organizationId, shiftId } = parse(shiftParams, request.params)
  response.json({ shift: await saveTimeCorrection(auth(request).userId, organizationId, shiftId, parse(timeCorrectionBody, request.body)) })
})

router.get('/organizations/:organizationId/schedule/offer-settings', async (request, response) => {
  const { organizationId } = parse(organizationParams, request.params)
  response.json(await getOfferModes(auth(request).userId, organizationId))
})
router.put('/organizations/:organizationId/schedule/offer-settings', mutationLimiter, async (request, response) => {
  const { organizationId } = parse(organizationParams, request.params)
  response.json(await saveOfferModes(auth(request).userId, organizationId, parse(offerModesBody, request.body)))
})
router.get('/organizations/:organizationId/schedule/offer-candidates/:shiftId', async (request, response) => {
  const { organizationId, shiftId } = parse(shiftParams, request.params)
  response.json(await offerCandidates(auth(request).userId, organizationId, shiftId))
})
router.get('/organizations/:organizationId/schedule/offers', async (request, response) => {
  const { organizationId } = parse(organizationParams, request.params)
  response.json(await listOffers(auth(request).userId, organizationId, parse(offerListQuery, request.query)))
})
router.post('/organizations/:organizationId/schedule/partial-offers', mutationLimiter, async (request, response) => {
  const { organizationId } = parse(organizationParams, request.params)
  response.status(201).json({ offer: await createPartialOffer(auth(request).userId, organizationId, parse(partialOfferBody, request.body)) })
})
router.post('/organizations/:organizationId/schedule/offers', mutationLimiter, async (request, response) => {
  const { organizationId } = parse(organizationParams, request.params)
  response.status(201).json({ offer: await createOffer(auth(request).userId, organizationId, parse(offerBody, request.body)) })
})
router.get('/organizations/:organizationId/schedule/offers/:offerId', async (request, response) => {
  const { organizationId, offerId } = parse(organizationParams.extend({ offerId: z.string().uuid() }), request.params)
  response.json({ offer: await getOffer(auth(request).userId, organizationId, offerId) })
})
router.post('/organizations/:organizationId/schedule/offers/:offerId/action', mutationLimiter, async (request, response) => {
  const { organizationId, offerId } = parse(organizationParams.extend({ offerId: z.string().uuid() }), request.params)
  const body=parse(offerActionBody,request.body)
  response.json({ offer: await actOnOffer(auth(request).userId, organizationId, offerId, body.action,body.acknowledgeWorkload,body.openingHoursConfirmation) })
})

router.get('/organizations/:organizationId/schedule/history', async (request, response) => {
  const { organizationId } = parse(organizationParams, request.params)
  response.json(await listCancelledShifts(auth(request).userId, organizationId, parse(cancelledShiftsQuery, request.query)))
})

router.post('/organizations/:organizationId/schedule/shifts/:shiftId/attendance',mutationLimiter,async(q,s)=>{const {organizationId,shiftId}=parse(shiftParams,q.params);const b=parse(z.object({attendance:z.enum(['WORKED','PARTIAL','NO_SHOW']),reason:z.string().trim().min(3).max(500),startAt:z.iso.datetime().optional(),endAt:z.iso.datetime().optional()}),q.body);s.json({shift:await setShiftAttendance(auth(q).userId,organizationId,shiftId,b)})})
router.get('/shift-notifications', async (request, response) => response.json({ notifications: await listShiftNotifications(auth(request).userId) }))
router.post('/shift-notifications/:shiftId/read', async (request, response) => {
  const { shiftId } = parse(z.object({ shiftId: z.string().uuid() }), request.params)
  await readShiftNotification(auth(request).userId, shiftId)
  response.status(204).end()
})

function auth(request: Request) { return (request as AuthenticatedRequest).auth! }
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value)
  if (!result.success) throw new ApiError(400, 'VALIDATION_ERROR', 'Проверьте данные расписания.', z.flattenError(result.error).fieldErrors)
  return result.data
}


router.get('/organizations/:organizationId/absences', async (request, response) => {
  const { organizationId } = parse(organizationParams, request.params)
  response.json(await listAbsences(auth(request).userId, organizationId, parse(absenceListQuery, request.query)))
})
router.post('/organizations/:organizationId/absences/sick', mutationLimiter, async (request, response) => {
  const { organizationId } = parse(organizationParams, request.params)
  response.status(201).json(await reportSickness(auth(request).userId, organizationId, parse(absenceReportBody, request.body)))
})
router.post('/organizations/:organizationId/absences/report', mutationLimiter, async (request, response) => {
  const { organizationId } = parse(organizationParams, request.params)
  response.status(201).json(await reportSickness(auth(request).userId, organizationId, parse(absenceReportBody, request.body)))
})
router.patch('/organizations/:organizationId/absences/:id', mutationLimiter, async (request, response) => {
  const { organizationId, id } = parse(organizationParams.extend({ id: z.string().uuid() }), request.params)
  response.json(await changeAbsence(auth(request).userId, organizationId, id, parse(absenceEditBody, request.body)))
})
router.post('/organizations/:organizationId/absences/:id/cancel', mutationLimiter, async (request, response) => {
  const { organizationId, id } = parse(organizationParams.extend({ id: z.string().uuid() }), request.params)
  response.json(await changeAbsence(auth(request).userId, organizationId, id, parse(absenceCancelBody, request.body)))
})
router.get('/organizations/:organizationId/schedule/planning', async (request, response) => {
  const { organizationId } = parse(organizationParams, request.params)
  response.json(await planningData(auth(request).userId, organizationId))
})
router.put('/organizations/:organizationId/schedule/workload', mutationLimiter, async (request, response) => {
  const { organizationId } = parse(organizationParams, request.params)
  await saveWorkload(auth(request).userId, organizationId, parse(workloadBody, request.body).monthlyWorkMinutes)
  response.status(204).end()
})
router.put('/organizations/:organizationId/members/:memberId/positions', mutationLimiter, async (request, response) => {
  const { organizationId, memberId } = parse(memberWorkTimeParams, request.params)
  await assignPositions(auth(request).userId, organizationId, memberId, parse(assignmentBody, request.body).positionIds)
  response.status(204).end()
})
for (const kind of ['positions', 'templates'] as const) {
  router.post('/organizations/:organizationId/schedule/' + kind, mutationLimiter, async (request, response) => {
    const { organizationId } = parse(organizationParams, request.params)
    const result = kind === 'positions' ? await savePosition(auth(request).userId, organizationId, null, parse(positionBody, request.body)) : await saveTemplate(auth(request).userId, organizationId, null, parse(templateBody, request.body))
    response.status(201).json(result)
  })
  router.patch('/organizations/:organizationId/schedule/' + kind + '/:id', mutationLimiter, async (request, response) => {
    const { organizationId, id } = parse(organizationParams.extend({ id: z.string().uuid() }), request.params)
    response.json(kind === 'positions' ? await savePosition(auth(request).userId, organizationId, id, parse(positionBody, request.body)) : await saveTemplate(auth(request).userId, organizationId, id, parse(templateBody, request.body)))
  })
}
router.post('/organizations/:organizationId/shifts/batch', mutationLimiter, async (request, response) => {
  const { organizationId } = parse(organizationParams, request.params)
  const body = parse(batchShiftBody, request.body)
  response.status(201).json(await createShiftBatch(auth(request).userId, organizationId, body.shifts.map(shift => ({ ...shift, acknowledgeAbsence: body.acknowledgeAbsence })), body.acknowledgeWorkload,body.openingHoursConfirmation, body))
})

router.get('/organizations/:organizationId/schedule', async (request, response) => {
  const { organizationId } = parse(organizationParams, request.params)
  const { from, to, mode } = parse(scheduleRangeQuery, request.query)
  response.json(await listSchedule(auth(request).userId, organizationId, from, to, mode))
})

router.get('/organizations/:organizationId/schedule/mine/upcoming', async (request, response) => {
  const { organizationId } = parse(organizationParams, request.params)
  response.json(await listMyUpcomingShifts(auth(request).userId, organizationId))
})

router.post('/organizations/:organizationId/shifts', mutationLimiter, async (request, response) => {
  const { organizationId } = parse(organizationParams, request.params)
  response.status(201).json({ shift: await createShift(auth(request).userId, organizationId, parse(shiftBody, request.body)) })
})

router.get('/organizations/:organizationId/shifts/:shiftId', async (request, response) => {
  const { organizationId, shiftId } = parse(shiftParams, request.params)
  const { page, limit } = parse(historyPaginationQuery, request.query)
  response.json({ shift: await getShift(auth(request).userId, organizationId, shiftId, page, limit) })
})

router.patch('/organizations/:organizationId/shifts/:shiftId', mutationLimiter, async (request, response) => {
  const { organizationId, shiftId } = parse(shiftParams, request.params)
  response.json({ shift: await updateShift(auth(request).userId, organizationId, shiftId, parse(shiftBody, request.body)) })
})

router.post('/organizations/:organizationId/shifts/:shiftId/cancel', mutationLimiter, async (request, response) => {
  const { organizationId, shiftId } = parse(shiftParams, request.params)
  const { reason, expectedUpdatedAt } = parse(cancelShiftBody, request.body)
  response.json({ shift: await cancelShift(auth(request).userId, organizationId, shiftId, reason, expectedUpdatedAt) })
})

router.post('/organizations/:organizationId/shifts/:shiftId/actual', mutationLimiter, async (request, response) => {
  const { organizationId, shiftId } = parse(shiftParams, request.params)
  response.json({ shift: await correctActualTime(auth(request).userId, organizationId, shiftId, parse(actualShiftBody, request.body)) })
})

router.get('/organizations/:organizationId/statistics/work-time', async (request, response) => {
  const { organizationId } = parse(organizationParams, request.params)
  response.json(await organizationStatistics(auth(request).userId, organizationId, parse(statisticsQuery, request.query)))
})

router.get('/organizations/:organizationId/members/:memberId/work-time', async (request, response) => {
  const { organizationId, memberId } = parse(memberWorkTimeParams, request.params)
  response.json(await memberStatistics(auth(request).userId, organizationId, memberId, parse(statisticsQuery, request.query)))
})

router.get('/organizations/:organizationId/me/work-time', async (request, response) => {
  const { organizationId } = parse(organizationParams, request.params)
  response.json(await myStatistics(auth(request).userId, organizationId, parse(statisticsQuery, request.query)))
})

export default router
