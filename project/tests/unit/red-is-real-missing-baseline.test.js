/**
 * A screen compared with a reference image that does not exist yet fails
 * whatever the code draws: "No baseline image found" proves nothing, so the
 * red-is-real gate must refuse it like any other environment failure. A real
 * failed check, a picture that differs included, stays a proof.
 *
 *   node --test project/tests/unit/red-is-real-missing-baseline.test.js
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const REPO = process.env.REPO || (fs.existsSync('/workspace/.config/devsecops/scripts/check-red-is-real.sh') ? '/workspace' : path.resolve(__dirname, '../../..'))
const GATE = path.join(REPO, '.config', 'devsecops', 'scripts', 'check-red-is-real.sh')

function gate (message) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'red-is-real-'))
  try {
    fs.writeFileSync(path.join(dir, 'results-1.xml'),
      `<testsuites><testsuite name="e2e"><testcase name="sign in @login"><failure message="${message}"/></testcase></testsuite></testsuites>\n`)
    const run = spawnSync('bash', [GATE, '@login'], { env: { ...process.env, REPORT_DIR: dir }, encoding: 'utf8' })
    return { status: run.status, output: run.stdout + run.stderr }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

// codeceptjs-storyboard 3.6.0 runs to the last sentence, then fails once with
// every picture that differs or has no reference yet.
const pictures = (count, list) => `${count}, every sentence ran&#10;  storyboard frame   : ${list}&#10;  pixel diff         : none, no pixels were compared`

test('@red-is-real-missing-baseline refuses a missing reference image as a proof', () => {
  for (const message of [
    'No baseline image found for: login/home',
    pictures('1 picture differs from its baseline or has none yet', 'login/home.webp (step 2, no baseline yet)'),
    pictures('2 pictures differ from their baseline or have none yet', 'login/home.webp (step 1, no baseline yet), login/menu.webp (step 2, no baseline yet)')
  ]) {
    const { status, output } = gate(message)
    assert.equal(status, 1, output)
    assert.match(output, /stopped before its own check/)
  }
})

test('@red-is-real-missing-baseline still accepts a failed check and a picture that differs', () => {
  for (const message of [
    'expected web application to include &quot;Welcome&quot;',
    'Visual mismatch for login/home: 4.2% differs',
    pictures('2 pictures differ from their baseline or have none yet', 'login/home.webp (step 1, 4.2% different), login/menu.webp (step 2, no baseline yet)'),
    pictures('1 picture differs from its baseline or has none yet', 'login/home.webp (step 1, not the same size)')
  ]) {
    const { status, output } = gate(message)
    assert.equal(status, 0, output)
  }
})
