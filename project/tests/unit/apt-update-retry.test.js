/**
 * The build of the two test images runs apt-get update. On 15/12/2026, three
 * test jobs failed there because one of Ubuntu's package servers was in the
 * middle of an update: "File has unexpected size" (issue #405). apt's own
 * Acquire::Retries does not cover that error, so .config/apt/update.sh runs the
 * command again, five times at most.
 *
 * These tests run the real script and the real apt-get against a local server
 * that sends a package list of the wrong size. Run in the suite's container,
 * where /workspace holds the repository:
 *
 *   node --test project/tests/unit/apt-update-retry.test.js
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFile } = require('child_process')
const { aptEnvironment, startPackageServer } = require('../e2e/support/helpers/packageServer')

const REPO = fs.existsSync('/workspace/project/ubuntu/Dockerfile') ? '/workspace' : path.resolve(__dirname, '../../..')
const IMAGES = ['.config/codeceptjs/Dockerfile', 'project/ubuntu/Dockerfile']

function run (cmd, args, env) {
  return new Promise(resolve => {
    execFile(cmd, args, { env: { ...process.env, ...env }, timeout: 60000 }, (error, stdout, stderr) => {
      resolve({ code: error ? error.code : 0, out: `${stdout}${stderr}` })
    })
  })
}

async function update (wrongAnswers, check) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apt-update-retry-'))
  const server = await startPackageServer({ wrongAnswers })
  const env = { ...aptEnvironment(dir, server.port), APT_UPDATE_PAUSE: '0', LC_ALL: 'C' }
  try {
    const result = await run('sh', [path.join(REPO, '.config/apt/update.sh')], env)
    await check({ ...result, downloads: server.downloads(), env })
  } finally {
    server.stop()
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

test('@apt-update-retry a package list of the wrong size once passes on the second try', async () => {
  await update(1, async ({ code, out, downloads, env }) => {
    assert.equal(code, 0, `The second try must pass:\n${out}`)
    assert.match(out, /File has unexpected size/, 'The first try must fail the way it did in CI')
    assert.match(out, /attempt 1\/5 failed with exit code 100/)
    assert.doesNotMatch(out, /attempt 2\/5/)
    assert.equal(downloads, 2)
    const policy = await run('apt-cache', ['policy', 'hello'], env)
    assert.match(policy.out, /Candidate: 1\.0/, 'apt must know the package of the second list')
  })
})

test('@apt-update-retry a package list that keeps the wrong size fails the build after five tries, one log line each', async () => {
  await update(Infinity, async ({ code, out, downloads }) => {
    assert.equal(code, 100, `apt's exit code must reach the build:\n${out}`)
    assert.equal(downloads, 5, `Five tries, no more:\n${out}`)
    for (const attempt of [1, 2, 3, 4, 5]) {
      assert.match(out, new RegExp(`attempt ${attempt}/5 failed`), `Try ${attempt} must leave a log line:\n${out}`)
    }
  })
})

for (const image of IMAGES) {
  test(`@apt-update-retry ${image} updates apt through the script`, () => {
    const lines = fs.readFileSync(path.join(REPO, image), 'utf8').split('\n').filter(line => !line.startsWith('#'))
    assert.deepEqual(lines.filter(line => line.includes('apt-get update')), [], 'A bare apt-get update has a single try')
    assert.ok(lines.some(line => line.startsWith('COPY .config/apt/update.sh ')), 'The image must receive the script')
  })
}
