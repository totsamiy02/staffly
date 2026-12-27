import { mkdtemp, rm, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { testSelection, requireMatchingSelection } from '../tests/support/test-selection.mjs'

const [coverage = 'false', fileList] = process.argv.slice(2)
assert.equal(process.env.ISOLATED_TEST_CLUSTER, 'true', 'Run server tests with npm run test:isolated')
assert(['true', 'false'].includes(coverage), '--coverage must be true or false')
const discovered = (await readdir('tests', { recursive: true }))
  .map(file => path.join('tests', file)).sort()
const selected = testSelection(fileList, 'test-file')
requireMatchingSelection(selected, file => /\.(?:test|rehearsal)\.(?:ts|mjs)$/.test(file) && discovered.includes(file), 'test-file')
const files = selected ?? discovered.filter(file => /\.test\.(?:ts|mjs)$/.test(file))
assert(files.length > 0, 'No server test files were discovered')

// A fresh, disposable storage root per run: tests must never write user storage.
const storageRoot = await mkdtemp(path.join(tmpdir(), 'staffly-tests-'))
try {
  const coverageFlags = coverage === 'true' ? ['--experimental-test-coverage', '--test-coverage-include=src/server/**/*.ts'] : []
  const child = spawn(process.execPath, ['--import', 'tsx', '--test', '--test-reporter=tap', '--test-concurrency=1', ...coverageFlags, ...files],
    { stdio: 'inherit', env: { ...process.env, NODE_ENV: 'test', LOCAL_STORAGE_ROOT: storageRoot } })
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => child.kill(signal))
  const [code] = await once(child, 'close')
  process.exitCode = code ?? 1
} finally {
  await rm(storageRoot, { recursive: true, force: true })
}
