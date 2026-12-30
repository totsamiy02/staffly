import { balanceListQuery, getVacationBalance, listVacationBalances, setupVacationBalance, changeVacationBalance, vacationBalanceHistory } from './vacation-balances.ts'
import { vacationBalanceSetup, vacationBalanceChange } from '../../shared/vacation-balance.ts'
import { reviewTransferCandidates, transferReview, transferReviewBody } from './reviewer-transfer.ts'
import { assignUnstaffedTask, taskAssignmentBody, taskAssignmentCandidates } from './task-assignment.ts'
import { auditSensitiveAccess } from '../security/journal.ts'
import express,{ Router,type Request } from 'express'
import { z } from 'zod'
import type { OrganizationRequest,RequestType } from '../../generated/prisma/client.ts'
import type { RequestMutationResponse,RequestTypeResponse,RequestTypesResponse } from '../../shared/requests.ts'
import { ApiError } from '../api-error.ts'
import { prisma } from '../db.ts'
import { locationContext } from '../organizations/location-context.ts'
import { requireAuth,assertActiveSession,type AuthenticatedRequest } from '../auth.ts'
import { accountRateLimit } from '../security/rate-limit.ts'
import { addRequestAttachment,deleteRequestAttachment,downloadRequestAttachment,MAX_REQUEST_FILE_BYTES } from './attachment-service.ts'
import { publicRequestType,requestMutation } from './request-presenter.ts'
import { attachmentParams,createRequestBody,createRequestTypeBody,listRequestsQuery,organizationRequestParams,rejectRequestBody,requestParams,requestTypeParams,resolveRequestBody,updateRequestTypeBody } from './schemas.ts'
import { amendVacation,cancelRequest,completeRequestTask,createRequest,createRequestType,deleteRequestType,getRequest,listRequests,listRequestTypes,resolveRequest,respondToStaffing,returnRequest,submitRequest,updateRequest,updateRequestType } from './service.ts'
import { answerCampaign,campaignBody,closeCampaign,createCampaign,listVacationPlanning,vacationResponseBody,vacationSettings,vacationSettingsBody,vacationWarnings } from './vacations.ts'

const mutationResponse = (item: OrganizationRequest): RequestMutationResponse => ({ request: requestMutation(item) })
const typeResponse = (item: RequestType): RequestTypeResponse => ({ type: publicRequestType(item) })
const typesResponse = (items: RequestType[]): RequestTypesResponse => ({ types: items.map(publicRequestType) })

const router = Router()
const mutationLimiter = accountRateLimit('requests', 60, 60000)
const uploadLimiter = accountRateLimit('request-uploads', 20, 900000)
import { requestFormats } from '../../shared/request-files.ts'
const fileBody = express.raw({ type: [...requestFormats.keys()], limit: MAX_REQUEST_FILE_BYTES })
router.use(requireAuth)

function auth(request: Request) { return (request as AuthenticatedRequest).auth! }
function parse<T>(schema: z.ZodType<T>, value: unknown): T { const result = schema.safeParse(value); if (!result.success) throw new ApiError(400, 'VALIDATION_ERROR', 'Проверьте данные заявки.', z.flattenError(result.error).fieldErrors); return result.data }

