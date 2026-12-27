import assert from 'node:assert/strict'

export async function assertResponseStatus(response, expected) {
  const actual = response.status()
  if (actual === expected) return

  // Error details are optional. A response without a body can be unavailable to Playwright.
  const detail = await response.text().catch(() => '')
  assert.equal(actual, expected, detail || `Unexpected HTTP status for ${new URL(response.url()).pathname}`)
}
