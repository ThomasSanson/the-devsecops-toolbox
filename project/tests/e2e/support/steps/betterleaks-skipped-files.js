/* global inject Given When Then After */
/**
 * @betterleaks-skipped-files: both secret scans of a project leave images,
 * office files and lock files alone, and still block its own code.
 *
 * Two betterleaks read .config/betterleaks/config.toml: the one MegaLinter
 * ships, version 1.7, and the one of `task betterleaks:scan-full`, version 2.
 * In 1.7 the prefilter of that file replaces the list betterleaks skips on its
 * own; in 2 the two add up, but the list lost the office files (issue #430).
 * The cards are the real `task megalinter`, with betterleaks alone, and the
 * real full scan, on the same made-up password in four files.
 */
const assert = require('assert/strict')
const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')
const { renderProject } = require('../helpers/copierRender')
const { openLocalTerminal } = require('../helpers/localTerminal')
const { terminalCard } = require('../terminal/capture')
const { storyboardStep } = require('../../../../../.config/codeceptjs/storyboard')

const { I } = inject()

const TAG = '@betterleaks-skipped-files'
// Fixed path: the prompt prints it on every card.
const PROJECT = '/tmp/e2e-betterleaks-skipped-files'
const CONFIG = '.config/megalinter/config.yml'
const REPORT = 'megalinter-reports/megalinter-report.sarif'
// Built from pieces, so this file holds no such line.
const SECRET = ['Zt7k', 'Q2mV', '9pL4', 'xR8w'].join('')
const OWN_FILE = 'src/mailer.php'
const SKIPPED = {
  'docs/guide.pdf': `password = "${SECRET}"\n`,
  'docs/logo.svg': `<svg><desc>password = "${SECRET}"</desc></svg>\n`,
  'src/package-lock.json': `{ "password": "${SECRET}" }\n`
}
const FILES = { [OWN_FILE]: `<?php\n$password = "${SECRET}";\n`, ...SKIPPED }
// Betterleaks alone, and nothing that reaches the network or prints advice.
const BETTERLEAKS_ONLY = [
  'ENABLE_LINTERS: [REPOSITORY_BETTERLEAKS]',
  'PRE_COMMANDS: []',
  'POST_COMMANDS: []',
  'FLAVOR_SUGGESTIONS: false'
]
const LIST_FILES = 'grep -rl password docs src | sort'
// The card reads the findings back from the report the same run wrote.
const MEGALINTER = `task megalinter > /dev/null 2>&1; echo "exit code $?"; jq -r '.runs[].results[] | .locations[0].physicalLocation.artifactLocation.uri' ${REPORT}`
const FULL_SCAN = "task betterleaks:scan-full 2>&1 | grep -oE 'path [.]+ .*|leaks found: [0-9]+'"
const CONTAINER = `e2e-betterleaks-skipped-files-${process.pid}`

let closeTerminal = null

After((test) => {
  if (!(test && test.tags && test.tags.includes(TAG))) return
  if (closeTerminal) closeTerminal()
  closeTerminal = null
  execSync(`docker rm -f ${CONTAINER} >/dev/null 2>&1 || true`)
  fs.rmSync(PROJECT, { recursive: true, force: true })
})

// The scan names the password's own file, and none of the three others.
function assertOwnFileOnly (scan, screen) {
  assert.ok(screen.includes(OWN_FILE), `${scan} must name ${OWN_FILE}:\n${screen}`)
  const read = Object.keys(SKIPPED).filter(file => screen.includes(file))
  assert.deepEqual(read, [], `${scan} must skip images, office files and lock files:\n${screen}`)
}

storyboardStep(Given, 'a generated project holds the same made-up password in its own code, a logo, a PDF guide and a lock file', async () => {
  fs.rmSync(PROJECT, { recursive: true, force: true })
  renderProject({}, { dst: PROJECT })
  for (const [file, content] of Object.entries(FILES)) {
    fs.mkdirSync(path.join(PROJECT, path.dirname(file)), { recursive: true })
    fs.writeFileSync(path.join(PROJECT, file), content)
  }
  fs.appendFileSync(path.join(PROJECT, CONFIG), `\n${BETTERLEAKS_ONLY.join('\n')}\n`)
  execSync('git init --quiet --initial-branch=main && git add -A && git -c user.email=e2e@test.local -c user.name=E2E commit --quiet --no-verify -m "feat: send the mails"', { cwd: PROJECT })
  // Off camera: a cold machine pulls the scanner's image first.
  const version = fs.readFileSync(path.join(PROJECT, '.config/betterleaks/version'), 'utf8').trim()
  execSync(`docker pull --quiet ghcr.io/betterleaks/betterleaks:v${version}`, { stdio: 'pipe' })

  const env = { ...process.env, TASK_MEGALINTER_CONTAINER_NAME: CONTAINER }
  delete env.TASK_E2E_UPDATE_BASELINES
  closeTerminal = await openLocalTerminal(I, { cwd: PROJECT, env, port: 7723, height: 900 })
  const screen = await terminalCard(I, 'skipped-files-planted', LIST_FILES)
  for (const file of Object.keys(FILES)) assert.ok(screen.includes(file), `${file} must hold the password:\n${screen}`)
})

storyboardStep(When, "the developer runs MegaLinter's secret scan, it blocks the password in the project's own code only", async () => {
  const screen = await terminalCard(I, 'skipped-files-megalinter', MEGALINTER)
  assertOwnFileOnly("MegaLinter's secret scan", screen)
  assert.ok(!screen.includes('exit code 0'), `The finding must fail the run:\n${screen}`)
})

storyboardStep(Then, 'the full secret scan blocks the same file only', async () => {
  const screen = await terminalCard(I, 'skipped-files-full-scan', FULL_SCAN)
  assertOwnFileOnly('The full secret scan', screen)
  assert.ok(/leaks found: 1\b/.test(screen), `The full scan must find one leak:\n${screen}`)
})