const balanceParams = z.object({ organizationId: z.uuid(), memberId: z.uuid() })
router.get('/organizations/:organizationId/vacation-balance', async (request, response) => {
  const { organizationId } = parse(organizationRequestParams, request.params)
  const input = parse(z.object({ memberId: z.uuid().optional(), requestId: z.uuid().optional(), startDate: z.iso.date().optional(), endDate: z.iso.date().optional() }).refine(value => !value.startDate && !value.endDate || !!value.startDate && !!value.endDate && value.startDate <= value.endDate && Date.parse(value.endDate) - Date.parse(value.startDate) <= 366 * 86400000), request.query)
  response.set('Cache-Control', 'private, no-store').json(await getVacationBalance(auth(request).userId, organizationId, input.memberId, input))
})
router.get('/organizations/:organizationId/vacation-balances', async (request, response) => {
  const { organizationId } = parse(organizationRequestParams, request.params)
  response.set('Cache-Control', 'private, no-store').json(await listVacationBalances(auth(request).userId, organizationId, parse(balanceListQuery, request.query)))
})
router.get('/organizations/:organizationId/vacation-balances/:memberId/history', async (request, response) => {
  const { organizationId, memberId } = parse(balanceParams, request.params)
  const { page } = parse(z.object({ page: z.coerce.number().int().min(1).max(10000).default(1) }), request.query)
  response.set('Cache-Control', 'private, no-store').json(await vacationBalanceHistory(auth(request).userId, organizationId, memberId, page))
})
router.post('/organizations/:organizationId/vacation-balances/:memberId', mutationLimiter, async (request, response) => {
  const { organizationId, memberId } = parse(balanceParams, request.params)
  response.status(201).json(await setupVacationBalance(auth(request).userId, organizationId, memberId, parse(vacationBalanceSetup, request.body)))
})
router.post('/organizations/:organizationId/vacation-balances/:memberId/changes', mutationLimiter, async (request, response) => {
  const { organizationId, memberId } = parse(balanceParams, request.params)
  response.json(await changeVacationBalance(auth(request).userId, organizationId, memberId, parse(vacationBalanceChange, request.body)))
})

