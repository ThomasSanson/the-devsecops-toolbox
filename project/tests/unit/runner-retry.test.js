/**
 * When a runner can't start a job's container, GitLab gives the job a failure
 * reason of its own, runner_system_failure, and .runner-retry runs the job
 * once more for that reason only (issue #412).
 *
 * The refusal can come after the script has finished, so only the checks the
 * toolbox writes itself use the template: they change nothing. A job that runs
 * the project's own tasks may deploy or publish, and release does publish:
 * none of them runs twice by itself. `test` keeps its own retry (issue #233).
 *
 * This test reads the jobs where they are written, in the toolbox's pipeline
 * and in the files the projects receive. Run in the suite's container, where
 * /workspace holds the repository:
 *
 *   node --test project/tests/unit/runner-retry.test.js
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')

const REPO = fs.existsSync('/workspace/.config/gitlab/ci/services.yml') ? '/workspace' : path.resolve(__dirname, '../../..')
const JOBS = '.config/gitlab/ci/devsecops'
const RETRY = '.runner-retry'

// The top-level entries of a CI file, by name, without their comments.
function entries (file) {
  const blocks = fs.readFileSync(path.join(REPO, file), 'utf8').replace(/^\s*#.*\n/gm, '').split(/^(?=[.\w][\w:.-]*:\s*$)/m)
  return new Map(blocks.filter(block => /^[.\w]/.test(block)).map(block => [block.match(/^([\w:.-]+):\s*$/m)[1], block]))
}

const parents = (block) => (block.match(/^ {2}extends: (.+)$/m)?.[1] || '').match(/[.\w-]+/g) || []

// Every job of the pipeline as "<file> <job>", with the templates it extends.
function jobs () {
  return fs.readdirSync(path.join(REPO, JOBS)).sort().flatMap(file =>
    [...entries(`${JOBS}/${file}`)]
      .map(([name, block]) => ({ id: `${file} ${name}`, name, block, parents: parents(block) }))
      .filter(job => job.parents.includes('.native-job') || job.parents.includes('.docker-job')))
}

test('@runner-retry the template runs a job once more, for a runner failure only', () => {
  const template = entries('.config/gitlab/ci/services.yml').get(RETRY)
  assert.ok(template, `services.yml must define ${RETRY}`)
  assert.equal(template.trim(), `${RETRY}:\n  retry:\n    max: 1\n    when: runner_system_failure`)
})

test('@runner-retry every check the toolbox writes uses it', () => {
  const checks = jobs().filter(job => job.parents.includes('.native-job'))
  for (const name of ['code:commitlint', 'code:megalinter', 'code:all', 'no-cheat', 'storyboard-coverage']) {
    assert.ok(checks.some(job => job.name === name), `${name} must be read among the file checks`)
  }
  assert.deepEqual(checks.filter(job => !job.parents.includes(RETRY)).map(job => job.id), [])
})

test('@runner-retry a job that runs the project\'s tasks, or publishes, never does', () => {
  const tasks = jobs().filter(job => job.parents.includes('.docker-job'))
  for (const name of ['code:project', 'plan', 'build', 'test', 'release', 'deploy', 'operate', 'monitor', 'feedback']) {
    assert.ok(tasks.some(job => job.name === name), `${name} must be read among the project's tasks`)
  }
  assert.deepEqual(tasks.filter(job => job.parents.includes(RETRY)).map(job => job.id), [])
  assert.deepEqual(tasks.filter(job => /^ {2}retry:/m.test(job.block)).map(job => job.id), ['test.yml test', 'test.yml.jinja test'])
  // A project's own jobs may extend these templates: they must not carry a retry.
  const services = entries('.config/gitlab/ci/services.yml')
  for (const name of ['.native-job', '.docker-job']) {
    assert.ok(!/^ {2}retry:/m.test(services.get(name)) && !parents(services.get(name)).includes(RETRY), `${name} must carry no retry`)
  }
  assert.ok(!fs.readFileSync(path.join(REPO, '.config/gitlab/ci/workflow.yml'), 'utf8').includes('retry:'), 'default: must carry no retry')
})
