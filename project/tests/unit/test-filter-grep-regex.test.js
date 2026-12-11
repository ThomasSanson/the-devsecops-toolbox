/**
 * codeceptjs:docker hands the words given after `--` to CodeceptJS. Since
 * 26.1.0 it read every --grep as one tag, matched as a fixed string: a
 * regular expression, like the ones a project builds to split its scenarios
 * into batches, found no .feature file, so CodeceptJS ran nothing and the job
 * stayed green. The other words, --shard among them, were dropped too
 * (issue #392).
 *
 * This test reads the commands the task would run (`task --dry`, no Docker
 * needed), then lets bash split the CodeceptJS line into words, the way the
 * real run does. Run in the suite's container, where /workspace holds the
 * repository:
 *
 *   node --test project/tests/unit/test-filter-grep-regex.test.js
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const REPO = fs.existsSync('/workspace/.config/codeceptjs/Taskfile.yml') ? '/workspace' : path.resolve(__dirname, '../../..')

// The filter a project sends for one of its batches: every scenario but the
// ones carrying two tags.
const REGEX = String.raw`^(?![\s\S]*\s(?:@fin-activite-sans-questionnaire|@parcours-eleve)(?=\s|$))`

function dryRun (...words) {
  const run = spawnSync('task', ['--dry', 'codeceptjs:docker', '--', ...words], { cwd: REPO, encoding: 'utf8' })
  assert.equal(run.status, 0, `task --dry failed:\n${run.stdout}${run.stderr}`)
  return `${run.stdout}${run.stderr}`
}

// The words CodeceptJS receives after `run --config <file>`, split by bash
// from the line the task would run, or null when the task starts nothing.
function codeceptjsWords (output) {
  const line = output.split('\n').find(text => /\/codeceptjs run --config /.test(text))
  if (!line) return null
  const words = line.replace(/^.*\/codeceptjs run --config \S+ ?/, '')
  const split = spawnSync('bash', ['-c', `printf '%s\\0' ${words}`], { encoding: 'utf8' })
  assert.equal(split.status, 0, `bash could not read the CodeceptJS words: ${words}\n${split.stderr}`)
  return split.stdout.split('\0').slice(0, -1).filter(word => word !== '')
}

test('@grep-regex a regular expression reaches CodeceptJS unchanged, with the shard', () => {
  assert.deepEqual(codeceptjsWords(dryRun('--shard', '2/3', '--grep', REGEX)), ['--shard', '2/3', '--grep', REGEX])
})

test('@grep-regex a regular expression written --grep=... reaches CodeceptJS unchanged', () => {
  assert.deepEqual(codeceptjsWords(dryRun(`--grep=${REGEX}`)), [`--grep=${REGEX}`])
})

test('@grep-regex a tag a scenario carries keeps the words given with it', () => {
  assert.deepEqual(codeceptjsWords(dryRun('--grep', '@tag-per-runner', '--steps')), ['--grep', '@tag-per-runner', '--steps'])
})

test('@grep-regex a tag no scenario carries still starts nothing', () => {
  assert.equal(codeceptjsWords(dryRun('--grep', '@no-scenario-carries-this-tag')), null)
})

test('@grep-regex without --grep the words pass unchanged', () => {
  assert.deepEqual(codeceptjsWords(dryRun('--shard', '1/3')), ['--shard', '1/3'])
  assert.deepEqual(codeceptjsWords(dryRun()), [])
})