router.get('/organizations/:organizationId/vacation-settings',async(q,s)=>{const {organizationId}=parse(organizationRequestParams,q.params);s.json(await vacationSettings(auth(q).userId,organizationId))})
router.put('/organizations/:organizationId/vacation-settings',mutationLimiter,async(q,s)=>{const {organizationId}=parse(organizationRequestParams,q.params);s.json(await vacationSettings(auth(q).userId,organizationId,parse(vacationSettingsBody,q.body)))})
router.get('/organizations/:organizationId/vacations',async(q,s)=>{const {organizationId}=parse(organizationRequestParams,q.params);const {year}=parse(z.object({year:z.coerce.number().int().min(2020).max(2200)}),q.query);s.json(await listVacationPlanning(auth(q).userId,organizationId,year))})
router.post('/organizations/:organizationId/vacation-campaigns',mutationLimiter,async(q,s)=>{const {organizationId}=parse(organizationRequestParams,q.params);s.status(201).json({campaign:await createCampaign(auth(q).userId,organizationId,parse(campaignBody,q.body))})})
router.post('/organizations/:organizationId/vacation-campaigns/:requestId/answer',mutationLimiter,async(q,s)=>{const {organizationId,requestId}=parse(requestParams,q.params);s.json({requests:await answerCampaign(auth(q).userId,organizationId,requestId,parse(vacationResponseBody,q.body))})})
router.post('/organizations/:organizationId/vacation-campaigns/:requestId/close',mutationLimiter,async(q,s)=>{const {organizationId,requestId}=parse(requestParams,q.params);s.json({campaign:await closeCampaign(auth(q).userId,organizationId,requestId)})})
router.get('/organizations/:organizationId/vacation-warnings',async(q,s)=>{const {organizationId}=parse(organizationRequestParams,q.params);const {startDate,endDate,subjectMemberId}=parse(createRequestBody.pick({startDate:true,endDate:true,subjectMemberId:true}),q.query);if(!startDate||!endDate||startDate>endDate)throw new ApiError(400,'INVALID_PERIOD','Проверьте период.');s.json(await vacationWarnings(auth(q).userId,organizationId,startDate,endDate,subjectMemberId))})
router.post('/organizations/:organizationId/requests/:requestId/submit',mutationLimiter,async(q,s)=>{const {organizationId,requestId}=parse(requestParams,q.params);s.json(mutationResponse(await submitRequest(auth(q).userId,organizationId,requestId)))})
router.post('/organizations/:organizationId/requests/:requestId/return',mutationLimiter,async(q,s)=>{const {organizationId,requestId}=parse(requestParams,q.params);const b=parse(z.object({comment:z.string().trim().min(3).max(1000),withdraw:z.boolean().default(false)}),q.body);s.json(mutationResponse(await returnRequest(auth(q).userId,organizationId,requestId,b.comment,b.withdraw)))})
router.post('/organizations/:organizationId/requests/:requestId/amend',mutationLimiter,async(q,s)=>{const {organizationId,requestId}=parse(requestParams,q.params);const b=parse(createRequestBody.pick({startDate:true,endDate:true,comment:true}),q.body);if(!b.startDate||!b.endDate||b.startDate>b.endDate||!b.comment?.trim())throw new ApiError(400,'INVALID_AMENDMENT','Укажите даты и причину переноса.');s.json(mutationResponse(await amendVacation(auth(q).userId,organizationId,requestId,b.startDate,b.endDate,b.comment)))})
router.get('/organizations/:organizationId/requests/:requestId/reviewer-candidates', async (request, response) => {
  const { organizationId, requestId } = parse(requestParams, request.params)
  response.json(await reviewTransferCandidates(auth(request).userId, organizationId, requestId))
})
router.post('/organizations/:organizationId/requests/:requestId/transfer-review', mutationLimiter, async (request, response) => {
  const { organizationId, requestId } = parse(requestParams, request.params)
  const input = parse(transferReviewBody, request.body)
  response.json(mutationResponse(await transferReview(auth(request).userId, organizationId, requestId, input)))
})
router.get('/organizations/:organizationId/requests/:requestId/task-assignee', async (request, response) => {
  const { organizationId, requestId } = parse(requestParams, request.params)
  response.set('Cache-Control', 'private, no-store').json(await taskAssignmentCandidates(auth(request).userId, organizationId, requestId))
})
router.post('/organizations/:organizationId/requests/:requestId/task-assignee', mutationLimiter, async (request, response) => {
  const { organizationId, requestId } = parse(requestParams, request.params)
  await assignUnstaffedTask(auth(request).userId, organizationId, requestId, parse(taskAssignmentBody, request.body))
  response.status(204).end()
})
router.post('/organizations/:organizationId/requests/:requestId/complete-task',mutationLimiter,async(q,s)=>{const {organizationId,requestId}=parse(requestParams,q.params);await completeRequestTask(auth(q).userId,organizationId,requestId);s.status(204).end()})
router.get('/organizations/:organizationId/request-types', async (request, response) => { const { organizationId } = parse(organizationRequestParams, request.params); response.json(typesResponse(await listRequestTypes(auth(request).userId, organizationId, request.query.includeInactive === 'true'))) })
router.post('/organizations/:organizationId/request-types', mutationLimiter, async (request, response) => { const { organizationId } = parse(organizationRequestParams, request.params); response.status(201).json(typeResponse(await createRequestType(auth(request).userId, organizationId, parse(createRequestTypeBody, request.body)))) })
router.patch('/organizations/:organizationId/request-types/:typeId', mutationLimiter, async (request, response) => { const { organizationId, typeId } = parse(requestTypeParams, request.params); response.json(typeResponse(await updateRequestType(auth(request).userId, organizationId, typeId, parse(updateRequestTypeBody, request.body)))) })
router.delete('/organizations/:organizationId/request-types/:typeId', mutationLimiter, async (request, response) => { const { organizationId, typeId } = parse(requestTypeParams, request.params); response.json(await deleteRequestType(auth(request).userId, organizationId, typeId)) })

