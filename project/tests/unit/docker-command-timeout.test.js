/**
 * runCommandWithResult (../e2e/support/helpers/docker.js) runs the commands of
 * a scenario under a time limit, 120 s by default. A command stopped at that
 * limit has no exit code of its own: it must say that it ran out of time, or a
 * step fails with "Machine setup failed:" and nothing after the colon.
 *
 * No container is needed: the commands run in bash, as docker exec does.
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const { runCommandWithResult } = require('../e2e/support/helpers/docker')

test('a command stopped at its time limit says so, with the command and what it printed', () => {
  assert.throws(
    () => runCommandWithResult('echo "Reading package lists"; sleep 3', { timeout: 1000 }),
    (error) => {
      assert.match(error.message, /^Command timed out after 1 s: echo "Reading package lists"; sleep 3$/m)
      assert.match(error.message, /^Reading package lists$/m)
      return true
    }
  )
})

test('a command that fails by itself keeps its exit code and its output', () => {
  const result = runCommandWithResult('echo "to stdout"; echo "to stderr" >&2; exit 3', { timeout: 10000 })
  assert.equal(result.exitCode, 3)
  assert.equal(result.stdout, 'to stdout\n')
  assert.equal(result.stderr, 'to stderr\n')
})
