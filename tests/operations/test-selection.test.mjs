import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { it } from 'node:test'
import { requireMatchingSelection, testSelection } from '../support/test-selection.mjs'

it('rejects empty filters and lists every unmatched selector even when another matches', () => {
  assert.equal(testSelection(undefined, 'checks'), null)
  assert.deepEqual(testSelection('forms:, lifecycle:', 'checks'), ['forms:', 'lifecycle:'])
  for (const invalid of ['', 'forms:,', ',lifecycle:', 'forms:, ,lifecycle:']) {
    assert.throws(() => testSelection(invalid, 'checks'), /without empty entries/)
  }
  const completed = ['forms: organization name', 'lifecycle: account deletion']
  const matches = term => completed.some(label => label.includes(term))
  requireMatchingSelection(testSelection('forms:,lifecycle:', 'checks'), matches, 'checks')
  assert.throws(() => requireMatchingSelection(testSelection('forms:,lifecylce:,formz:', 'checks'), matches, 'checks'), /lifecylce:, formz:/)
})

it('refuses direct execution outside the isolated cluster and rejects filenames that would be interpreted as Node flags', () => {
  const command = (...args) => spawnSync(process.execPath, ['scripts/run-tests.mjs', ...args], {
    env: { ...process.env, ISOLATED_TEST_CLUSTER: args.length > 0 ? 'true' : 'false' }, encoding: 'utf8',
  })
  const nonisolated = command()
  assert.equal(nonisolated.status, 1)
  assert.match(nonisolated.stderr, /Run server tests with npm run test:isolated/)
  const badSelection = command('false', 'tests/operations/test-selection.test.mjs,--help')
  assert.equal(badSelection.status, 1)
  assert.match(badSelection.stderr, /--test-file matched nothing for: --help/)
})

it('rejects a misspelled test profile before opening any database', () => {
  const result = spawnSync(process.execPath, ['tests/performance/load-test.mjs', '--profile=personel'], { encoding: 'utf8' })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /Unknown test profile: personel/)
  assert.doesNotMatch(result.stdout, /Creating disposable PostgreSQL cluster/)
  const missingValue = spawnSync(process.execPath, ['tests/performance/load-test.mjs', '--checks'], { encoding: 'utf8' })
  assert.equal(missingValue.status, 1)
  assert.match(missingValue.stderr, /Test options must use --name=value/)
  assert.doesNotMatch(missingValue.stdout, /Creating disposable PostgreSQL cluster/)
})
