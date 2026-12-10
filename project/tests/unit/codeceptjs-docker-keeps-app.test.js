/**
 * codeceptjs:docker copies the tests into the container. With its default
 * container path (/app) it first ran `rm -rf /app`: /app is the image's
 * working directory and holds CodeceptJS, so the next command failed with
 * `chdir to cwd ("/app") set in config.json failed` (issue #390).
 *
 * This test reads the commands the task would run (`task --dry`, no Docker
 * needed). The task must never wipe /app, and a host path other than the
 * repository root lands at the same path under /app. Run in the suite's
 * container, where /workspace holds the repository:
 *
 *   node --test project/tests/unit/codeceptjs-docker-keeps-app.test.js
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const REPO = fs.existsSync('/workspace/.config/codeceptjs/Taskfile.yml') ? '/workspace' : path.resolve(__dirname, '../../..')

function commands (...vars) {
  const run = spawnSync('task', ['--dry', 'codeceptjs:docker', ...vars], { cwd: REPO, encoding: 'utf8' })
  assert.equal(run.status, 0, `task --dry failed:\n${run.stdout}${run.stderr}`)
  return `${run.stdout}${run.stderr}`.split('\n')
}

const wipes = (lines) => lines.filter(line => /exec -T \S+ rm -rf /.test(line))

test('@codeceptjs-docker-keeps-app the default container path is never wiped', () => {
  const lines = commands()
  assert.deepEqual(wipes(lines), [], 'The task must not run rm -rf in the container for the default path')
  assert.ok(lines.some(line => /mkdir -p \/app$/.test(line)), 'The default container path is /app')
})

test('@codeceptjs-docker-keeps-app an explicit /app is never wiped either', () => {
  const lines = commands('TASK_CODECEPTJS_TESTS_PATH_CONTAINER=/app')
  assert.deepEqual(wipes(lines), [])
})

test('@codeceptjs-docker-keeps-app a host folder lands at the same path under /app', () => {
  const lines = commands('TASK_CODECEPTJS_TESTS_PATH_HOST=project/tests/e2e')
  assert.equal(wipes(lines).length, 1)
  assert.match(wipes(lines)[0], /rm -rf \/app\/project\/tests\/e2e$/)
  assert.ok(lines.some(line => /mkdir -p \/app\/project\/tests\/e2e$/.test(line)))
})
