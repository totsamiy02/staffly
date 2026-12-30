import assert from 'node:assert/strict'
import { test } from 'node:test'
import { visualBase } from '../../scripts/ci/visual-base.mjs'

const branch = 'diploma-work'
const history = ['a', 'b', 'c', 'd'].map(char => char.repeat(40))
const [before, previous, green, older] = history
const run = head_sha => ({ head_branch: branch, event: 'push', status: 'completed', conclusion: 'success', head_sha })
const select = (...runs) => visualBase({ workflow_runs: runs, total_count: runs.length }, branch, before, history)

test('skips two broken revisions and picks the nearest successful ancestor in Git order', () => {
  assert.equal(select(run(older), run('e'.repeat(40)), run(green)), green)
  assert.equal(select(run(previous), run(before)), before)
})

test('keeps the previous revision when a branch has no successful pushes yet', () => {
  assert.equal(select(), before)
})

test('fails closed on unrelated history, other branches and invalid CI responses', () => {
  assert.throws(() => select(run('e'.repeat(40))))
  assert.throws(() => select({ ...run(before), head_branch: 'main' }))
  assert.throws(() => select({ ...run(before), conclusion: 'failure' }))
  assert.throws(() => visualBase({}, branch, before, history))
})
