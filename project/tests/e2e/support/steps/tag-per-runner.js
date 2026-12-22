/* global inject Given When Then After */
/**
 * Storyboard for @tag-per-runner (features/02-daily-work/tag-per-runner.feature).
 *
 * `task test -- --grep "@tag"` hands one filter to every runner of the run.
 * Each of the toolbox's runners translates it into its own words, and a runner
 * with no test for the tag starts nothing. Proven in a real terminal on a
 * fresh render of the working-branch template, whose project:test runs
 * codeceptjs:docker and pytest:run.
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
const PROJECT = '/tmp/acme-tags'
const TASKFILE = 'project/Taskfile.yml'
const PYTEST_TEST = 'project/tests/pytest/test_dates.py'
const FEATURE = 'project/tests/e2e/features/home.feature'
const JUNIT = 'project/tests/pytest/_output/junit'
const TAG = '@date-figee'
// pytest itself, pinned, through the uv the test image already holds.
const PYTEST = 'uvx -q --python 3.14 --from pytest==9.2.0 pytest'

// project:test runs the toolbox's two runners instead of the starter's TDD
// task, the way a project that tests with both wires them.
const STARTER_STEP = '      - task: test:tdd\n'
const RUNNERS_STEP = `      - task: codeceptjs:docker
        vars:
          TASK_CODECEPTJS_TESTS_PATH_HOST: project/tests/e2e
      - task: pytest:run
        vars:
          TASK_PYTEST_COMMAND: ${PYTEST} -q -p no:cacheprovider
          TASK_PYTEST_TESTS_PATH: project/tests/pytest
`

const PYTEST_BODY = `def frozen_date():
    return ""


def test_date_figee():
    assert frozen_date() == "2026-12-03"
`

const FEATURE_BODY = `Feature: The home page
  @home
  Scenario: it welcomes the visitor
    Then the home page welcomes the visitor
`

const RUN = `task test -- --grep "${TAG}"`

// The last three cards: an Alpine stand-in for the browser container prints
// each word its codeceptjs receives, one per line. First, a regular expression
// instead of a tag, the way a team splits its suite in lots.
const STAND_IN = 'project/tests/browser/docker-compose.yml'
const IMAGE = 'alpine:3.20'
const COMPOSE = `docker compose -p acme-tags -f ${STAND_IN}`
const REGEX = String.raw`^(?![\s\S]*\s@slow(?=\s|$))`
const REGEX_RUN = `task codeceptjs:docker TASK_CODECEPTJS_COMPOSE_COMMAND="${COMPOSE}" TASK_CODECEPTJS_TESTS_PATH_HOST=project/tests/e2e -- --shard 2/3 --grep '${REGEX}'`
// Then a tag, in a project whose compose command moves to project/ first: the
// tests folder is given from there. Last, the same command with that folder
// misspelled.
const HOME = '@home'
const cdRun = folder => `task codeceptjs:docker TASK_CODECEPTJS_COMPOSE_COMMAND="cd project && docker compose -p acme-tags -f tests/browser/docker-compose.yml" TASK_CODECEPTJS_TESTS_PATH_HOST=${folder} -- --grep "${HOME}"`
const CD_RUN = cdRun('tests/e2e')
const MISSING_RUN = cdRun('tests/e2')
// -o, not ^: a line Task prints with no newline must not hide the first word.
const GOT = "grep -o 'codeceptjs got: .*'"
const STAND_IN_COMPOSE = String.raw`services:
  codeceptjs:
    image: ${IMAGE}
    command:
      - sh
      - -c
      - |
        printf '%s\n' '#!/bin/sh' 'printf "codeceptjs got: %s\n" "$$@"' > /usr/local/bin/codeceptjs
        chmod +x /usr/local/bin/codeceptjs
        exec sleep infinity
    healthcheck:
      test: ["CMD", "test", "-x", "/usr/local/bin/codeceptjs"]
      interval: 1s
      retries: 30
`
const GATE = `task devsecops:test:check:red-is-real REPORT_DIR=${JUNIT} -- ${TAG}`

let run = null

After(() => {
  if (!run) return
  if (run.closeTerminal) run.closeTerminal()
  if (fs.existsSync(path.join(PROJECT, STAND_IN))) {
    try { execSync(`${COMPOSE} down -v`, { cwd: PROJECT, stdio: 'ignore' }) } catch (_) {}
  }
  for (const leftover of [PROJECT, `${PROJECT}.gitconfig`]) fs.rmSync(leftover, { recursive: true, force: true })
  run = null
})

// pytest and Task print how long the run took.
const DURATION_MASKS = [[/\bin [0-9.]+m?s\b/g, 'in <duration>']]

const card = (frame, line, mask = []) => terminalCard(I, frame, line, { mask })
const sh = (cmd) => spawnSync('bash', ['-c', cmd], { cwd: PROJECT, env: run.env, encoding: 'utf8' })

storyboardStep(Given, 'a project tests with CodeceptJS and pytest, and its Python test for the tag @date-figee cannot pass yet', async () => {
  fs.rmSync(PROJECT, { recursive: true, force: true })
  renderProject({}, { dst: PROJECT })
  const gitConfig = `${PROJECT}.gitconfig`
  fs.writeFileSync(gitConfig, '[safe]\n\tdirectory = *\n[user]\n\temail = e2e@test.local\n\tname = e2e\n[init]\n\tdefaultBranch = main\n')
  run = { env: { ...process.env, GIT_CONFIG_GLOBAL: gitConfig } }
  for (const name of ['TASK_E2E_UPDATE_BASELINES', 'TASK_CODECEPTJS_GREP', 'TASK_CODECEPTJS_FEATURES', 'CI', 'REPORT_DIR']) delete run.env[name]
  execSync('git init -q && git add -A && git commit -qm "the generated project"', { cwd: PROJECT, env: run.env })

  const taskfile = fs.readFileSync(path.join(PROJECT, TASKFILE), 'utf8')
  assert.equal(taskfile.split(STARTER_STEP).length, 2, `${TASKFILE} must hold the starter's TDD step once`)
  fs.writeFileSync(path.join(PROJECT, TASKFILE), taskfile.replace(STARTER_STEP, RUNNERS_STEP))
  for (const [file, body] of [[PYTEST_TEST, PYTEST_BODY], [FEATURE, FEATURE_BODY]]) {
    fs.mkdirSync(path.join(PROJECT, path.dirname(file)), { recursive: true })
    fs.writeFileSync(path.join(PROJECT, file), body)
  }
  // Off camera: pytest is fetched once, so no download shows on the cards.
  execSync(`${PYTEST} --version`, { cwd: PROJECT, env: run.env, stdio: 'ignore' })

  run.closeTerminal = await openLocalTerminal(I, { cwd: PROJECT, env: run.env, port: 7722, height: 900 })
  const screen = await card('two-runners-one-python-test', `git diff ${TASKFILE}; cat ${PYTEST_TEST}`)
  for (const said of ['+      - task: codeceptjs:docker', '+      - task: pytest:run', 'def test_date_figee():']) {
    assert.ok(screen.includes(said), `Expected "${said}" on screen:\n${screen}`)
  }
  // Twin: the runners are wired, and no scenario carries the tag.
  assert.ok(fs.readFileSync(path.join(PROJECT, TASKFILE), 'utf8').includes(RUNNERS_STEP))
  assert.ok(!fs.readFileSync(path.join(PROJECT, FEATURE), 'utf8').includes(TAG))
})

storyboardStep(When, 'the developer runs the tests of the tag @date-figee', async () => {
  // The test phase prints its checks first: the card keeps the runners' part,
  // and PIPESTATUS keeps the exit code of task, not of tail.
  const screen = await card('one-tag-one-test', `${RUN} 2>&1 | tail -n 24; echo "exit code \${PIPESTATUS[0]}"`, DURATION_MASKS)
  for (const said of [`CodeceptJS: no scenario tagged ${TAG} under project/tests/e2e, nothing to run.`, '1 failed', 'exit code 201']) {
    assert.ok(screen.includes(said), `Expected "${said}" on screen:\n${screen}`)
  }
  // Twin: the same run, off camera, fails, and its report holds that one test.
  const again = sh(RUN)
  assert.equal(again.status, 201, `Expected the run to fail with Task's exit code 201:\n${again.stdout}${again.stderr}`)
  const xml = fs.readFileSync(path.join(PROJECT, JUNIT, 'results-1.xml'), 'utf8')
  const tests = [...xml.matchAll(/<testcase [^>]*name="([^"]+)"/g)].map(m => m[1])
  assert.deepEqual(tests, ['test_date_figee'], `Only the tagged test may run:\n${xml}`)
  assert.ok(xml.includes('<failure'), `The report must hold the failure:\n${xml}`)
})

storyboardStep(Then, 'only that Python test ran, and the toolbox proves its failure is real', async () => {
  const screen = await card('python-red-is-real', GATE)
  for (const said of ['The failure is real: the scenario ran and failed on its own check.', 'test_date_figee']) {
    assert.ok(screen.includes(said), `Expected "${said}" on screen:\n${screen}`)
  }
  // Twin: the check exits 0.
  const gate = sh(GATE)
  assert.equal(gate.status, 0, `Expected the check to accept the failure:\n${gate.stdout}${gate.stderr}`)
  // pytest writes its colours into the report, as #x1B[...m: the developer
  // reads the check, not the colour codes.
  assert.ok(!/#x1B/i.test(gate.stdout), `Expected the check without colour codes:\n${gate.stdout}`)
})

storyboardStep(Then, 'a regular expression after --grep reaches CodeceptJS unchanged, with every other word', async () => {
  // Off camera: the stand-in is written and its image pulled once, so no
  // download shows on the card.
  fs.mkdirSync(path.join(PROJECT, path.dirname(STAND_IN)), { recursive: true })
  fs.writeFileSync(path.join(PROJECT, STAND_IN), STAND_IN_COMPOSE)
  execSync(`docker pull -q ${IMAGE}`, { stdio: 'ignore' })

  // Every word, as codeceptjs:docker hands it to codeceptjs run.
  const words = ['run', '--config', '.config/codeceptjs/codecept.conf.sample.js', '--shard', '2/3', '--grep', REGEX]
  const screen = await card('regex-reaches-codeceptjs', `${REGEX_RUN} 2>&1 | ${GOT}; echo "exit code \${PIPESTATUS[0]}"`)
  for (const said of [...words.map(word => `codeceptjs got: ${word}`), 'exit code 0']) {
    assert.ok(screen.includes(said), `Expected "${said}" on screen:\n${screen}`)
  }
  assert.ok(!screen.includes('nothing to run'), `CodeceptJS must run, not skip:\n${screen}`)
  // Twin: the same run, off camera, hands codeceptjs exactly these words.
  const again = sh(`${REGEX_RUN} 2>&1`)
  assert.equal(again.status, 0, `Expected the run to pass:\n${again.stdout}${again.stderr}`)
  const got = [...again.stdout.matchAll(/codeceptjs got: (.*)/g)].map(m => m[1])
  assert.deepEqual(got, words, `codeceptjs must receive every word unchanged:\n${again.stdout}`)
})

storyboardStep(Then, 'a compose command that starts with cd project runs the scenario its tag names', async () => {
  const words = ['run', '--config', '.config/codeceptjs/codecept.conf.sample.js', '--grep', HOME]
  const screen = await card('tag-found-after-cd-project', `${CD_RUN} 2>&1 | ${GOT}; echo "exit code \${PIPESTATUS[0]}"`)
  for (const said of [...words.map(word => `codeceptjs got: ${word}`), 'exit code 0']) {
    assert.ok(screen.includes(said), `Expected "${said}" on screen:\n${screen}`)
  }
  // Twin: the same run, off camera, hands codeceptjs the tag, and skips nothing.
  const again = sh(`${CD_RUN} 2>&1`)
  assert.equal(again.status, 0, `Expected the run to pass:\n${again.stdout}${again.stderr}`)
  const got = [...again.stdout.matchAll(/codeceptjs got: (.*)/g)].map(m => m[1])
  assert.deepEqual(got, words, `codeceptjs must receive the tag:\n${again.stdout}`)
  assert.ok(!again.stdout.includes('nothing to run'), `CodeceptJS must run, not skip:\n${again.stdout}`)
})

storyboardStep(Then, 'a tests folder that does not exist stops the task with an error', async () => {
  const screen = await card('missing-tests-folder', `${MISSING_RUN}; echo "exit code $?"`)
  for (const said of ['No tests folder at project/tests/e2:', 'exit code 1']) {
    assert.ok(screen.includes(said), `Expected "${said}" on screen:\n${screen}`)
  }
  // Twin: the same run, off camera, fails and starts no container.
  const again = sh(`${MISSING_RUN} 2>&1`)
  assert.equal(again.status, 1, `Expected the run to stop with exit code 1:\n${again.stdout}${again.stderr}`)
  assert.ok(!/docker compose .* up -d/.test(again.stdout.replace(/^task: Command .*$/m, '')), `Nothing may start:\n${again.stdout}`)
})
