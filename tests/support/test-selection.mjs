import assert from 'node:assert/strict'

export function testSelection(value, option) {
  if (value === undefined) return null
  const entries = value.split(',').map(entry => entry.trim())
  assert(entries.every(Boolean), `--${option} must contain a comma-separated list without empty entries`)
  return entries
}

export function requireMatchingSelection(selection, matches, option) {
  const unknown = selection?.filter(entry => !matches(entry)) ?? []
  assert.equal(unknown.length, 0, `--${option} matched nothing for: ${unknown.join(', ')}`)
}
