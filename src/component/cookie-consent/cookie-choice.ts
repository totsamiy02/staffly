export const cookieChoiceKey = 'staffly-cookie-consent'
const version = 2
const lifetime = 180 * 24 * 60 * 60 * 1000

export function necessaryCookieChoice(now = Date.now()) {
  return { version, necessary: true, analytics: false, advertising: false, expiresAt: now + lifetime }
}

export function hasCurrentCookieChoice(raw: string | null, now = Date.now()) {
  if (!raw) return false
  try {
    const choice = JSON.parse(raw)
    return choice?.version === version && choice.necessary === true && choice.analytics === false
      && choice.advertising === false && Number.isFinite(choice.expiresAt) && choice.expiresAt > now
  } catch {
    return false
  }
}
