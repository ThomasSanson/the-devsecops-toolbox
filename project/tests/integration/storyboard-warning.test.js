// cspell:ignore WEBPVP
/**
 * The storyboard warning of the generated projects: on a merge request that
 * changes the product under project/ and brings no Gherkin scenario and no
 * reference image, the guard exits 2. Its job allows exit code 2 only, so the
 * pipeline stays green and the job turns yellow. Any other answer is 0.
 *
 *   node --test project/tests/integration/storyboard-warning.test.js
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFileSync, spawnSync } = require('child_process')

const GUARD = path.join(__dirname, '..', '..', '..', '.config', 'devsecops', 'scripts', 'check-storyboard-warning.sh')

function commit (repo, files, message) {
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true })
    fs.writeFileSync(path.join(repo, file), content)
  }
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()
  git('add', '-A')
  git('-c', 'user.name=dev', '-c', 'user.email=dev@example.org', 'commit', '-q', '-m', message)
  return git('rev-parse', 'HEAD')
}

// A project with one storyboard already on its main branch, and the merge
// request's commits on top of it. Returns the guard's run.
function judge (changes, message = 'feat: change the product') {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'storyboard-warning-'))
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repo })
  const base = commit(repo, {
    'project/app/index.html': '<h1>Hello</h1>\n',
    'project/tests/e2e/features/home.feature': 'Feature: Home\n',
    'project/tests/e2e/screenshots/base/home/hello.webp': 'RIFF....WEBPVP8L'
  }, 'chore: start')
  commit(repo, changes, message)
  return spawnSync('bash', [GUARD], { cwd: repo, env: { ...process.env, BASE: base }, encoding: 'utf8' })
}

test('@storyboard-warning warns with exit code 2 on a product change with no scenario and no reference image', () => {
  const run = judge({ 'project/app/index.html': '<h1>Hello, teacher</h1>\n' })
  assert.equal(run.status, 2, run.stdout + run.stderr)
  assert.match(run.stdout + run.stderr, /project\/app\/index\.html/)
})

test('@storyboard-warning stays quiet when the change brings a scenario', () => {
  const run = judge({
    'project/app/index.html': '<h1>Hello, teacher</h1>\n',
    'project/tests/e2e/features/home.feature': 'Feature: Home\n  Scenario: The teacher is greeted\n'
  })
  assert.equal(run.status, 0, run.stdout + run.stderr)
})

test('@storyboard-warning stays quiet when the change brings a reference image', () => {
  const run = judge({
    'project/app/index.html': '<h1>Hello, teacher</h1>\n',
    'project/tests/e2e/screenshots/base/home/hello.webp': 'RIFF....WEBPVP8L2'
  })
  assert.equal(run.status, 0, run.stdout + run.stderr)
})

test('@storyboard-warning stays quiet when nothing under project/ changes', () => {
  const run = judge({ 'README.md': '# Project\n' }, 'docs: add a readme')
  assert.equal(run.status, 0, run.stdout + run.stderr)
})

test('@storyboard-warning stays quiet when only Markdown changes under project/', () => {
  const run = judge({ 'project/app/README.md': '# App\n' }, 'docs: explain the app')
  assert.equal(run.status, 0, run.stdout + run.stderr)
})

test('@storyboard-warning warns with exit code 2, never a red exit, when the diff cannot be computed', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'storyboard-warning-'))
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repo })
  commit(repo, { 'project/app/index.html': '<h1>Hello</h1>\n' }, 'chore: start')
  const run = spawnSync('bash', [GUARD], { cwd: repo, env: { ...process.env, BASE: 'no-such-commit' }, encoding: 'utf8' })
  assert.equal(run.status, 2, run.stdout + run.stderr)
})
