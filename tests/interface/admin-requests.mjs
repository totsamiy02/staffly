import assert from 'node:assert/strict'

export async function waitForCompletedRequest(target, url, { method = 'GET', matches = () => true } = {}) {
  const description = `${method} ${new URL(url).pathname}`
  // A response event only means the headers arrived. An aborted request
  // may leave response.finished() pending until the page closes.
  const request = await target.waitForEvent('requestfinished', {
    predicate: request => request.url() === url && request.method() === method && matches(request),
    timeout: 30_000,
  }).catch(error => { throw new Error(`${description} did not complete`, { cause: error }) })
  const response = await request.response()
  assert.equal(response?.status(), 200, description)
  return response
}
