export function withLocationScope(path: string, locationId: string | undefined) {
  if (!locationId) return path
  return `${path}${path.includes('?') ? '&' : '?'}locationId=${encodeURIComponent(locationId)}`
}
