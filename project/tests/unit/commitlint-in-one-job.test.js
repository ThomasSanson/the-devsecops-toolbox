/**
 * Only code:commitlint checks commit messages, so the setup every CI job runs
 * (dev:init:ci) must not install commitlint. A developer's own setup
 * (dev:setup-environment) still does. Task hands a call's variables to the
 * task it calls and no further, so the switch was lost on the way to the task
 * that installs (issue #428).
 *
 * `task --dry` prints the commands both setups would run and runs none. It
 * reads a throwaway copy of the toolbox's own files, without node_modules: an
 * install already done would hide the command. Run in the suite's container,
 * where /workspace holds the repository:
 *
 *   node --test project/tests/unit/commitlint-in-one-job.test.js
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const REPO = fs.existsSync('/workspace/.config/dev/Taskfile.yml') ? '/workspace' : path.resolve(__dirname, '../../..')
const INSTALL = 'npm install --prefix .config/commitlint'

function dryRun (task) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'commitlint-in-one-job-'))
  try {
    for (const entry of ['.config', 'Taskfile.yml', '.env.dist', 'project/Taskfile.yml']) {
      if (!fs.existsSync(path.join(REPO, entry))) continue
      fs.cpSync(path.join(REPO, entry), path.join(dir, entry), {
        recursive: true,
        filter: source => path.basename(source) !== 'node_modules'
      })
    }
    const result = spawnSync('task', ['--dry', task], { cwd: dir, encoding: 'utf8' })
    const output = result.stdout + result.stderr
    assert.equal(result.status, 0, `task --dry ${task} failed:\n${output}`)
    // The setup itself was read, so a missing install line means something.
    assert.match(output, /\.config\/node\/install\.sh/)
    return output
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

test('@commitlint-in-one-job the setup of a CI job does not install commitlint', () => {
  assert.ok(!dryRun('dev:init:ci').includes(INSTALL), `dev:init:ci must not run "${INSTALL}"`)
})

test('@commitlint-in-one-job the setup of a developer still installs commitlint', () => {
  assert.ok(dryRun('dev:setup-environment').includes(INSTALL), `dev:setup-environment must run "${INSTALL}"`)
})
