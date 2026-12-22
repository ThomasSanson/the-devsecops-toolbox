/**
 * codeceptjs:docker looks for the tag in the .feature files before it starts
 * CodeceptJS. `docker compose cp` reads the tests folder from the directory
 * the compose command moves to: with `cd project && docker compose`, `tests`
 * is project/tests. The filter read it from the root of the repository, found
 * no .feature file, and the task ended green with "nothing to run" for a tag
 * a scenario carries (issue #413).
 *
 * A tests folder that does not exist gave the same green, for pytest:run too:
 * it now stops the task.
 *
 * This test reads the commands the task would run (`task --dry`, no Docker
 * needed). Run in the suite's container, where /workspace holds the
 * repository:
 *
 *   node --test project/tests/unit/test-filter-tests-folder.test.js
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const REPO = fs.existsSync('/workspace/.config/codeceptjs/Taskfile.yml') ? '/workspace' : path.resolve(__dirname, '../../..')

// A tag one scenario of project/tests carries, and one no scenario carries.
const TAG = '@tag-per-runner'
const NO_TAG = '@no-scenario-carries-this-tag'

function dryRun (task, vars, ...words) {
  const settings = Object.entries(vars).map(([name, value]) => `${name}=${value}`)
  const run = spawnSync('task', ['--dry', task, ...settings, '--', ...words], { cwd: REPO, encoding: 'utf8' })
  return { status: run.status, output: `${run.stdout}${run.stderr}` }
}

const codeceptjs = (compose, folder, ...words) => dryRun('codeceptjs:docker', {
  TASK_CODECEPTJS_COMPOSE_COMMAND: compose,
  TASK_CODECEPTJS_TESTS_PATH_HOST: folder
}, ...words)

for (const [shape, compose, folder] of [
  ['cd project', 'cd project && docker compose -p "acme-tests" -f docker-compose.yml', 'tests'],
  ['cd project, then a variable', 'cd project && COMPOSE_PROFILES=test docker compose', 'tests/e2e'],
  ['cd to a quoted directory', 'cd "./project" && docker compose', './tests'],
  ['cd to an absolute directory', `cd ${REPO}/project && docker compose`, 'tests'],
  ['cd project, absolute tests folder', 'cd project && docker compose', `${REPO}/project/tests`],
  ['no cd', 'docker compose -f project/docker-compose.yml', 'project/tests']
]) {
  test(`@tests-folder ${shape}: a tag a scenario carries starts CodeceptJS`, () => {
    const { status, output } = codeceptjs(compose, folder, '--grep', TAG)
    assert.equal(status, 0, output)
    assert.ok(new RegExp(`/codeceptjs run --config \\S+ --grep ${TAG}$`, 'm').test(output), `CodeceptJS must run with --grep ${TAG}:\n${output}`)
    // Compose still copies the folder by the name the project gives it.
    assert.ok(output.includes(`${compose} cp ${folder}/. codeceptjs:`), output)
  })

  test(`@tests-folder ${shape}: a tag no scenario carries starts nothing`, () => {
    const { status, output } = codeceptjs(compose, folder, '--grep', NO_TAG)
    assert.equal(status, 0, output)
    assert.ok(!output.includes('/codeceptjs run'), output)
  })
}

test('@tests-folder a folder missing from where the compose command runs stops codeceptjs:docker', () => {
  const { status, output } = codeceptjs('cd project && docker compose', 'project/tests', '--grep', TAG)
  assert.notEqual(status, 0, `The task must stop:\n${output}`)
  assert.ok(output.includes('No tests folder at project/project/tests'), output)
})

test('@tests-folder a folder that does not exist stops codeceptjs:docker', () => {
  const { status, output } = codeceptjs('docker compose', 'project/nowhere', '--grep', TAG)
  assert.notEqual(status, 0, `The task must stop:\n${output}`)
  assert.ok(output.includes('No tests folder at project/nowhere'), output)
})

for (const [filter, words] of [['a tag', ['--grep', TAG]], ['a regular expression', ['--grep', '@smoke|@fast']]]) {
  test(`@tests-folder a folder that does not exist stops pytest:run given ${filter}`, () => {
    const { status, output } = dryRun('pytest:run', { TASK_PYTEST_TESTS_PATH: 'project/nowhere' }, ...words)
    assert.notEqual(status, 0, `The task must stop:\n${output}`)
    assert.ok(output.includes('No tests folder at project/nowhere'), output)
  })
}