for (const scope of ['mine', 'incoming', 'history', 'staffing'] as const) router.get(`/organizations/:organizationId/requests/${scope}`, async (request, response) => { const { organizationId } = parse(organizationRequestParams, request.params); response.json(await listRequests(auth(request).userId, organizationId, scope, parse(listRequestsQuery, request.query))) })
router.post('/organizations/:organizationId/requests', mutationLimiter, async (request, response) => { const { organizationId } = parse(organizationRequestParams, request.params); response.status(201).json(mutationResponse(await createRequest(auth(request).userId, organizationId, parse(createRequestBody, request.body)))) })
router.post('/organizations/:organizationId/requests/:requestId/respond', mutationLimiter, async (request, response) => { const { organizationId, requestId } = parse(requestParams, request.params); const body = parse(z.object({ comment: z.string().trim().max(2000).optional() }), request.body); response.status(201).json(mutationResponse(await respondToStaffing(auth(request).userId, organizationId, requestId, body.comment))) })
router.patch('/organizations/:organizationId/requests/:requestId', mutationLimiter, async (request, response) => { const { organizationId, requestId } = parse(requestParams, request.params); response.json(mutationResponse(await updateRequest(auth(request).userId, organizationId, requestId, parse(createRequestBody, request.body)))) })
router.get('/organizations/:organizationId/requests/:requestId', async (request, response) => {
  const { organizationId, requestId } = parse(requestParams, request.params)
  const load = () => getRequest(auth(request).userId, organizationId, requestId)
  if (request.query.context !== 'request') {
    response.json(await load())
    return
  }
  // Deep links use the request's point for membership and read policy checks.
  const target = await prisma.organizationRequest.findFirst({ where: { id: requestId, organizationId }, select: { locationId: true } })
  if (!target) throw new ApiError(404, 'REQUEST_NOT_FOUND', 'Заявка не найдена.')
  try {
    const detail = await locationContext.run({ organizationId, locationId: target.locationId, memberships: new Map() }, load)
    response.json(detail)
  } catch (error) {
    if (error instanceof ApiError && error.code === 'LOCATION_NOT_FOUND') throw new ApiError(404, 'REQUEST_NOT_FOUND', 'Заявка не найдена.')
    throw error
  }
})
router.post('/organizations/:organizationId/requests/:requestId/approve', mutationLimiter, async (request, response) => { const { organizationId, requestId } = parse(requestParams, request.params); const body = parse(resolveRequestBody, request.body); response.json(mutationResponse(await resolveRequest(auth(request).userId, organizationId, requestId, 'APPROVED', body.comment, body.cancelConflictingShifts, body.acknowledgeWorkload, body.acknowledgeAbsence,body.openingHoursConfirmation))) })
router.post('/organizations/:organizationId/requests/:requestId/reject', mutationLimiter, async (request, response) => { const { organizationId, requestId } = parse(requestParams, request.params); const body = parse(rejectRequestBody, request.body); response.json(mutationResponse(await resolveRequest(auth(request).userId, organizationId, requestId, 'REJECTED', body.comment))) })
router.post('/organizations/:organizationId/requests/:requestId/cancel', mutationLimiter, async (request, response) => { const { organizationId, requestId } = parse(requestParams, request.params); await cancelRequest(auth(request).userId, organizationId, requestId); response.status(204).end() })
router.put('/organizations/:organizationId/requests/:requestId/attachments', uploadLimiter, fileBody, async (request, response) => { const { organizationId, requestId } = parse(requestParams, request.params); const attachment = await addRequestAttachment(auth(request).userId, organizationId, requestId, request.body, request.get('content-type')?.split(';')[0] ?? '', request.get('x-file-name')); response.status(201).json({ attachment: { id: attachment.id, fileName: attachment.fileName, mimeType: attachment.storedFile.mimeType, size: attachment.storedFile.size } }) })
router.get('/organizations/:organizationId/requests/:requestId/attachments/:attachmentId', async (request, response) => { const { organizationId, requestId, attachmentId } = parse(attachmentParams, request.params); const { attachment, contents } = await auditSensitiveAccess({ action: 'ATTACHMENT_DOWNLOAD', userId: auth(request).userId, organizationId, resourceType: 'ATTACHMENT', resourceId: attachmentId }, () => downloadRequestAttachment(auth(request).userId, organizationId, requestId, attachmentId)); await assertActiveSession(auth(request)); response.set({ 'Content-Type': attachment.storedFile.mimeType, 'Content-Length': String(contents.length), 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(attachment.fileName)}`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }); response.send(contents) })
router.delete('/organizations/:organizationId/requests/:requestId/attachments/:attachmentId', mutationLimiter, async (request, response) => { const { organizationId, requestId, attachmentId } = parse(attachmentParams, request.params); await deleteRequestAttachment(auth(request).userId, organizationId, requestId, attachmentId); response.status(204).end() })

export default router
