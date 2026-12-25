/**
 * The branch-lock check reads one task out of the release Taskfile and searches
 * it. It used to print the task into `grep -q`, which leaves at the first match
 * while the rest is still being printed: under `pipefail` the broken pipe then
 * read as "not found". On a busy runner a correct file was refused, and a push
 * placed too early could go through unseen.
 *
 * A task that goes on long after the line that matters breaks the pipe every
 * time, so both answers can be checked without waiting for a busy runner.
 *
 *   node --test project/tests/unit/release-lock-long-task.test.js
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const CHECK = '.config/devsecops/scripts/check-release-lock.sh'
const REPO = fs.existsSync(path.join('/workspace', CHECK)) ? '/workspace' : path.resolve(__dirname, '../../..')
const RELEASE = '.config/devsecops/Taskfile.release.yml'
const FILES = [RELEASE, '.config/gitlab/ci/devsecops/release.yml', '.config/glab/Taskfile.yml', '.config/glab/release-protection.sh']
const LONG = '    # A comment that makes the task longer than a pipe can hold.\n'.repeat(5000)

// Runs the real check on a copy of the real files, one task of the release
// Taskfile rewritten by `change`.
function checkWith (t, task, change) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'release-lock-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  for (const file of FILES) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    fs.copyFileSync(path.join(REPO, file), path.join(root, file))
  }
  const release = path.join(root, RELEASE)
  const before = fs.readFileSync(release, 'utf8')
  const after = before.replace(new RegExp(`^  ${task}:\\n(?:(?:    .*)?\\n)+`, 'm'), change)
  assert.notEqual(after, before, `No ${task}: task to rewrite in ${RELEASE}`)
  fs.writeFileSync(release, after)
  const run = spawnSync('bash', [path.join(REPO, CHECK)], { env: { ...process.env, PROJECT_ROOT: root }, encoding: 'utf8' })
  return { code: run.status, output: `${run.stdout}${run.stderr}` }
}

test('@release-lock-long-task a correct push task is accepted however long it is', (t) => {
  const check = checkWith(t, 'push', (task) => task + LONG)
  assert.match(check.output, /push: opens the default branch on its existing rule/)
  assert.equal(check.code, 0, check.output)
})

test('@release-lock-long-task a push placed too early is refused however long the task is', (t) => {
  const check = checkWith(t, 'push-release', (task) => `${task}      git push origin main\n${LONG}`)
  assert.match(check.output, /push-release: pushes to the remote/)
  assert.equal(check.code, 1, check.output)
})
