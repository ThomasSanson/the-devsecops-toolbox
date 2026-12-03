/* global inject Given When Then After */
/**
 * Storyboard for @browser-cleanup (features/02-daily-work/browser-cleanup.feature).
 *
 * codeceptjs:docker starts the browser container with `up -d --wait`. It must
 * stop it when the task ends, on a failed run too, so that `task test` leaves
 * no container running. Proven in a real terminal on a fresh render of the
 * working-branch template, with an Alpine stand-in for the browser container
 * whose codeceptjs command reports one failed scenario.
 */
const assert = require('assert/strict')
const fs = require('fs')
const path = require('path')
const { execSync, spawnSync } = require('child_process')
const { renderProject } = require('../helpers/copierRender')
const { openLocalTerminal } = require('../helpers/localTerminal')
const { terminalCard } = require('../terminal/capture')
const { storyboardStep } = require('../../../../../.config/codeceptjs/storyboard')

const { I } = inject()

// Fixed path: its basename is the project's name, and the prompt shows it.
const PROJECT = '/tmp/acme-browser'
const COMPOSE_PROJECT = 'acme-browser'
const STAND_IN = 'project/tests/browser/docker-compose.yml'
const IMAGE = 'alpine:3.20'
const COMPOSE = `docker compose --progress quiet -p ${COMPOSE_PROJECT} -f ${STAND_IN}`
const RUN = `task -x codeceptjs:docker TASK_CODECEPTJS_COMPOSE_COMMAND="${COMPOSE}" TASK_CODECEPTJS_TESTS_PATH_HOST=project/tests/browser`
const RUNNING = `docker ps -q --filter label=com.docker.compose.project=${COMPOSE_PROJECT}`
const STAND_IN_COMPOSE = `services:
  codeceptjs:
    image: ${IMAGE}
    command:
      - sh
      - -c
      - |
        printf '%s\\n' '#!/bin/sh' 'echo "1 scenario failed"' 'exit 1' > /usr/local/bin/codeceptjs
        chmod +x /usr/local/bin/codeceptjs
        exec sleep infinity
    healthcheck:
      test: ["CMD", "test", "-x", "/usr/local/bin/codeceptjs"]
      interval: 1s
      retries: 30
`

let run = null

After(() => {
  if (!run) return
  if (run.closeTerminal) run.closeTerminal()
  try { execSync(`${COMPOSE} down -v`, { cwd: PROJECT, stdio: 'ignore' }) } catch (_) {}
  for (const leftover of [PROJECT, `${PROJECT}.gitconfig`]) fs.rmSync(leftover, { recursive: true, force: true })
  run = null
})

// docker compose cp reports the size it copied, which moves with the
// rendered template.
const SIZE_MASKS = [[/Successfully copied [0-9.]+[kMG]?B/g, 'Successfully copied <size>']]

const card = (frame, line, mask = []) => terminalCard(I, frame, line, { mask })
const sh = (cmd) => spawnSync('bash', ['-c', cmd], { cwd: PROJECT, env: run.env, encoding: 'utf8' })

storyboardStep(Given, 'a project whose browser container reports one failed scenario', async () => {
  fs.rmSync(PROJECT, { recursive: true, force: true })
  renderProject({}, { dst: PROJECT })
  const gitConfig = `${PROJECT}.gitconfig`
  fs.writeFileSync(gitConfig, '[safe]\n\tdirectory = *\n[user]\n\temail = e2e@test.local\n\tname = e2e\n[init]\n\tdefaultBranch = main\n')
  run = { env: { ...process.env, GIT_CONFIG_GLOBAL: gitConfig } }
  for (const name of ['TASK_E2E_UPDATE_BASELINES', 'TASK_CODECEPTJS_GREP', 'TASK_CODECEPTJS_FEATURES', 'CI']) delete run.env[name]
  fs.mkdirSync(path.join(PROJECT, path.dirname(STAND_IN)), { recursive: true })
  fs.writeFileSync(path.join(PROJECT, STAND_IN), STAND_IN_COMPOSE)
  // Off camera: the image is pulled once, so no download shows on the cards.
  execSync(`docker pull -q ${IMAGE}`, { stdio: 'ignore' })

  run.closeTerminal = await openLocalTerminal(I, { cwd: PROJECT, env: run.env, port: 7720, height: 800 })
  const screen = await card('stand-in-browser-container', `cat ${STAND_IN}`)
  assert.ok(screen.includes('echo "1 scenario failed"'), `Expected the stand-in's codeceptjs command on screen:\n${screen}`)
  // Twin: the stand-in compose file is the one on disk.
  assert.equal(fs.readFileSync(path.join(PROJECT, STAND_IN), 'utf8'), STAND_IN_COMPOSE)
})

storyboardStep(When, 'the tests run through codeceptjs:docker and fail', async () => {
  const screen = await card('run-fails', `${RUN}; echo "exit code: $?"`, SIZE_MASKS)
  for (const said of ['1 scenario failed', 'exit code: 1']) {
    assert.ok(screen.includes(said), `Expected "${said}" on screen:\n${screen}`)
  }
  // Twin: the same run, off camera, fails on the stand-in's scenario.
  const again = sh(RUN)
  assert.equal(again.status, 1, `Expected the run to fail with exit code 1:\n${again.stdout}${again.stderr}`)
  assert.match(again.stdout, /^1 scenario failed$/m)
})

storyboardStep(Then, 'no container of the run is left running', async () => {
  const screen = await card('nothing-left-running', `echo "running: $(${RUNNING} | wc -l)"`)
  assert.ok(screen.includes('running: 0'), `Expected no running container on screen:\n${screen}`)
  // Twin: Docker lists no running container for the compose project.
  assert.equal(sh(RUNNING).stdout.trim(), '', 'The browser container must be stopped once the task ends')
})
