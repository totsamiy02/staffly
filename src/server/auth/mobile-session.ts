import type { Request, RequestHandler } from 'express'

// A mobile grant is never delivered through a browser cookie. The prefix is
// part of the hashed secret, so changing it cannot convert one grant into another.
export const mobilePrefix = 'android.'
export const mobileOnly: RequestHandler = (request, response, next) => {
  if (request.get('origin') !== undefined || request.get('cookie') !== undefined) {
    response.status(403).json({ message: 'Используйте вход через сайт.' })
    return
  }
  response.locals.android = true
  next()
}

export function mobileCredentials(request: Request) {
  const { refreshToken, deviceToken } = request.body ?? {}
  if (
    typeof refreshToken !== 'string' ||
    !/^android\.[\w-]{64}$/.test(refreshToken) ||
    typeof deviceToken !== 'string' ||
    !/^[\w-]{64}$/.test(deviceToken)
  )
    return null
  return { refreshToken, deviceToken }
}

export function webRefresh(value: unknown) {
  return typeof value === 'string' && !value.startsWith(mobilePrefix) && value.length <= 256
    ? value
    : undefined
}
