import selfExitWorkRouter from '../../src/server/organizations/self-exit-work-routes.ts'
import memberBulkRouter from '../../src/server/organizations/member-bulk-routes.ts'
import reportRouter from '../../src/server/schedule/reports/report-routes.ts'
import timesheetRouter from '../../src/server/schedule/timesheets/routes.ts'
import teamPlanningRouter from '../../src/server/schedule/planning/team-planning-routes.ts'
import profile from '../../src/server/profile/routes.ts'
import eventsRouter from '../../src/server/events/routes.ts'
import requestsRouter from '../../src/server/requests/routes.ts'
import availabilityRouter from '../../src/server/schedule/availability/routes.ts'
import { selectLocation } from '../../src/server/organizations/location-context.ts'
import accessRouter from '../../src/server/organizations/access/access-routes.ts'
import scheduleRouter from '../../src/server/schedule/routes.ts'
import { once } from 'node:events'
import cookieParser from 'cookie-parser'
import express from 'express'
import { createYandexRouter } from '../../src/server/auth/yandex-routes.ts'
import { createSession, requireAuth, verifyLoginPassword, createAuthRouter } from '../../src/server/auth.ts'
import { ApiError } from '../../src/server/api-error.ts'
import organizations from '../../src/server/organizations/routes.ts'
import { publicContentRouter } from '../../src/server/public-content.ts'

export async function testServer(port = 0, providerEmail?: string, beforeApi?: express.RequestHandler) {
  if (process.env.ISOLATED_TEST_CLUSTER !== 'true') throw new Error('Disposable database required')
  const mail = new Map<string, string>()
  const app = express()
  app.use(express.json(), cookieParser())
  if (beforeApi) app.use('/api', beforeApi)
  if (providerEmail) {
    // Keep every redirect inside the emulator. Only the provider is simulated.
    app.use('/api/auth/yandex/android/start', (_req, res, next) => {
      const location = res.location.bind(res)
      res.location = (address: string) => {
        const url = new URL(address)
        if (url.origin !== 'https://oauth.yandex.ru') throw new Error('Unexpected provider')
        return location('/api/auth/yandex/callback?code=local&state=' + url.searchParams.get('state'))
      }
      next()
    })
    app.use(
      '/api/auth/yandex',
      createYandexRouter({
        createSession,
        requireAuth,
        verifyPassword: verifyLoginPassword,
        config: () => ({
          clientId: 'test',
          clientSecret: 'test',
          origin: 'http://localhost:5173',
          redirectUri: 'http://localhost:5173/api/auth/yandex/callback',
        }),
        exchange: async () => ({
          subject: 'emulator-test',
          email: providerEmail,
          firstName: null,
          lastName: null,
          avatarId: null,
        }),
      }),
    )
  }
  app.use('/api/public', publicContentRouter)
  app.use(
    '/api/auth',
    createAuthRouter({
      sendCode: async (_, email, code) => {
        mail.set(email, code)
      },
    }),
  )
  app.use('/api/organizations/:organizationId', requireAuth, selectLocation)
  app.use(
    '/api',
    requireAuth,
    profile,
    accessRouter,
    organizations,
    scheduleRouter,
    reportRouter,
    timesheetRouter,
    teamPlanningRouter,
    memberBulkRouter,
    selfExitWorkRouter,
    availabilityRouter,
    eventsRouter,
    requestsRouter,
  )
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (error instanceof ApiError)
      res.status(error.status).json({ message: error.message, code: error.code, errors: error.details })
    else res.status(500).json({ message: 'Ошибка тестового сервера' })
  })
  const server = app.listen(port, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing port')
  return { app, mail, base: 'http://127.0.0.1:' + address.port + '/api', close: () => server.close() }
}
