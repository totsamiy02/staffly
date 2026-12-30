import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

// Only successful branch pushes can establish a new visual reference.
// Walk Git history, since reruns and concurrent jobs can finish out of order.
export function visualBase(response, branch, before, history) {
  const sha = /^[a-f0-9]{40}$/
  if (!sha.test(before) || !branch || !Array.isArray(response.workflow_runs)) {
    throw new Error('Invalid visual reference input')
  }
  const candidates = new Set()
  for (const run of response.workflow_runs) {
    if (run.head_branch !== branch || run.event !== 'push' || run.status !== 'completed' ||
        run.conclusion !== 'success' || !sha.test(run.head_sha)) {
      throw new Error('Unexpected CI run in visual reference history')
    }
    candidates.add(run.head_sha)
  }
  if (!candidates.size && response.total_count === 0) return before
  const base = history.find(commit => candidates.has(commit))
  if (!base) throw new Error('No successful CI ancestor found for visual comparison')
  return base
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_REF_NAME: branch, GITHUB_REPOSITORY: repo, BEFORE_SHA: before } = process.env
  if (!/^[a-f0-9]{40}$/.test(before)) throw new Error('Invalid previous push SHA')
  const runs = execFileSync('gh', [
    'api', '--method', 'GET', 'repos/' + repo + '/actions/workflows/ci.yml/runs',
    '-f', 'branch=' + branch, '-f', 'event=push', '-f', 'status=success', '-f', 'per_page=100',
    '--jq', '{total_count, workflow_runs: [.workflow_runs[] | {head_branch, head_sha, event, status, conclusion}]}',
  ], { encoding: 'utf8' })
  const history = execFileSync('git', ['rev-list', '--first-parent', before], {
    encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
  }).trim().split('\n')
  console.log(visualBase(JSON.parse(runs), branch, before, history))
}
