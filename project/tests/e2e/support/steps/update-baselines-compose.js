/* global inject Given When Then After */
/**
 * Storyboard for @update-baselines-compose
 * (features/02-daily-work/update-baselines-compose.feature).
 *
 * The sample compose of CodeceptJS must pass TASK_E2E_UPDATE_BASELINES and CI
 * to the codeceptjs service, or `TASK_E2E_UPDATE_BASELINES=1 task
 * project:test:e2e` regenerates nothing in a generated project. Proven in a
 * real terminal on a fresh render of the working-branch template: Docker
 * Compose resolves the environment of the service.
 */
const assert = require('assert/strict')
const fs = require('fs')
const { execSync, spawnSync } = require('child_process')
const { renderProject } = require('../helpers/copierRender')
const { openLocalTerminal } = require('../helpers/localTerminal')
const { terminalCard } = require('../terminal/capture')
const { storyboardStep } = require('../../../../../.config/codeceptjs/storyboard')

const { I } = inject()

// Fixed path: its basename is the project's name, and the prompt shows it.
const PROJECT = '/tmp/acme-baselines'
const SAMPLE = '.config/codeceptjs/docker-compose.sample.yml'
const CONFIG = `docker compose -f ${SAMPLE} --profile test config`
const SHOW = 'grep -E "TASK_E2E_UPDATE_BASELINES|CI:"'

let run = null

After(() => {
  if (!run) return
  if (run.closeTerminal) run.closeTerminal()
  for (const leftover of [PROJECT, `${PROJECT}.gitconfig`]) fs.rmSync(leftover, { recursive: true, force: true })
  run = null
})

const card = (frame, line) => terminalCard(I, frame, line)
const resolved = (env) => spawnSync('bash', ['-c', `${CONFIG} | ${SHOW}`], { cwd: PROJECT, env, encoding: 'utf8' }).stdout

storyboardStep(Given, 'a project with the sample CodeceptJS compose', async () => {
  fs.rmSync(PROJECT, { recursive: true, force: true })
  renderProject({}, { dst: PROJECT })
  const gitConfig = `${PROJECT}.gitconfig`
  fs.writeFileSync(gitConfig, '[safe]\n\tdirectory = *\n[user]\n\temail = e2e@test.local\n\tname = e2e\n[init]\n\tdefaultBranch = main\n')
  const env = { ...process.env, GIT_CONFIG_GLOBAL: gitConfig }
  for (const name of ['TASK_E2E_UPDATE_BASELINES', 'TASK_CODECEPTJS_GREP', 'TASK_CODECEPTJS_FEATURES', 'CI']) delete env[name]
  run = { env }

  run.closeTerminal = await openLocalTerminal(I, { cwd: PROJECT, env, port: 7721, height: 600 })
  const screen = await card('sample-environment', 'grep -n "TASK_E2E_UPDATE_BASELINES\\|CI=" .config/codeceptjs/docker-compose.sample.yml')
  assert.ok(screen.includes('TASK_E2E_UPDATE_BASELINES=${TASK_E2E_UPDATE_BASELINES:-}'), `Expected the forwarded update mode on screen:\n${screen}`)
  // Twin: the sample file on disk forwards both variables.
  const sample = fs.readFileSync(`${PROJECT}/${SAMPLE}`, 'utf8')
  assert.match(sample, /- TASK_E2E_UPDATE_BASELINES=\$\{TASK_E2E_UPDATE_BASELINES:-\}/)
  assert.match(sample, /- CI=\$\{CI:-\}/)
})

storyboardStep(When, 'the update mode is set outside CI', async () => {
  const screen = await card('mode-on', `TASK_E2E_UPDATE_BASELINES=1 ${CONFIG} | ${SHOW}`)
  assert.match(screen, /TASK_E2E_UPDATE_BASELINES: "1"/, `Expected the update mode on screen:\n${screen}`)
  // Twin: the same resolution, off camera.
  assert.match(resolved({ ...run.env, TASK_E2E_UPDATE_BASELINES: '1' }), /TASK_E2E_UPDATE_BASELINES: "1"/)
})

storyboardStep(Then, 'the test container receives no update mode by default', async () => {
  const screen = await card('mode-off', `${CONFIG} | ${SHOW}`)
  assert.match(screen, /TASK_E2E_UPDATE_BASELINES: ""/, `Expected an empty update mode on screen:\n${screen}`)
  // Twin: the same resolution, off camera.
  assert.match(resolved(run.env), /TASK_E2E_UPDATE_BASELINES: ""/)
})
