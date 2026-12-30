import express, { type RequestHandler } from 'express'
import { rateLimit } from 'express-rate-limit'
import helmet from 'helmet'
import { resolve } from 'node:path'

export function previewOrigin(env: NodeJS.ProcessEnv) {
  const db = new URL(env.DATABASE_URL ?? '')
  if (
    env.ISOLATED_TEST_CLUSTER !== 'true' ||
    env.NODE_ENV !== 'test' ||
    db.protocol !== 'postgresql:' ||
    db.hostname !== '127.0.0.1' ||
    db.username !== 'loadbench' ||
    db.pathname !== '/staffly_test' ||
    !db.port ||
    db.search ||
    db.hash ||
    env.SMTP_USER ||
    env.SMTP_APP_PASSWORD ||
    env.LIVE_DATABASE_URL ||
    env.STORAGE_DRIVER !== 'local' ||
    !env.LOCAL_STORAGE_ROOT ||
    env.TRUST_PROXY !== 'false'
  )
    throw new Error('Preview requires a disposable local database, isolated storage and disabled delivery')
  const url = new URL(env.APP_ORIGIN ?? '')
  if (url.protocol !== 'https:' || url.origin !== env.APP_ORIGIN)
    throw new Error('Exact HTTPS APP_ORIGIN required')
  return url
}

// Entry point for the isolated preview only. Never mount the admin or operations router here.
export function previewEdge(api: RequestHandler, env: NodeJS.ProcessEnv, site: string) {
  const url = previewOrigin(env)
  const app = express()
  app.disable('x-powered-by')
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
          workerSrc: ["'self'", 'blob:'],
          mediaSrc: ["'self'", 'blob:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          frameSrc: ["'self'", 'blob:'],
        },
      },
    }),
  )
  app.use(rateLimit({ windowMs: 60000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false }))
  app.use((req, res, next) => {
    res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' })
    if (!req.secure || req.get('host') !== url.host) return res.sendStatus(403)
    const origin = req.get('origin')
    if (
      (origin !== undefined && origin !== url.origin) ||
      (!origin && req.get('cookie') && !['GET', 'HEAD'].includes(req.method))
    )
      return res.sendStatus(403)
    // Only canonical app routes. No decoding or rewriting of a second path.
    const path = req.originalUrl.split('?')[0]
    if (
      !/^\/[A-Za-z0-9._~/-]*$/.test(path) ||
      path.includes('//') ||
      path.split('/').some((part) => part.startsWith('.'))
    )
      return res.sendStatus(404)
    if (
      /^\/api\/(?:auth\/(?:mobile\/)?(?:login|refresh|logout|me|sessions|logout-all)|organizations|profile|public|live|notifications|locations|subscription)(?:\/|$)/.test(
        path,
      )
    ) {
      if (!['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return res.sendStatus(405)
      return api(req, res, next)
    }
    if (!['GET', 'HEAD'].includes(req.method)) return res.sendStatus(404)
    if (path === '/' || /^\/(?:app|auth|workspace)(?:\/|$)/.test(path))
      return res.sendFile(resolve(site, 'index.html'))
    if (
      !/^\/(?:assets|pdfjs)\//.test(path) &&
      !/^\/(?:favicon\.ico|favicon\.svg|manifest\.webmanifest)$/.test(path)
    )
      return res.sendStatus(404)
    next()
  })
  app.use(express.static(resolve(site), { dotfiles: 'deny', index: false, redirect: false }))
  app.use((_req, res) => {
    res.sendStatus(404)
  })
  return app
}
