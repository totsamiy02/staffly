import { once } from 'node:events'
import cookieParser from 'cookie-parser'
import express from 'express'
import { createAuthRouter } from '../../src/server/auth.ts'
import { ApiError } from '../../src/server/api-error.ts'
import organizations from '../../src/server/organizations/routes.ts'
import { publicContentRouter } from '../../src/server/public-content.ts'

export async function testServer(port = 0) {
  if (process.env.ISOLATED_TEST_CLUSTER !== 'true') throw new Error('Disposable database required')
  const mail = new Map<string, string>()
  const app = express()
  app.use(express.json(), cookieParser())
  app.use('/api/public', publicContentRouter)
  app.use(
    '/api/auth',
    createAuthRouter({
      sendCode: async (_, email, code) => {
        mail.set(email, code)
      },
    }),
  )
  app.use('/api', organizations)
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error instanceof ApiError ? error.status : 500).json({ message: String(error) })
  })
  const server = app.listen(port, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing port')
  return { mail, base: 'http://127.0.0.1:' + address.port + '/api', close: () => server.close() }
}
