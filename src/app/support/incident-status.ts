/** A missing API route indicates a deployment mismatch. A missing resource is expected. */
export function isSupportIncident(status: number, code: unknown) {
  return status >= 500 || (status === 404 && code === 'API_NOT_FOUND')
}
