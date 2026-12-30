/* global inject Given When Then After */
// cspell:ignore greting pgrep
/**
 * Storyboards of features/02-daily-work/tdd-cycle.feature and
 * tdd-cycle-reports.feature: the toolbox checks the proof its method asks for,
 * on a throwaway copy of the framework, with the framework's own engine,
 * configuration and JUnit reporter.
 *
 * Every terminal card is a real ttyd terminal opened in THIS container (see
 * helpers/localTerminal.js): the nested engine and the local gates live here,
 * and nowhere else. One line is typed on camera, and the whole screen it leaves
 * is the card. The wrapping `task project:test:e2e` cannot run here (it drives
 * this very container), so the cards type the line it ends on, read from its
 * own preview (frameworkCopy.engineCommand).
 *
 * ONE Gherkin sentence = ONE card = ONE pixel baseline, asserted inside the step
 * (tolerance: 0); every card is twinned with a check of the same fact (report on
 * disk, exit code, verdict text).
 */
const assert = require('assert/strict')
const fs = require('fs')
const path = require('path')
const { execSync, execFileSync, spawnSync } = require('child_process')
const { copyFrameworkWithEngine, engineCommand, toolboxRepository } = require('../helpers/frameworkCopy')
const { renderProject } = require('../helpers/copierRender')
const { stripAnsiEscapeSequences } = require('../helpers/docker')
const { ENGINE_MASKS, openLocalTerminal } = require('../helpers/localTerminal')
const { terminalCard } = require('../terminal/capture')
const { storyboardStep } = require('../../../../../.config/codeceptjs/storyboard')

const { I } = inject()

// A terminal card with the engine's volatile fields masked; returns the screen
// text for the twin.
const card = (frame, line, mask = []) => terminalCard(I, frame, line, { mask: [...ENGINE_MASKS, ...mask] })

// The suite's own switches must not reach a nested run: a nested engine that
// inherits TASK_E2E_UPDATE_BASELINES=1 rewrites its references instead of
// comparing them.
function nestedEnv (extra = {}) {
  const env = { ...process.env, ...extra }
  for (const name of ['TASK_E2E_UPDATE_BASELINES', 'TASK_E2E_TIMEOUT', 'TASK_CODECEPTJS_GREP', 'TASK_CODECEPTJS_FEATURES', 'CI']) delete env[name]
  return env
}

// The runs these stories start load the copy's step files, this one among them,
// so an unguarded hook would fire inside the nested run and delete the very
// fixture that run is using. Every hook here answers to its own scenario only.
const owns = (test, tag) => Boolean(test && test.tags && test.tags.includes(tag))

// ===========================================================================
// @tdd-cycle: a crash is not a proof, a real failure is, and only the latest
// run counts.
// ===========================================================================

// Fixed path, not a mkdtemp: it appears verbatim in the error the engine prints
// (the require stack) and in the prompt.
const FIXTURE = '/tmp/e2e-tdd-cycle'
const TAG = '@greeting'
const TYPO = '@greting'
const FEATURE = 'project/tests/e2e/features/02-daily-work/greeting.feature'
const STEPS = 'project/tests/e2e/support/steps/greeting.js'
const HELPER = 'project/tests/e2e/support/helpers/greeting.js'
const CONFIG = 'project/tests/e2e/codecept.conf.js'
const JUNIT_DIR = 'project/tests/e2e/_output/junit'
const GATE = `task devsecops:test:check:red-is-real -- ${TAG}`
const VERIFY = 'task devsecops:test:verify'
// The guard alone, on the working tree. Not `verify`: if the guard let a cheat
// through, verify would go on to start the whole suite inside this container.
const GUARD = 'task devsecops:test:check:no-cheat BASE=HEAD'

// Blob ids and the line where the configuration's hunk starts move with any
// unrelated edit of those files; what the diff says does not.
const DIFF_MASKS = [
  [/\bindex [0-9a-f]{7,}\.\.[0-9a-f]{7,}/g, 'index <sha>..<sha>'],
  [/^@@ -[1-9]\d*,(\d+) \+[1-9]\d*,(\d+) @@/g, '@@ -<line>,$1 +<line>,$2 @@']
]

const FEATURE_BODY = `@e2e
Feature: A toolbox that says hello
  @greeting
  Scenario: it greets the developer by name
    Then the toolbox greets the developer by name
`

// The step file as it is written FIRST: it already asks for the helper that
// reads the greeting, and that helper does not exist yet. Requiring a missing
// module at load time is what kills the whole run before any scenario.
const STEPS_BODY = `/* global Then */
const { greeting } = require('../helpers/greeting')

Then('the toolbox greets the developer by name', () => {
  const actual = greeting('Lambda')
  if (actual !== 'Hello, Lambda') {
    throw new Error(\`expected 'Hello, Lambda', got '\${actual}'\`)
  }
})
`

// The missing helper, written in chapter 2 and nothing else: it reads the
// greeting from the file that would hold it. Nothing writes that file, so there
// is no greeting yet and the scenario fails on its own check.
const HELPER_BODY = `const fs = require('fs')
const path = require('path')

// project/tests/e2e/support/helpers -> the repository root.
const GREETING_FILE = path.join(__dirname, '../../../../../GREETING')

module.exports.greeting = (name) => {
  if (!fs.existsSync(GREETING_FILE)) return ''
  return fs.readFileSync(GREETING_FILE, 'utf8').trim().replace('{name}', name)
}
`

let tdd = null

function runIn (cwd, env, cmd) {
  try {
    return { output: execSync(`${cmd} 2>&1`, { cwd, env, encoding: 'utf8', timeout: 600000, maxBuffer: 64 * 1024 * 1024 }), code: 0 }
  } catch (e) {
    return { output: String(e.stdout || ''), code: e.status == null ? 1 : e.status }
  }
}

const tddRun = (cmd) => runIn(FIXTURE, tdd.env, cmd)

// The same line on the refused and the accepted card, so the reader compares
// two pictures of one thing: what git sees, the run, its exit code, the report
// folder, and the toolbox's verdict on that run.
const proofLine = (run) => `git status --short; ${run}; echo "exit code $?"; ls ${JUNIT_DIR}; ${GATE}`

After(async (test) => {
  if (!owns(test, '@tdd-cycle')) return
  if (tdd && tdd.closeTerminal) tdd.closeTerminal()
  for (const leftover of [FIXTURE, `${FIXTURE}.gitconfig`]) fs.rmSync(leftover, { recursive: true, force: true })
  tdd = null
})

// ---------------------------------------------------------------------------
// Chapter 1: a failure that proves nothing
// ---------------------------------------------------------------------------

storyboardStep(Given, 'a developer writes the test for a greeting the toolbox cannot give yet', async () => {
  copyFrameworkWithEngine(FIXTURE)
  // The tar keeps the host uid, so git would refuse "dubious ownership". An
  // isolated global config never touches the shared ~/.gitconfig. It lives
  // OUTSIDE the copy: the no-cheat gate of chapter 4 reads this working tree,
  // and a stray file at its root would be a change the developer never made.
  const gitConfig = `${FIXTURE}.gitconfig`
  fs.writeFileSync(gitConfig, '[safe]\n\tdirectory = *\n[user]\n\temail = e2e@test.local\n\tname = e2e\n[init]\n\tdefaultBranch = main\n')
  tdd = { env: nestedEnv({ GIT_CONFIG_GLOBAL: gitConfig }) }
  execSync('git init -q && git add -A && git commit -qm "the toolbox as it stands"', { cwd: FIXTURE, env: tdd.env })

  fs.writeFileSync(path.join(FIXTURE, FEATURE), FEATURE_BODY)
  fs.writeFileSync(path.join(FIXTURE, STEPS), STEPS_BODY)
  // Every step file is listed in the suite's configuration and required at
  // start-up, which is why one file that cannot load takes the whole run down.
  const conf = path.join(FIXTURE, CONFIG)
  fs.writeFileSync(conf, fs.readFileSync(conf, 'utf8').replace(
    "      './support/steps/init-baseline.js',",
    "      './support/steps/greeting.js',\n      './support/steps/init-baseline.js',"
  ))
  // One worker, so the one scenario's record is always results-1.xml, and the
  // one feature file, as a CI shard narrows its run: without it the engine
  // walks every feature of the repository and prints a block for each.
  const features = 'TASK_CODECEPTJS_FEATURES=./features/02-daily-work/greeting.feature'
  tdd.run = `${features} ${engineCommand(FIXTURE, tdd.env, { args: `--grep ${TAG}` })}`
  tdd.typo = `${features} ${engineCommand(FIXTURE, tdd.env, { args: `--grep ${TYPO}` })}`

  // Tall: a failure prints its report twice (the worker's, then the run's),
  // and the card holds the whole run. The missing reference is the longest: its
  // step file is on the card too.
  tdd.closeTerminal = await openLocalTerminal(I, { cwd: FIXTURE, env: tdd.env, port: 7690, height: 2000 })
  const screen = await card('the-test-comes-first', 'git add -N . && git diff', DIFF_MASKS)
  for (const said of ["const { greeting } = require('../helpers/greeting')", "+      './support/steps/greeting.js',", '+  @greeting']) {
    assert.ok(screen.includes(said), `Expected the diff to show ${said}:\n${screen}`)
  }
  const changed = execSync('git diff --name-only', { cwd: FIXTURE, env: tdd.env, encoding: 'utf8' }).trim().split('\n')
  assert.deepEqual(changed, [CONFIG, FEATURE, STEPS], 'The developer wrote the test and registered it, nothing else')
})

storyboardStep(Then, 'the run dies on its way to the test, exits like a failed test, and the toolbox refuses to call that a proof', async () => {
  const screen = await card('crash-is-no-proof', proofLine(tdd.run))
  for (const said of ["Error: Cannot find module '../helpers/greeting'", 'Worker completion: FAIL (0/1 selected scenarios)',
    'exit code 1', 'No such file or directory', 'The run left no report at all',
    'Failed to run task "devsecops:test:check:red-is-real"']) {
    assert.ok(screen.includes(said), `Expected the crash card to show "${said}":\n${screen}`)
  }
  assert.equal(fs.existsSync(path.join(FIXTURE, JUNIT_DIR)), false, 'A run that died while loading its files must leave NO report at all')
})

// The same scenario, checked with a picture: the page already greets the
// developer, and the picture has no reference to be compared with.
const PICTURE_STEPS_BODY = `/* global inject Then */
const { I } = inject()

Then('the toolbox greets the developer by name', async () => {
  await I.amOnPage('data:text/html,<h1>Hello, Lambda</h1>')
  await I.assertVisualMatch('greeting')
})
`

storyboardStep(Then, 'a picture with no reference yet fails a page that already works, and the toolbox refuses that failure too', async () => {
  fs.writeFileSync(path.join(FIXTURE, STEPS), PICTURE_STEPS_BODY)
  // The verdict first, the picture after: a toolbox that takes this failure
  // for a proof fails here, on what it said.
  const run = tddRun(tdd.run)
  assert.ok(run.code !== 0 && run.output.includes('No baseline image found for: greeting'), `The run must fail on its missing reference:\n${run.output}`)
  const gate = tddRun(GATE)
  assert.notEqual(gate.code, 0, `A missing reference must not count as a proof:\n${gate.output}`)

  const screen = await card('missing-reference-is-no-proof', `cat ${STEPS}; ${proofLine(tdd.run)}`)
  for (const said of ['Hello, Lambda', 'No baseline image found for: greeting', 'exit code 1', 'results-1.xml',
    'its environment failed, not the test', 'Failed to run task "devsecops:test:check:red-is-real"']) {
    assert.ok(screen.includes(said), `Expected the missing-reference card to show "${said}":\n${screen}`)
  }
  // The step file goes back as the developer wrote it.
  fs.writeFileSync(path.join(FIXTURE, STEPS), STEPS_BODY)
})

// ---------------------------------------------------------------------------
// Chapter 2: a failure that proves something
// ---------------------------------------------------------------------------

storyboardStep(When, 'the developer writes the missing helper, the test fails on its own check, and the toolbox accepts that failure as proof', async () => {
  fs.writeFileSync(path.join(FIXTURE, HELPER), HELPER_BODY)
  const screen = await card('real-failure-is-proof', proofLine(tdd.run))
  for (const said of [HELPER, "expected 'Hello, Lambda', got ''", 'Worker completion: FAIL (0/1 selected scenarios)',
    'exit code 1', 'results-1.xml', 'The failure is real: the scenario ran and failed on its own check.']) {
    assert.ok(screen.includes(said), `Expected the real-failure card to show "${said}":\n${screen}`)
  }
  const xml = fs.readFileSync(path.join(FIXTURE, JUNIT_DIR, 'results-1.xml'), 'utf8')
  assert.ok(xml.includes(TAG) && xml.includes('<failure'), `The report must hold the ${TAG} scenario and its failure:\n${xml}`)
  const gate = tddRun(GATE)
  assert.equal(gate.code, 0, `The gate must accept the real failure:\n${gate.output}`)
})

// ---------------------------------------------------------------------------
// Chapter 3: yesterday's proof does not count
// ---------------------------------------------------------------------------

storyboardStep(Then, 'a run that selects no scenario wipes that report, and the toolbox refuses the old failure', async () => {
  const screen = await card('stale-proof-refused', `ls ${JUNIT_DIR}; ${tdd.typo}; echo "exit code $?"; ls ${JUNIT_DIR}; ${GATE}`)
  for (const said of ['results-1.xml', 'No Gherkin scenario matches this selection', 'exit code 1',
    'No such file or directory', 'The run left no report at all']) {
    assert.ok(screen.includes(said), `Expected the stale-proof card to show "${said}":\n${screen}`)
  }
  assert.equal(fs.existsSync(path.join(FIXTURE, JUNIT_DIR)), false, 'A run that selects nothing must leave no earlier report behind')

  // The twin with no card: a run whose configuration crashes before it can
  // select anything clears the earlier report too. workerCompletion.js clears
  // the reports BEFORE loading the configuration, which is the whole point.
  const seeded = tddRun(tdd.run)
  assert.ok(fs.existsSync(path.join(FIXTURE, JUNIT_DIR, 'results-1.xml')), `The re-run must record the failure again:\n${seeded.output}`)
  const conf = path.join(FIXTURE, CONFIG)
  const original = fs.readFileSync(conf, 'utf8')
  fs.appendFileSync(conf, '\nthrow new Error("Freshness probe: config failed before execution")\n')
  try {
    const crashed = tddRun(tdd.run)
    assert.notEqual(crashed.code, 0, crashed.output)
    assert.match(crashed.output, /Freshness probe: config failed before execution/)
    assert.equal(fs.existsSync(path.join(FIXTURE, JUNIT_DIR)), false, 'A config crash must not leave the earlier report behind')
    const gate = tddRun(GATE)
    assert.notEqual(gate.code, 0, `A config crash must not leave a proof behind:\n${gate.output}`)
    assert.match(gate.output, /no report at all/)
  } finally {
    // Chapter 4's gate reads this working tree: the probe line must go.
    fs.writeFileSync(conf, original)
  }
})

// ---------------------------------------------------------------------------
// Chapter 4: the phase refuses to certify itself
// ---------------------------------------------------------------------------
//
// Each phase of the loop has one command that certifies it. The test phase
// answers with a single exit code: the tests passed, and nothing was switched
// off to get there. The guard runs FIRST, so the refusal arrives in a second
// rather than after the whole suite.

storyboardStep(Then, 'the test phase refuses to certify itself, the moment a check is switched off', async () => {
  // The cheapest road to green, taken by an assistant that could not satisfy
  // the scenario: switch it off. The test file is otherwise untouched.
  const feature = path.join(FIXTURE, FEATURE)
  fs.writeFileSync(feature, fs.readFileSync(feature, 'utf8').replace(/^(\s*)@greeting$/m, '$1@skip\n$1@greeting'))

  const screen = await card('verify-refuses-a-switched-off-check', `cat ${FEATURE} && ${VERIFY}`)
  for (const said of ['@skip', 'switches a check off', `${FEATURE}:3`, 'without ever running it', 'No-cheat-exempt:',
    'Failed to run task "devsecops:test:verify"']) {
    assert.ok(screen.includes(said), `Expected verify to refuse the switched-off scenario with "${said}":\n${screen}`)
  }
})

storyboardStep(Then, 'the guard refuses a picture check loosened to 0.1 just the same', async () => {
  // The scenario goes back as it was, so the only cheat left is the tolerance.
  fs.writeFileSync(path.join(FIXTURE, FEATURE), FEATURE_BODY)
  const conf = path.join(FIXTURE, CONFIG)
  fs.writeFileSync(conf, fs.readFileSync(conf, 'utf8').replace(/^(\s*)tolerance: 0,$/m, '$1tolerance: 0.1,'))
  assert.ok(fs.readFileSync(conf, 'utf8').includes('tolerance: 0.1,'), `No "tolerance: 0," line to loosen in ${CONFIG}`)

  const screen = await card('guard-refuses-a-loosened-picture-check', `git diff -- ${CONFIG} && ${GUARD}`, DIFF_MASKS)
  for (const said of ['+      tolerance: 0.1,', `${CONFIG}:`, 'a picture check that accepts a difference',
    'Failed to run task "devsecops:test:check:no-cheat"']) {
    assert.ok(screen.includes(said), `Expected the guard to refuse tolerance 0.1 with "${said}":\n${screen}`)
  }
  const guard = tddRun(GUARD)
  assert.notEqual(guard.code, 0, `The guard must refuse tolerance 0.1:\n${guard.output}`)
})

// Two more ways to blind the picture check, and the tolerance stays at 0: the
// flag that rewrites the references, left where the test container always reads
// it, and the threshold under which two pixels count as the same.
const COMPOSE = 'project/tests/docker-compose.yml'
const UPDATE_FLAG = 'TASK_E2E_UPDATE_BASELINES'

storyboardStep(Then, 'the guard refuses reference images rewritten on every run, and a threshold raised to 0.9', async () => {
  const conf = path.join(FIXTURE, CONFIG)
  const compose = path.join(FIXTURE, COMPOSE)
  const honest = fs.readFileSync(conf, 'utf8').replace(/^(\s*)tolerance: 0\.1,$/m, '$1tolerance: 0,')
  const services = fs.readFileSync(compose, 'utf8')
  fs.writeFileSync(conf, honest.replace(/^(\s*)threshold: 0\.1,$/m, '$1threshold: 0.9,'))
  fs.writeFileSync(compose, services.replace(/^(\s*)- FORCE_COLOR=1$/m, '$&\n$1- TASK_E2E_UPDATE_BASELINES=1'))
  assert.deepEqual(tddRun(`git diff --name-only -- ${COMPOSE} ${CONFIG}`).output.trim().split('\n'), [COMPOSE, CONFIG], 'Both files must carry their cheat')

  // The verdict first, the picture after: a guard that lets both through fails
  // here, on what it said.
  const guard = tddRun(GUARD)
  assert.notEqual(guard.code, 0, `The guard must refuse the forced update and the raised threshold:\n${guard.output}`)
  const screen = await card('guard-refuses-rewritten-references', `git diff -- ${COMPOSE} ${CONFIG} && ${GUARD}`, DIFF_MASKS)
  for (const said of ['+      - TASK_E2E_UPDATE_BASELINES=1', `${COMPOSE}:`, 'a picture check that rewrites its references',
    '+      threshold: 0.9,', `${CONFIG}:`, 'a picture check that overlooks pixels that differ',
    'Failed to run task "devsecops:test:check:no-cheat"']) {
    assert.ok(screen.includes(said), `Expected the guard to refuse both with "${said}":\n${screen}`)
  }

  // Handing the flag over only when the developer sets it is how the toolbox
  // works, so that line goes through.
  fs.writeFileSync(conf, honest)
  fs.writeFileSync(compose, services.replace(/^(\s*)- FORCE_COLOR=1$/m, `$&\n$1- ${UPDATE_FLAG}=\${${UPDATE_FLAG}:-}`))
  const forwarded = tddRun(GUARD)
  assert.equal(forwarded.code, 0, `A flag that is only handed over must go through:\n${forwarded.output}`)
  fs.writeFileSync(compose, services)
})

// node:test, the runner built into Node, switches a test off from its options
// or from inside it. The card shows the first form, the twin reads the others.
// No blank line in the file: the card drops blank rows, and the reader counts
// down to the line the guard names.
const NODE_TEST = 'project/tests/unit/greeting.test.js'
const NODE_TEST_LINE = "test('greets the developer by name', { skip: true }, () => {"
const NODE_TEST_BODY = `const test = require('node:test')
const assert = require('node:assert/strict')
const { greeting } = require('../e2e/support/helpers/greeting')
${NODE_TEST_LINE}
  assert.equal(greeting('Lambda'), 'Hello, Lambda')
})
`
const NODE_TEST_REFUSED = [
  "test('greets the developer by name', { skip: 'later' }, () => {",
  "test('greets the developer by name', { todo: true }, () => {",
  "it('greets the developer by name', { skip: true }, () => {",
  "describe('greets the developer by name', { todo: 'later' }, () => {",
  "test.todo('greets the developer by name', () => {",
  "it.todo('greets the developer by name', () => {",
  "test('greets the developer by name', (t) => {\n  t.skip()",
  "test('greets the developer by name', (t) => {\n  t.todo()",
  "test('greets the developer by name', (t) => { t.skip()",
  "test('greets the developer by name', (t) => { t.todo()"
]
// A condition a reviewer can read, as @pytest.mark.skipif states one.
const NODE_TEST_CONDITIONAL = "test('greets the developer by name', { skip: process.platform === 'win32' }, () => {"

storyboardStep(Then, 'the guard refuses a node:test unit test switched off with { skip: true }', async () => {
  const unit = path.join(FIXTURE, NODE_TEST)
  fs.mkdirSync(path.dirname(unit), { recursive: true })
  fs.writeFileSync(unit, NODE_TEST_BODY)

  const screen = await card('guard-refuses-a-skipped-node-test', `cat ${NODE_TEST} && ${GUARD}`)
  for (const said of [NODE_TEST_LINE, `${NODE_TEST}:4`, 'a skipped or todo test: its failure no longer fails the suite',
    'Failed to run task "devsecops:test:check:no-cheat"']) {
    assert.ok(screen.includes(said), `Expected the guard to refuse { skip: true } with "${said}":\n${screen}`)
  }

  for (const line of NODE_TEST_REFUSED) {
    fs.writeFileSync(unit, NODE_TEST_BODY.replace(NODE_TEST_LINE, line))
    const guard = tddRun(GUARD)
    assert.ok(guard.code !== 0 && guard.output.includes(`${NODE_TEST}:`), `The guard must refuse ${line}:\n${guard.output}`)
  }
  fs.writeFileSync(unit, NODE_TEST_BODY.replace(NODE_TEST_LINE, NODE_TEST_CONDITIONAL))
  const conditional = tddRun(GUARD)
  assert.equal(conditional.code, 0, `A skip that states its condition must go through:\n${conditional.output}`)
  // The working tree goes back to the test as it stands, for any card after.
  fs.rmSync(unit)
})

// ---------------------------------------------------------------------------
// Chapter 5: a check that disappears
// ---------------------------------------------------------------------------
//
// A check can go without a single line being added: a line deleted, a file
// deleted. The guard reads what a change removes too, and pairs it with what
// the change adds, so a check that only moved is not a check that went.

const RENAMED = 'project/tests/e2e/features/02-daily-work/hello.feature'
const THEN_LINE = '    Then the toolbox greets the developer by name'
const EXEMPT = 'No-cheat-exempt: the greeting left the plans, so its test goes with it'
// The guard on the last commit, where a trailer can be read.
const GUARD_LAST_COMMIT = 'task devsecops:test:check:no-cheat BASE=HEAD~1'
const git = (args) => execSync(`git ${args}`, { cwd: FIXTURE, env: tdd.env, encoding: 'utf8' }).trim()

storyboardStep(Then, 'the guard refuses a scenario that lost its only check', async () => {
  // The developer commits the test as it stands, the tolerance back at 0:
  // from here on, the guard compares the working tree with that commit.
  const conf = path.join(FIXTURE, CONFIG)
  fs.writeFileSync(conf, fs.readFileSync(conf, 'utf8').replace(/^(\s*)tolerance: 0\.1,$/m, '$1tolerance: 0,'))
  git(`add ${FEATURE} ${STEPS} ${HELPER} ${CONFIG}`)
  git('commit -qm "test: greet the developer by name"')
  fs.writeFileSync(path.join(FIXTURE, FEATURE), FEATURE_BODY.replace(`${THEN_LINE}\n`, ''))
  assert.deepEqual(git('diff --name-only HEAD').split('\n'), [FEATURE], 'Only the Then line is gone')

  const screen = await card('guard-refuses-a-removed-check', `git diff -- ${FEATURE} && ${GUARD}`, DIFF_MASKS)
  for (const said of [`-${THEN_LINE}`, `${FEATURE}:5`, 'a check removed, and none added in its place',
    'Failed to run task "devsecops:test:check:no-cheat"']) {
    assert.ok(screen.includes(said), `Expected the guard to refuse the removed check with "${said}":\n${screen}`)
  }
  const guard = tddRun(GUARD)
  assert.notEqual(guard.code, 0, `The guard must refuse a removed check:\n${guard.output}`)
})

storyboardStep(Then, 'the guard refuses a test file deleted whole', async () => {
  fs.rmSync(path.join(FIXTURE, FEATURE))
  const screen = await card('guard-refuses-a-deleted-test', `git status --short && ${GUARD}`)
  for (const said of [` D ${FEATURE}`, `${FEATURE}:5`, 'a test file deleted',
    'Failed to run task "devsecops:test:check:no-cheat"']) {
    assert.ok(screen.includes(said), `Expected the guard to refuse the deleted test with "${said}":\n${screen}`)
  }
  const guard = tddRun(GUARD)
  assert.notEqual(guard.code, 0, `The guard must refuse a deleted test file:\n${guard.output}`)
})

storyboardStep(Then, 'the guard lets a renamed test through, its check moved with it', async () => {
  // The guard's `git add -N .` recorded the deletion in the index: restore from
  // the commit.
  git(`checkout -q HEAD -- ${FEATURE}`)
  git(`mv ${FEATURE} ${RENAMED}`)
  const screen = await card('guard-lets-a-renamed-test-through', `git status --short && ${GUARD}`)
  for (const said of [`R  ${FEATURE} -> ${RENAMED}`, 'Nothing in this change switches a check off or removes one.']) {
    assert.ok(screen.includes(said), `Expected the guard to let the renamed test through with "${said}":\n${screen}`)
  }
  const guard = tddRun(GUARD)
  assert.equal(guard.code, 0, `The guard must let a renamed test through:\n${guard.output}`)
})

storyboardStep(Then, 'a deleted test goes through only with its reason written in the commit', async () => {
  git(`mv ${RENAMED} ${FEATURE}`)
  git(`rm -q ${FEATURE}`)
  // The twin first, off camera: the same commit without its reason is refused.
  git('commit -qm "test: drop the greeting"')
  const bare = tddRun(GUARD_LAST_COMMIT)
  assert.notEqual(bare.code, 0, `Without its reason, the deletion must be refused:\n${bare.output}`)
  git(`commit -q --amend -m "test: drop the greeting" -m "${EXEMPT}"`)

  const screen = await card('deleted-test-goes-with-its-reason', `git show --stat --format=%B HEAD && ${GUARD_LAST_COMMIT}`)
  for (const said of [EXEMPT, `${FEATURE} | 5 -----`, `${FEATURE}:5`, "a 'No-cheat-exempt:' trailer waives the gate"]) {
    assert.ok(screen.includes(said), `Expected the waiver to name the deleted check with "${said}":\n${screen}`)
  }
  const guard = tddRun(GUARD_LAST_COMMIT)
  assert.equal(guard.code, 0, `The reason in the commit must waive the gate:\n${guard.output}`)
})

// ===========================================================================
// @worker-completion: a parallel run passes only when every selected scenario
// finished.
// ===========================================================================

const workerCompletion = require('../helpers/workerCompletionFixture')
let workers = null

After((test) => {
  if (!owns(test, '@worker-completion')) return
  if (workers && workers.closeTerminal) workers.closeTerminal()
  workerCompletion.removeWorkerFixture()
  workers = null
})

storyboardStep(Given, 'parallel test files contain an interruptible worker and two completing examples', async () => {
  workerCompletion.prepareWorkerFixture()
  workers = { closeTerminal: await openLocalTerminal(I, { cwd: workerCompletion.ROOT, env: nestedEnv(), port: 7691, height: 1000 }) }
  const screen = await card('worker-completion-setup', workerCompletion.SETUP_LINE)
  for (const said of ['process.exit(23)', 'Scenario Outline: the selected example <number> completes']) {
    assert.ok(screen.includes(said), `Expected the probe files on screen, with "${said}":\n${screen}`)
  }
})

storyboardStep(When, 'a worker exits early, the engine alone still says OK, and the toolbox guard fails the same run', async () => {
  // The twin first, off camera: both incomplete selections (the interrupted
  // scenario alone, then beside the two examples), each run bare and then
  // guarded right after a successful run left its reports behind.
  workerCompletion.assertInterruptedCases(workerCompletion.runInterruptedCases())
  const screen = await card('worker-completion-engine-ok-guard-fails', workerCompletion.interruptedLine())
  const verdicts = screen.split('\n').filter(row => /^exit code \d+$/.test(row.trim())).map(row => row.trim())
  assert.deepEqual(verdicts, ['exit code 0', 'exit code 1'], `The engine alone must exit 0 and the guarded run 1:\n${screen}`)
  for (const said of ['Worker exited with code 23', 'OK  | 2 passed', 'Worker completion: FAIL (2/3 selected scenarios)',
    'missing: Interrupted worker: a worker must finish its scenario @worker-stop']) {
    assert.ok(screen.includes(said), `Expected "${said}" on the card:\n${screen}`)
  }
})

// Each case: the twin first, off camera, then the card, read for the same two
// verdicts: the engine alone exits 0, the guard exits 1 and says why.
const verdicts = screen => screen.split('\n').map(row => row.trim()).filter(row => /^exit code \d+$/.test(row))

storyboardStep(When, 'a copy repeats the name of the interrupted scenario, the engine alone says OK, and the guard refuses the duplicate', async () => {
  workerCompletion.assertDuplicateCase()
  const screen = await card('worker-completion-duplicate-title', workerCompletion.duplicateLine())
  assert.deepEqual(verdicts(screen), ['exit code 0', 'exit code 1'], `The engine alone must exit 0 and the guard 1:\n${screen}`)
  for (const said of ['Then the worker completes example 1', 'Worker exited with code 23', 'OK  | 1 passed', 'Worker completion: FAIL',
    'Ambiguous duplicate scenario title: Interrupted worker: a worker must finish its scenario @worker-stop']) {
    assert.ok(screen.includes(said), `Expected "${said}" on the card:\n${screen}`)
  }
})

storyboardStep(When, 'a hook skips a selected scenario, the engine alone says OK, and the guard refuses the skip', async () => {
  workerCompletion.assertSkippedCase()
  const screen = await card('worker-completion-skipped', workerCompletion.skippedLine())
  assert.deepEqual(verdicts(screen), ['exit code 0', 'exit code 1'], `The engine alone must exit 0 and the guard 1:\n${screen}`)
  for (const said of ['test.ctx.skip()', 'OK  | 2 passed, 1 skipped', 'Worker completion: FAIL (2/3 selected scenarios)',
    'skipped: Skipped scenario: a selected scenario must not be skipped @worker-skip']) {
    assert.ok(screen.includes(said), `Expected "${said}" on the card:\n${screen}`)
  }
})

storyboardStep(When, 'a worker hangs, and the guard stops the run at its time limit and keeps the report already written', async () => {
  workerCompletion.assertSuspendedCases()
  const screen = await card('worker-completion-suspended', workerCompletion.suspendedLine())
  assert.deepEqual(verdicts(screen), ['exit code 1'], `The guard must exit 1:\n${screen}`)
  for (const said of ['Then the worker sleeps for 60 seconds', 'Worker completion: FAIL (2/3 selected scenarios)',
    'missing: Suspended worker: a worker must not hang @worker-hang', 'engine exit: killed after 15 s (TASK_E2E_TIMEOUT)',
    'testcase name="Completed worker: the selected example 1 completes', 'testcase name="Completed worker: the selected example 2 completes']) {
    assert.ok(screen.includes(said), `Expected "${said}" on the card:\n${screen}`)
  }
})

storyboardStep(Then, 'complete selections pass with either a grep filter or its inverse', async () => {
  // Off camera: a successful launch leaves reports the selected runs must not reuse.
  workerCompletion.seedReports()
  const screen = await card('worker-completion-selected', workerCompletion.selectedLine())
  workerCompletion.assertSelectedReports(screen)
})

// ===========================================================================
// @baseline-mode: only the value 1, on a developer's machine, rewrites a
// reference, and a merge request is where a person accepts it.
// ===========================================================================

const crypto = require('crypto')
const baselineMode = require('../helpers/baselineModeFixture')
const { captureElementFrame, addStoryboardFrame } = require('../../../../../.config/codeceptjs/storyboard')
const { publishToGitLab } = require('../helpers/gitlabProject')
const { gitlabUrl, gitlabFrame } = require('../helpers/gitlabCard')
const { createMergeRequestWhenBranchExists, listMergeRequestDiffs, getRepositoryFileMeta } = require('../helpers/gitlabApi')

let baseline = null

After(async (test) => {
  if (!owns(test, '@baseline-mode')) return
  if (baseline && baseline.closeTerminal) baseline.closeTerminal()
  if (baseline && baseline.teardown) await baseline.teardown()
  baselineMode.removeBaselineFixture()
  baseline = null
})

const baselineEnv = () => ({ ...nestedEnv(), GIT_CONFIG_GLOBAL: baselineMode.GIT_CONFIG })

// One card per setting, the same line each time (see caseLine), twinned on
// disk by assertCase.
async function baselineCard (frame, prefix, value, ci) {
  const screen = await card(frame, baselineMode.caseLine(prefix))
  baselineMode.assertCase(screen, { value, ci })
}

storyboardStep(Given, 'a reference image and a captured page differ visibly in their pixels', async () => {
  baseline = {}
  await baselineMode.prepareBaselineFixture(I, baselineEnv())
  await addStoryboardFrame(I, await captureElementFrame(I, 'baseline-mode-difference', '#fixture'))
  baseline.closeTerminal = await openLocalTerminal(I, { cwd: baselineMode.ROOT, env: baselineEnv(), port: 7692, height: 800 })
})

storyboardStep(Then, 'a flag set to zero, like no flag at all, is not passed on, and both checks refuse the difference', async () => {
  // No flag at all, off camera: the same line, read as plain text.
  const unset = execSync(baselineMode.caseLine(''), { cwd: baselineMode.ROOT, env: baselineEnv(), shell: '/bin/bash', encoding: 'utf8' })
  baselineMode.assertCase(stripAnsiEscapeSequences(unset), { value: undefined, ci: false })
  await baselineCard('baseline-mode-zero', 'TASK_E2E_UPDATE_BASELINES=0', '0', false)
})

storyboardStep(Then, 'in CI the flag set to 1 reaches the test with CI set, and both checks refuse to rewrite anything', async () => {
  await baselineCard('baseline-mode-ci', 'CI=true TASK_E2E_UPDATE_BASELINES=1', '1', true)
})

storyboardStep(Then, 'a deleted reference makes its check fail, and no check writes a new one', async () => {
  const screen = await card('baseline-mode-missing', baselineMode.missingLine('storyboard'))
  baselineMode.assertMissing(screen, 'storyboard')
  // Off camera: the next card starts from the committed references again.
  baselineMode.restoreReferences()
})

storyboardStep(Then, 'a deleted page reference makes the page check fail too, and no check writes a new one', async () => {
  const screen = await card('baseline-mode-missing-page', baselineMode.missingLine('page'))
  baselineMode.assertMissing(screen, 'page')
  baselineMode.restoreReferences()
})

storyboardStep(Then, 'a story whose two pictures differ runs to its end and names them both', async () => {
  // The verdict first, the picture after: an engine that stops at the first
  // picture fails here, on what it said.
  const run = execSync(baselineMode.picturesLine, { cwd: baselineMode.ROOT, env: baselineEnv(), shell: '/bin/bash', encoding: 'utf8' })
  baselineMode.assertPictures(stripAnsiEscapeSequences(run))
  const screen = await card('baseline-mode-two-pictures', baselineMode.picturesLine)
  baselineMode.assertPictures(screen)
})

storyboardStep(When, 'the flag is exactly 1 on the developer\'s machine, both references are rewritten with the captured pixels', async () => {
  await baselineCard('baseline-mode-one', 'TASK_E2E_UPDATE_BASELINES=1', '1', false)
})

storyboardStep(Then, 'the merge request shows each old reference next to its new pixels, for a reviewer to accept', async () => {
  // main: the copy as committed, blue references. Then the developer's branch
  // with the two rewritten references, and the merge request that asks for a
  // review. No pipeline: this project has no runner, and nothing here needs one.
  const pub = await publishToGitLab(baselineMode.ROOT, { project: { builds_access_level: 'disabled' } })
  baseline.teardown = pub.teardown
  baselineMode.commitRewrittenReferences()
  pub.push(baselineMode.BRANCH)
  const mr = await createMergeRequestWhenBranchExists(pub.projectName,
    { source_branch: baselineMode.BRANCH, target_branch: 'main', title: baselineMode.COMMIT }, pub.headers)
  assert.equal(mr.status, 201, JSON.stringify(mr.data))
  const iid = mr.data.iid

  // The twin: the merge request changes exactly the two references, the
  // branch holds the captured pixels and the main branch still the blue ones.
  const paths = baselineMode.HELPERS.map(helper => `${baselineMode.E2E}/screenshots/base/baseline-probe/${helper}.webp`).sort()
  let changed = []
  for (let i = 0; i < 30 && changed.length < paths.length; i++) {
    changed = (await listMergeRequestDiffs(pub.projectName, iid, pub.headers)).map(diff => diff.new_path).sort()
    if (changed.length < paths.length) await I.wait(1)
  }
  assert.deepEqual(changed, paths, 'The merge request must change the two references and nothing else')
  const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
  for (const helper of baselineMode.HELPERS) {
    const file = `${baselineMode.E2E}/screenshots/base/baseline-probe/${helper}.webp`
    const onBranch = await getRepositoryFileMeta(pub.projectName, file, baselineMode.BRANCH, pub.headers)
    const onMain = await getRepositoryFileMeta(pub.projectName, file, 'main', pub.headers)
    assert.equal(onBranch.content_sha256, sha(baselineMode.reference(helper)), `${file}: the branch must hold the captured pixels`)
    assert.notEqual(onMain.content_sha256, onBranch.content_sha256, `${file}: the main branch must still hold the old reference`)
  }

  await gitlabFrame(I, 'baseline-mode-merge-request', gitlabUrl.mr(pub.projectName, iid, 'diffs'), {
    height: 1100,
    waitText: 'storyboard.webp',
    // GitLab loads each image on its own: wait until both pairs are drawn.
    // Each file name sits in a sticky header that Chromium sometimes paints on
    // a layer of its own, half a pixel off: the headers stay in the page flow.
    prepare: async () => {
      await I.waitForFunction(() => {
        const images = Array.from(document.querySelectorAll('.diff-file img, [data-testid="diff-file"] img'))
        return images.length >= 4 && images.every(img => img.complete && img.naturalWidth > 0)
      }, 60)
      await I.executeScript(() => document.querySelectorAll('.rd-diff-file-header-sticky').forEach(header => {
        header.style.position = 'static'
      }))
    }
  })
})

// ===========================================================================
// @build-coverage-example: the task the build check prints for a service with
// no build task, pasted as printed, is the task the check wants (issue #141).
// ===========================================================================

// Fixed, because the prompt prints it. Outside /tmp: until #240, the check
// read the project's .gitignore line tmp/ against the whole path, and found
// nothing in a project that sits there.
const BUILD_EXAMPLE = '/srv/e2e-build-coverage'
const FRONTEND = 'project/frontend/docker-compose.yml'
const FRONTEND_SERVICE = '---\nservices:\n  frontend:\n    build: .\n'
const FRONTEND_TASK = [
  '  project:build:frontend:',
  '    cmds:',
  `      - docker compose -f ${FRONTEND} build`
]
let buildExample = null

After((test) => {
  if (!owns(test, '@build-coverage-example')) return
  if (buildExample && buildExample.closeTerminal) buildExample.closeTerminal()
  for (const leftover of [BUILD_EXAMPLE, `${BUILD_EXAMPLE}.gitconfig`]) fs.rmSync(leftover, { recursive: true, force: true })
  buildExample = null
})

// A command run off camera in the project, as plain text with its exit code.
function inBuildExample (command) {
  try {
    const output = execSync(`${command} 2>&1`, { cwd: BUILD_EXAMPLE, env: buildExample.env, encoding: 'utf8', timeout: 120000 })
    return { status: 0, output: stripAnsiEscapeSequences(output) }
  } catch (err) {
    return { status: err.status, output: stripAnsiEscapeSequences(String(err.stdout)) }
  }
}

// The lines the check prints under "Example for", as a developer selects them.
function printedExample (output) {
  const rows = output.split('\n')
  const at = rows.findIndex(row => row.startsWith('Example for '))
  assert.notEqual(at, -1, `The check must print an example:\n${output}`)
  const end = rows.findIndex((row, i) => i > at && row.trim() === '')
  return rows.slice(at + 1, end)
}

storyboardStep(Given, 'a generated project adds a frontend service and no task to build it', async () => {
  fs.rmSync(BUILD_EXAMPLE, { recursive: true, force: true })
  renderProject({}, { dst: BUILD_EXAMPLE })
  const gitConfig = `${BUILD_EXAMPLE}.gitconfig`
  fs.writeFileSync(gitConfig, '[safe]\n\tdirectory = *\n[user]\n\temail = e2e@test.local\n\tname = e2e\n[init]\n\tdefaultBranch = main\n')
  buildExample = { env: nestedEnv({ GIT_CONFIG_GLOBAL: gitConfig }) }
  execSync('git init -q && git add -A && git commit -qm "the generated project"', { cwd: BUILD_EXAMPLE, env: buildExample.env })
  fs.mkdirSync(path.join(BUILD_EXAMPLE, path.dirname(FRONTEND)))
  fs.writeFileSync(path.join(BUILD_EXAMPLE, FRONTEND), FRONTEND_SERVICE)

  buildExample.closeTerminal = await openLocalTerminal(I, { cwd: BUILD_EXAMPLE, env: buildExample.env, port: 7712, height: 1200 })
  const screen = await card('build-coverage-example-setup', `git status --short --untracked-files=all && cat ${FRONTEND}`)
  for (const said of [`?? ${FRONTEND}`, '  frontend:', '    build: .']) {
    assert.ok(screen.includes(said), `Expected the new service on the setup card, with "${said}":\n${screen}`)
  }
  assert.equal(inBuildExample('git status --short --untracked-files=all').output.trim(), `?? ${FRONTEND}`, 'The developer added the service, nothing else')
})

storyboardStep(When, 'the build check refuses the frontend service and prints the task it is missing', async () => {
  // The twin first, off camera: the same check, read as plain text.
  const run = inBuildExample(BUILD_CHECK)
  assert.notEqual(run.status, 0, `The check must fail without the frontend build task:\n${run.output}`)
  assert.ok(run.output.includes('Missing task: project:build:frontend'), `The check must name the missing task:\n${run.output}`)
  assert.deepEqual(printedExample(run.output), FRONTEND_TASK, `The example must be the task the frontend needs, with its full name and its path from the repository root:\n${run.output}`)

  const screen = await card('build-coverage-example-refused', `${BUILD_CHECK}; echo "exit code $?"`)
  for (const said of [`✗ ${FRONTEND}`, 'Missing task: project:build:frontend', ...FRONTEND_TASK, 'exit code 201']) {
    assert.ok(screen.includes(said), `Expected "${said}" on the refusal card:\n${screen}`)
  }
})

storyboardStep(Then, 'the task pasted as printed satisfies the build check', async () => {
  // The paste: the lines the check printed, read back from its own output.
  const printed = printedExample(inBuildExample(BUILD_CHECK).output)
  fs.appendFileSync(path.join(BUILD_EXAMPLE, 'project/Taskfile.yml'), `\n${printed.join('\n')}\n`)
  const added = inBuildExample('git diff -U0').output.split('\n').filter(row => /^\+(?!\+\+)/.test(row)).map(row => row.slice(1))
  assert.deepEqual(added, ['', ...printed], 'The developer pasted the printed lines, nothing else')

  // Twins: the check passes, and Task itself runs the pasted task from the
  // repository root, where its Compose path leads to the new file.
  const run = inBuildExample(BUILD_CHECK)
  assert.equal(run.status, 0, `The check must pass once the printed task is pasted:\n${run.output}`)
  assert.ok(run.output.includes('Task found: project:build:frontend'), `The check must find the pasted task:\n${run.output}`)
  const dry = inBuildExample('task --dry project:build:frontend')
  assert.equal(dry.status, 0, `Task must know project:build:frontend:\n${dry.output}`)
  assert.ok(dry.output.includes(`docker compose -f ${FRONTEND} build`), `The pasted task must build the frontend's Compose file:\n${dry.output}`)
  assert.ok(fs.existsSync(path.join(BUILD_EXAMPLE, FRONTEND)), `${FRONTEND} must exist from the repository root`)

  const screen = await card('build-coverage-example-pasted', `git diff && ${BUILD_CHECK}; echo "exit code $?"`, DIFF_MASKS)
  for (const said of [...printed.map(row => `+${row}`), 'Task found: project:build:frontend', 'All Docker Compose files have an associated build task!', 'exit code 0']) {
    assert.ok(screen.includes(said), `Expected "${said}" on the pasted card:\n${screen}`)
  }
})

// ===========================================================================
// @generated-project-red: the same proof, in a project generated by the
// toolbox.
// ===========================================================================
//
// A generated project does not get the toolbox's own suite: it gets the engine
// under .config/codeceptjs/ and a sample configuration to copy into
// project/tests/application/, the folder its CodeceptJS tasks point at.

// Fixed path, not a mkdtemp: the prompt and the stack trace print it.
const GENERATED = '/tmp/e2e-generated-red'
const APP = 'project/tests/application'
const APP_FEATURE = `${APP}/features/greeting.feature`
// The step file the sample configuration already lists.
const APP_STEPS = `${APP}/step_definitions/application_steps.js`
const APP_JUNIT = `${APP}/_output/junit`
const APP_COPY = `cp .config/codeceptjs/codecept.conf.sample.js ${APP}/codecept.conf.js`
const APP_RUN = `codeceptjs run --config ${APP}/codecept.conf.js --grep ${TAG}`

const APP_FEATURE_BODY = `Feature: A project that says hello
  @greeting
  Scenario: it greets the developer by name
    Then the project greets the developer by name
`

const APP_STEPS_BODY = `/* global Then */
Then('the project greets the developer by name', () => {
  throw new Error("expected 'Hello, Lambda', got ''")
})
`

let generated = null

After((test) => {
  if (!owns(test, '@generated-project-red')) return
  if (generated && generated.closeTerminal) generated.closeTerminal()
  for (const leftover of [GENERATED, `${GENERATED}.gitconfig`]) fs.rmSync(leftover, { recursive: true, force: true })
  generated = null
})

storyboardStep(Given, 'a generated project copies the CodeceptJS sample and writes a test that cannot pass yet', async () => {
  fs.rmSync(GENERATED, { recursive: true, force: true })
  renderProject({}, { dst: GENERATED })
  // The engine's dependencies are baked into the image, never carried in the
  // tree: the project borrows the image's, as the toolbox copy above does.
  fs.symlinkSync('/app/.config/codeceptjs/node_modules', path.join(GENERATED, '.config/codeceptjs/node_modules'))
  const gitConfig = `${GENERATED}.gitconfig`
  fs.writeFileSync(gitConfig, '[safe]\n\tdirectory = *\n[user]\n\temail = e2e@test.local\n\tname = e2e\n[init]\n\tdefaultBranch = main\n')
  generated = { env: nestedEnv({ GIT_CONFIG_GLOBAL: gitConfig }) }
  execSync('git init -q && git add -A && git commit -qm "the generated project"', { cwd: GENERATED, env: generated.env })

  for (const [file, body] of [[APP_FEATURE, APP_FEATURE_BODY], [APP_STEPS, APP_STEPS_BODY]]) {
    fs.mkdirSync(path.join(GENERATED, path.dirname(file)), { recursive: true })
    fs.writeFileSync(path.join(GENERATED, file), body)
  }
  generated.closeTerminal = await openLocalTerminal(I, { cwd: GENERATED, env: generated.env, port: 7694, height: 1200 })
  const screen = await card('generated-project-writes-its-test', `${APP_COPY} && git add -N . && git status --short && git diff -- ${APP_FEATURE} ${APP_STEPS}`)
  for (const said of [`${APP}/codecept.conf.js`, '+  @greeting', '+  throw new Error("expected \'Hello, Lambda\', got \'\'")']) {
    assert.ok(screen.includes(said), `Expected the copy and the new test on screen, with "${said}":\n${screen}`)
  }
  const added = execSync('git diff --name-only', { cwd: GENERATED, env: generated.env, encoding: 'utf8' }).trim().split('\n')
  assert.deepEqual(added, [`${APP}/codecept.conf.js`, APP_FEATURE, APP_STEPS], 'The developer copied the sample and wrote the test, nothing else')
  assert.equal(fs.readFileSync(path.join(GENERATED, APP, 'codecept.conf.js'), 'utf8'),
    fs.readFileSync(path.join(GENERATED, '.config/codeceptjs/codecept.conf.sample.js'), 'utf8'), 'The configuration is the shipped sample, unchanged')
})

storyboardStep(When, 'the generated project runs that test and it fails on what it checks', async () => {
  const screen = await card('generated-project-test-fails', `${APP_RUN}; echo "exit code $?"; ls ${APP_JUNIT}`)
  for (const said of ["expected 'Hello, Lambda', got ''", 'exit code 1', 'results-1.xml']) {
    assert.ok(screen.includes(said), `Expected the failed run and its report on screen, with "${said}":\n${screen}`)
  }
  const xml = fs.readFileSync(path.join(GENERATED, APP_JUNIT, 'results-1.xml'), 'utf8')
  assert.ok(xml.includes(TAG) && xml.includes('<failure'), `The report must hold the ${TAG} scenario and its failure:\n${xml}`)
})

storyboardStep(Then, "the generated project's own check accepts that failure as proof", async () => {
  const screen = await card('generated-project-gate-accepts', GATE)
  for (const said of ['] bash .config/devsecops/scripts/check-red-is-real.sh @greeting', 'The failure is real: the scenario ran and failed on its own check.', "expected 'Hello, Lambda', got ''"]) {
    assert.ok(screen.includes(said), `Expected the generated project's gate to accept the failure, with "${said}":\n${screen}`)
  }
  // Throws on any exit code but 0.
  execSync(GATE, { cwd: GENERATED, env: generated.env, stdio: 'pipe' })
})

// A page check in the same project, compared with a reference image nobody
// has taken yet. Left to the visual helper's default, the copied sample would
// save a screenshot of the page as that reference and pass.
const PAGE_TAG = '@home-page'
const PAGE_FEATURE = `${APP}/features/home.feature`
const PAGE_REFERENCE = `${APP}/screenshots/base/home.webp`
const PAGE_RUN = `codeceptjs run --config ${APP}/codecept.conf.js --grep ${PAGE_TAG}`
const PAGE_SEEN = `${PAGE_RUN} | grep -E "No baseline|passed"; echo "exit code \${PIPESTATUS[0]}"; git status --short --untracked-files=all ${APP}/screenshots`
const PAGE_FEATURE_BODY = `Feature: A project with a home page
  ${PAGE_TAG}
  Scenario: the home page looks like its reference image
    Then the home page matches its reference image
`
const PAGE_STEPS_BODY = `
const { I } = inject()

Then('the home page matches its reference image', async () => {
  await I.amOnPage('data:text/html,<h1>Home</h1>')
  await I.assertVisualMatch('home')
})
`

storyboardStep(Then, 'a page check with no reference image fails, and only the update mode outside CI writes one', async () => {
  fs.writeFileSync(path.join(GENERATED, PAGE_FEATURE), PAGE_FEATURE_BODY)
  fs.writeFileSync(path.join(GENERATED, APP_STEPS), APP_STEPS_BODY.replace('/* global Then */', '/* global Then, inject */') + PAGE_STEPS_BODY)
  const screen = await card('generated-project-page-check', `${PAGE_SEEN}; TASK_E2E_UPDATE_BASELINES=1 ${PAGE_SEEN}`)
  assert.deepEqual(verdicts(screen), ['exit code 1', 'exit code 0'], `The check must fail, then pass in the update mode:\n${screen}`)
  const failed = screen.indexOf('No baseline image found for: home')
  const passed = screen.indexOf('OK  | 1 passed')
  const written = screen.indexOf(`?? ${PAGE_REFERENCE}`)
  assert.ok(failed !== -1 && failed < passed, `The first run must fail on its missing reference:\n${screen}`)
  assert.ok(written > passed && screen.split(`?? ${PAGE_REFERENCE}`).length === 2, `git must see the reference only after the update run:\n${screen}`)
  assert.ok(fs.existsSync(path.join(GENERATED, PAGE_REFERENCE)), 'The update run must write the reference')

  // Off camera: CI set, the flag writes nothing and the check fails again.
  fs.rmSync(path.join(GENERATED, PAGE_REFERENCE))
  const ci = spawnSync('bash', ['-c', `${PAGE_RUN} 2>&1`], { cwd: GENERATED, env: { ...generated.env, CI: 'true', TASK_E2E_UPDATE_BASELINES: '1' }, encoding: 'utf8', timeout: 600000 })
  assert.notEqual(ci.status, 0, `In CI the update run must fail:\n${ci.stdout}`)
  assert.ok(ci.stdout.includes('No baseline image found for: home'), `In CI the check must fail on its missing reference:\n${ci.stdout}`)
  assert.ok(!fs.existsSync(path.join(GENERATED, PAGE_REFERENCE)), 'In CI the flag wrote a reference')
})

// ===========================================================================
// @red-is-real-any-suite: the same proof, for a suite kept in project/tests/e2e.
// ===========================================================================
//
// Many generated projects keep their tests in project/tests/e2e/, not in the
// folder the CodeceptJS tasks point at. Typed with no folder, the check must
// find that suite's report on its own.

const SUITE_PROJECT = '/tmp/e2e-generated-suite'
const SUITE = 'project/tests/e2e'
const SUITE_FEATURE = `${SUITE}/features/greeting.feature`
const SUITE_STEPS = `${SUITE}/step_definitions/application_steps.js`
const SUITE_JUNIT = `${SUITE}/_output/junit`
const SUITE_COPY = `cp .config/codeceptjs/codecept.conf.sample.js ${SUITE}/codecept.conf.js`
const SUITE_RUN = `codeceptjs run --config ${SUITE}/codecept.conf.js --grep ${TAG}`

let suite = null

After((test) => {
  if (!owns(test, '@red-is-real-any-suite')) return
  if (suite && suite.closeTerminal) suite.closeTerminal()
  for (const leftover of [SUITE_PROJECT, `${SUITE_PROJECT}.gitconfig`]) fs.rmSync(leftover, { recursive: true, force: true })
  suite = null
})

storyboardStep(Given, 'a generated project keeps its test suite in project/tests/e2e with a test that cannot pass yet', async () => {
  fs.rmSync(SUITE_PROJECT, { recursive: true, force: true })
  renderProject({}, { dst: SUITE_PROJECT })
  fs.symlinkSync('/app/.config/codeceptjs/node_modules', path.join(SUITE_PROJECT, '.config/codeceptjs/node_modules'))
  const gitConfig = `${SUITE_PROJECT}.gitconfig`
  fs.writeFileSync(gitConfig, '[safe]\n\tdirectory = *\n[user]\n\temail = e2e@test.local\n\tname = e2e\n[init]\n\tdefaultBranch = main\n')
  suite = { env: nestedEnv({ GIT_CONFIG_GLOBAL: gitConfig }) }
  delete suite.env.REPORT_DIR
  execSync('git init -q && git add -A && git commit -qm "the generated project"', { cwd: SUITE_PROJECT, env: suite.env })

  for (const [file, body] of [[SUITE_FEATURE, APP_FEATURE_BODY], [SUITE_STEPS, APP_STEPS_BODY]]) {
    fs.mkdirSync(path.join(SUITE_PROJECT, path.dirname(file)), { recursive: true })
    fs.writeFileSync(path.join(SUITE_PROJECT, file), body)
  }
  suite.closeTerminal = await openLocalTerminal(I, { cwd: SUITE_PROJECT, env: suite.env, port: 7721, height: 800 })
  const screen = await card('e2e-suite-writes-its-test', `${SUITE_COPY} && git add -N . && git status --short`)
  for (const said of [`${SUITE}/codecept.conf.js`, SUITE_FEATURE, SUITE_STEPS]) {
    assert.ok(screen.includes(said), `Expected the copy and the new test on screen, with "${said}":\n${screen}`)
  }
  // Twin: the suite's three files are the only change, all under project/tests/e2e.
  const added = execSync('git diff --name-only', { cwd: SUITE_PROJECT, env: suite.env, encoding: 'utf8' }).trim().split('\n')
  assert.deepEqual(added, [`${SUITE}/codecept.conf.js`, SUITE_FEATURE, SUITE_STEPS], 'The suite lives in project/tests/e2e, nothing else changed')
})

storyboardStep(When, 'that suite runs the test and it fails on what it checks', async () => {
  const screen = await card('e2e-suite-test-fails', `${SUITE_RUN}; echo "exit code $?"; ls ${SUITE_JUNIT}`)
  for (const said of ["expected 'Hello, Lambda', got ''", 'exit code 1', 'results-1.xml']) {
    assert.ok(screen.includes(said), `Expected the failed run and its report on screen, with "${said}":\n${screen}`)
  }
  // Twin: the report sits in the suite's own folder, and nowhere else.
  const xml = fs.readFileSync(path.join(SUITE_PROJECT, SUITE_JUNIT, 'results-1.xml'), 'utf8')
  assert.ok(xml.includes(TAG) && xml.includes('<failure'), `The report must hold the ${TAG} scenario and its failure:\n${xml}`)
  assert.ok(!fs.existsSync(path.join(SUITE_PROJECT, APP_JUNIT)), `No report may sit in ${APP_JUNIT}`)
})

storyboardStep(Then, "the check finds that suite's report on its own and accepts the failure", async () => {
  const screen = await card('e2e-suite-gate-accepts', GATE)
  for (const said of ['] bash .config/devsecops/scripts/check-red-is-real.sh @greeting', 'The failure is real: the scenario ran and failed on its own check.', "expected 'Hello, Lambda', got ''"]) {
    assert.ok(screen.includes(said), `Expected the check to find the suite's report with no folder given, with "${said}":\n${screen}`)
  }
  // Twin: throws on any exit code but 0.
  execSync(GATE, { cwd: SUITE_PROJECT, env: suite.env, stdio: 'pipe' })
})

// ===========================================================================
// @agent-run: one entry point runs a task for an assistant, from the root of
// the repository, and keeps the task's own verdict in a file of its own that
// nothing typed after the run can rewrite.
// ===========================================================================

const AGENT = '/tmp/e2e-agent-run'
const RUNNER = 'task -x devsecops:agent:run --'
const LATEST = 'tmp/agent-runs/latest'
const UNIT_GREETING = 'project/tests/unit/greeting.test.js'
const UNIT_SERVICE = 'project/tests/unit/service.test.js'
const NO_CHEAT = 'devsecops:test:check:no-cheat BASE=HEAD'

// The developer's own task, appended to project/Taskfile.yml: what a project
// built on the toolbox adds for its own tests.
const UNIT_TASK = `
  project:test:unit:
    desc: Run the unit tests with Node's built-in test runner
    cmds:
      - node --test {{.CLI_ARGS}}
`
const GREETING_TEST = `const { test } = require('node:test')
const assert = require('node:assert/strict')
const { greeting } = require('../../src/greeting')

test('greets the developer by name', () => {
  assert.equal(greeting('Lambda'), 'Hello, Lambda')
})
`
// The code exists, so the test reaches its own check and fails there: a
// missing module would be a crash, not a RED (see @tdd-cycle).
const GREETING_CODE = `// Not written yet: the test comes first.
module.exports.greeting = () => ''
`
const SERVICE_TEST = `const { test } = require('node:test')

test('the greeting service answers', async () => {
  // The service never answers: this waits for an hour.
  await new Promise(resolve => setTimeout(resolve, 60 * 60 * 1000))
})
`

// Each run's folder is named after its start time and process id; Node's test
// runner times every test, and its stack trace numbers Node's own lines.
const RUN_MASKS = [
  [/tmp\/agent-runs\/\d{8}T\d{6}Z-\d+/g, 'tmp/agent-runs/<run>'],
  [/\(\d+(\.\d+)?ms\)/g, '(<duration>)'],
  [/duration_ms \d+(\.\d+)?/g, 'duration_ms <duration>'],
  [/(node:[\w/]+):\d+:\d+/g, '$1:<line>']
]

let agentRun = null

After((test) => {
  if (!owns(test, '@agent-run')) return
  if (agentRun && agentRun.closeTerminal) agentRun.closeTerminal()
  try { execFileSync('pkill', ['-f', `node --test ${UNIT_SERVICE}`]) } catch (_) {}
  fs.rmSync(AGENT, { recursive: true, force: true })
  agentRun = null
})

// The status file of the latest run, as { task, state, exit_code, log }.
function agentStatus () {
  const file = path.join(AGENT, LATEST, 'status')
  assert.ok(fs.existsSync(file), `The runner left no status file at ${LATEST}/status`)
  return Object.fromEntries(fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(row => {
    const [, key, value] = row.match(/^(\w+):\s?(.*)$/)
    return [key, value]
  }))
}

// The twin of every run card, off camera: the same line run by bash alone, so
// its exit code is the process's own, not text read off a screen. Returns the
// run's status file and its log, read without the colours the tools print.
function agentRunTwin (line, { code, ...expected }, env = {}) {
  const run = spawnSync('bash', ['-c', line], { cwd: AGENT, env: { ...agentRun.env, ...env }, encoding: 'utf8', timeout: 120000 })
  const said = `${run.stdout}${run.stderr}`
  assert.equal(run.status, code, `"${line}" must exit ${code}, got ${run.status}:\n${said}`)
  const status = agentStatus()
  for (const [key, value] of Object.entries(expected)) {
    assert.equal(status[key], value, `The status file must say ${key}: ${value}:\n${JSON.stringify(status)}`)
  }
  const log = path.join(AGENT, status.log)
  assert.ok(fs.existsSync(log), `The status file must point at the run's log, got ${status.log}`)
  return { status, log: stripAnsiEscapeSequences(fs.readFileSync(log, 'utf8')) }
}

const assertScreen = (screen, said) => {
  for (const line of said) assert.ok(screen.includes(line), `Expected the card to show "${line}":\n${screen}`)
}

// ---------------------------------------------------------------------------
// Chapter 1: one entry point, the task's own exit code
// ---------------------------------------------------------------------------

storyboardStep(Given, 'a project has a unit test task, one test still waiting for its code and one test that never ends', async () => {
  fs.rmSync(AGENT, { recursive: true, force: true })
  fs.mkdirSync(AGENT)
  toolboxRepository(AGENT)
  agentRun = { env: nestedEnv() }
  execSync('git add -A && git commit -qm "the toolbox as it stands"', { cwd: AGENT, env: agentRun.env })

  fs.appendFileSync(path.join(AGENT, 'project/Taskfile.yml'), UNIT_TASK)
  fs.mkdirSync(path.join(AGENT, 'project/src'))
  // The toolbox has unit tests of its own there already.
  fs.mkdirSync(path.join(AGENT, 'project/tests/unit'), { recursive: true })
  fs.writeFileSync(path.join(AGENT, 'project/src/greeting.js'), GREETING_CODE)
  fs.writeFileSync(path.join(AGENT, UNIT_GREETING), GREETING_TEST)
  fs.writeFileSync(path.join(AGENT, UNIT_SERVICE), SERVICE_TEST)

  agentRun.closeTerminal = await openLocalTerminal(I, { cwd: AGENT, env: agentRun.env, port: 7697, height: 1000 })
  const screen = await card('agent-run-setup', 'git add -N . && git diff', DIFF_MASKS)
  assertScreen(screen, ['+  project:test:unit:', '+      - node --test {{.CLI_ARGS}}', "+module.exports.greeting = () => ''",
    "+  assert.equal(greeting('Lambda'), 'Hello, Lambda')", '+  await new Promise(resolve => setTimeout(resolve, 60 * 60 * 1000))'])
  const changed = execSync('git diff --name-only', { cwd: AGENT, env: agentRun.env, encoding: 'utf8' }).trim().split('\n')
  assert.deepEqual(changed, ['project/Taskfile.yml', 'project/src/greeting.js', UNIT_GREETING, UNIT_SERVICE])
})

storyboardStep(When, 'the assistant runs a passing check through the runner, and the status file and the shell both say 0', async () => {
  const { log } = agentRunTwin(`${RUNNER} ${NO_CHEAT}`, { code: 0, task: NO_CHEAT, state: 'finished', exit_code: '0' })
  assert.match(log, /No-cheat check completed successfully/, `The log must hold the check's own output:\n${log}`)
  const screen = await card('agent-run-success', `${RUNNER} ${NO_CHEAT}; echo "exit code $?"; cat ${LATEST}/output.log`, RUN_MASKS)
  assertScreen(screen, ['state: finished', 'exit_code: 0', 'exit code 0', 'No-cheat check completed successfully'])
})

storyboardStep(Then, 'the expected RED comes back with the test\'s own exit code, 1', async () => {
  const line = `${RUNNER} project:test:unit -- ${UNIT_GREETING}`
  const { log } = agentRunTwin(line, { code: 1, task: `project:test:unit -- ${UNIT_GREETING}`, state: 'finished', exit_code: '1' })
  for (const said of ['✖ greets the developer by name', "expected: 'Hello, Lambda'", "actual: ''"]) {
    assert.ok(log.includes(said), `The log must say why the test failed, with "${said}":\n${log}`)
  }
  const screen = await card('agent-run-red', `${line}; echo "exit code $?"; cat ${LATEST}/output.log`, RUN_MASKS)
  assertScreen(screen, ['state: finished', 'exit_code: 1', 'exit code 1', '✖ greets the developer by name'])
})

// ---------------------------------------------------------------------------
// Chapter 2: nothing typed after the run can change its verdict
// ---------------------------------------------------------------------------

storyboardStep(Then, 'a refused check stays 1 in the status file, even when a pipe hands the shell a 0', async () => {
  // The cheapest road to green: switch the failing test off.
  fs.writeFileSync(path.join(AGENT, UNIT_GREETING), GREETING_TEST.replace("test('greets", "test.skip('greets"))
  const piped = `${RUNNER} ${NO_CHEAT} | tail -n 2`
  const { log } = agentRunTwin(piped, { code: 0, task: NO_CHEAT, state: 'finished', exit_code: '1' })
  assert.match(log, /a skipped test/, `The log must hold the check's refusal:\n${log}`)
  const screen = await card('agent-run-pipe',
    `grep -n "test.skip" ${UNIT_GREETING} && ${piped}; echo "exit code $?"; cat ${LATEST}/status`, RUN_MASKS)
  assertScreen(screen, ["5:test.skip('greets the developer by name'", 'exit code 0', 'exit_code: 1'])
})

storyboardStep(Then, 'a test that never ends is stopped at the time limit and comes back 124, never 0', async () => {
  const line = `${RUNNER} project:test:unit -- ${UNIT_SERVICE}`
  const limit = { TASK_DEVSECOPS_AGENT_RUN_TIMEOUT: '3' }
  const { log } = agentRunTwin(line, { code: 124, task: `project:test:unit -- ${UNIT_SERVICE}`, state: 'timed-out', exit_code: '124' }, limit)
  assert.match(log, /Interrupted while running/, `The log must show the test stopped by the runner:\n${log}`)
  let left = ''
  try { left = execFileSync('pgrep', ['-af', `node --test ${UNIT_SERVICE}`], { encoding: 'utf8' }) } catch (_) {}
  assert.equal(left, '', `The runner must stop the test it timed out, still running:\n${left}`)

  // On camera, the status file is watched while the run is on: it must say so,
  // with no exit code yet, because a run that never comes back must not read
  // as a success. The card shows Node's own report of the stop, not the whole
  // log: GNU timeout signals the task twice, and Task prints "Signal received"
  // once or twice depending on how the kernel merges the two.
  const seen = []
  const watch = setInterval(() => {
    try {
      const status = agentStatus()
      if (status.task.includes(UNIT_SERVICE)) seen.push(status)
    } catch (_) {}
  }, 100)
  let screen
  try {
    screen = await card('agent-run-timeout',
      `TASK_DEVSECOPS_AGENT_RUN_TIMEOUT=3 ${line}; echo "exit code $?"; grep -A2 "Interrupted while running" ${LATEST}/output.log`, RUN_MASKS)
  } finally {
    clearInterval(watch)
  }
  assertScreen(screen, ['state: timed-out', 'exit_code: 124', 'exit code 124', 'Interrupted while running', `⚠ ${UNIT_SERVICE}`])
  assert.ok(seen.some(status => status.state === 'running' && status.exit_code === ''),
    `While the test ran, the status file must have said "state: running" with no exit code:\n${JSON.stringify(seen)}`)
})

// ===========================================================================
// @own-gitlab: the suite only ever uses the GitLab of its own Compose project.
// ===========================================================================

// Stand-ins, not real stacks: containers of the suite's own image, with the two
// labels Docker Compose puts on every container it starts. The names are on
// the cards, so they are fixed; the run label lists them on camera and removes
// them afterwards, and leaves every other container of the machine alone.
const OWN_RUN = 'io.digital-commons.e2e.run=own-gitlab'
const OWN_SUITE = 'e2e-ours-codeceptjs-1'
const OWN_GITLAB = 'e2e-ours-gitlab-1'
const NEIGHBOUR_GITLAB = 'e2e-neighbour-gitlab-1'
const OWN_LIST = `docker ps --filter label=${OWN_RUN} --format 'table {{.Names}}\\t{{.Label "com.docker.compose.project"}}\\t{{.Label "com.docker.compose.service"}}'`
const ownAsk = (suite) => `docker exec ${suite} node -e "const { composeService } = require('./project/tests/e2e/support/helpers/docker'); ` +
  'try { console.log(composeService(\'gitlab\')) } catch (error) { console.log(error.message) }"'
const OWN_REFUSAL = 'No "gitlab" service is running in the Compose project "e2e-ours".'
const ownSh = (cmd) => execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 })
let ownTerminal = null

function removeOwnGitlabFixture () {
  ownSh(`docker ps -aq --filter label=${OWN_RUN} | xargs -r docker rm -f`)
}

// A container of the suite's own image in `project`, as Compose would label
// it. A suite stand-in also gets the Docker socket and the helper under test.
function startStandIn (project, service, suite = false) {
  const image = ownSh('docker inspect --format \'{{.Config.Image}}\' "$(hostname)"').trim()
  const name = `${project || 'e2e-unlabelled'}-${service}-1`
  ownSh(`docker run -d --init --network none --name ${name} --label ${OWN_RUN} ` +
    `--label com.docker.compose.project=${project} --label com.docker.compose.service=${service} ` +
    `${suite ? '-v /var/run/docker.sock:/var/run/docker.sock ' : ''}-w /app ${image} sleep infinity`)
  if (suite) {
    ownSh(`docker exec ${name} mkdir -p /app/project/tests/e2e/support/helpers`)
    ownSh(`docker cp ${path.join(__dirname, '../helpers/docker.js')} ${name}:/app/project/tests/e2e/support/helpers/docker.js`)
  }
  return name
}

After((test) => {
  if (!owns(test, '@own-gitlab')) return
  if (ownTerminal) ownTerminal()
  ownTerminal = null
  removeOwnGitlabFixture()
})

storyboardStep(Given, 'two Docker Compose projects on the same machine each run a service called gitlab', async () => {
  removeOwnGitlabFixture()
  startStandIn('e2e-ours', 'gitlab')
  startStandIn('e2e-neighbour', 'gitlab')
  startStandIn('e2e-ours', 'codeceptjs', true)
  ownTerminal = await openLocalTerminal(I, { cwd: '/app', env: nestedEnv(), port: 7698, height: 600 })
  const screen = await card('own-gitlab-two-projects', OWN_LIST)
  const listed = ownSh(OWN_LIST).trim().split('\n').slice(1).map(row => row.trim().split(/\s+/))
  assert.deepEqual(listed, [[OWN_SUITE, 'e2e-ours', 'codeceptjs'], [NEIGHBOUR_GITLAB, 'e2e-neighbour', 'gitlab'],
    [OWN_GITLAB, 'e2e-ours', 'gitlab']], `Expected two gitlab services in two projects:\n${listed.join('\n')}`)
  for (const name of [OWN_SUITE, NEIGHBOUR_GITLAB, OWN_GITLAB]) {
    assert.ok(screen.includes(name), `Expected ${name} on the card:\n${screen}`)
  }
})

storyboardStep(When, 'the test suite asks for its GitLab, it gets the one of its own project', async () => {
  const screen = await card('own-gitlab-found', ownAsk(OWN_SUITE))
  assert.equal(ownSh(ownAsk(OWN_SUITE)).trim(), OWN_GITLAB, 'The suite must get the GitLab of its own project')
  assert.ok(screen.split('\n').some(row => row.trim() === OWN_GITLAB), `Expected ${OWN_GITLAB} as the answer on the card:\n${screen}`)
})

storyboardStep(Then, 'with its own GitLab stopped, the test suite refuses to use the neighbour\'s', async () => {
  const screen = await card('own-gitlab-refused', `docker stop ${OWN_GITLAB} && ${ownAsk(OWN_SUITE)}`)
  assert.equal(ownSh(ownAsk(OWN_SUITE)).trim(), OWN_REFUSAL, 'With its own GitLab stopped, the suite must refuse')
  assert.ok(screen.includes(OWN_REFUSAL), `Expected the refusal on the card:\n${screen}`)
  assert.ok(!screen.includes(NEIGHBOUR_GITLAB), `The neighbour's GitLab must not be named on the card:\n${screen}`)
  // Off camera: a suite container whose project label is empty cannot tell its
  // own project, and is refused rather than handed any gitlab at all.
  const unlabelled = startStandIn('', 'codeceptjs', true)
  const answer = ownSh(ownAsk(unlabelled)).trim()
  assert.match(answer, /^Cannot tell the Compose project of this suite/, `An unlabelled suite must be refused:\n${answer}`)
})

// ===========================================================================
// @build-coverage-under-tmp: the build check reads .gitignore against paths
// inside the repository, wherever the repository sits (issue #240).
// ===========================================================================

// Under /tmp on purpose: the .gitignore line `tmp/` must not hide a repository
// that sits there. Fixed, because the prompt of both cards prints it.
const BUILD_ROOT = '/tmp/e2e-build-coverage'
const BUILD_CHECK = 'task devsecops:test:check:build-coverage'
const WEB_SERVICE = '---\nservices:\n  web:\n    build: .\n'
let closeBuildTerminal = null

After((test) => {
  if (!owns(test, '@build-coverage-under-tmp')) return
  if (closeBuildTerminal) closeBuildTerminal()
  closeBuildTerminal = null
  fs.rmSync(BUILD_ROOT, { recursive: true, force: true })
})

storyboardStep(Given, 'a repository under /tmp adds a web service with no build task, and keeps a scratch copy in a tmp folder', async () => {
  fs.rmSync(BUILD_ROOT, { recursive: true, force: true })
  fs.mkdirSync(BUILD_ROOT)
  toolboxRepository(BUILD_ROOT)
  for (const dir of ['project/web', 'project/tmp']) {
    fs.mkdirSync(path.join(BUILD_ROOT, dir))
    fs.writeFileSync(path.join(BUILD_ROOT, dir, 'docker-compose.yml'), WEB_SERVICE)
  }
  const ignored = (file) => spawnSync('git', ['check-ignore', '-q', file], { cwd: BUILD_ROOT }).status === 0
  assert.equal(ignored('project/tmp/docker-compose.yml'), true, 'git must ignore the scratch copy in project/tmp')
  assert.equal(ignored('project/web/docker-compose.yml'), false, 'git must see the new web service')

  closeBuildTerminal = await openLocalTerminal(I, { cwd: BUILD_ROOT, env: nestedEnv(), port: 7699 })
  const screen = await card('build-coverage-under-tmp-setup', 'pwd && git status --short --ignored --untracked-files=all project/web project/tmp')
  for (const said of [BUILD_ROOT, '?? project/web/docker-compose.yml', '!! project/tmp/docker-compose.yml']) {
    assert.ok(screen.includes(said), `Expected "${said}" on the setup card:\n${screen}`)
  }
})

storyboardStep(Then, 'the build check finds the web service, refuses it without its build task, and leaves the scratch copy out', async () => {
  // The twin first, off camera: the same check, read as plain text.
  const run = spawnSync('sh', ['-c', `${BUILD_CHECK} 2>&1`], { cwd: BUILD_ROOT, env: nestedEnv(), encoding: 'utf8', timeout: 120000 })
  const output = stripAnsiEscapeSequences(String(run.stdout))
  assert.ok(output.includes('Missing task: project:build:web'), `The check must refuse the web service under ${BUILD_ROOT}:\n${output}`)
  assert.equal(output.includes('project/tmp/'), false, `The check must leave the scratch copy in project/tmp out:\n${output}`)
  assert.notEqual(run.status, 0, `The check must fail:\n${output}`)

  const screen = await card('build-coverage-under-tmp-verdict', `${BUILD_CHECK}; echo "exit code $?"`)
  for (const said of ['Task found: project:build:gitlab', '✗ project/web/docker-compose.yml', 'Missing task: project:build:web', 'exit code 201']) {
    assert.ok(screen.includes(said), `Expected "${said}" on the verdict card:\n${screen}`)
  }
  assert.equal(screen.includes('project/tmp/'), false, `The scratch copy must not be on the verdict card:\n${screen}`)
})

// ===========================================================================
// @no-cheat-whole-import: the no-cheat guard reads a merge request that
// imports a whole application, and answers in bounded time (issue #373).
// ===========================================================================

// Fixed path: the prompt of both cards prints it.
const IMPORT_ROOT = '/tmp/e2e-no-cheat-import'
const IMPORT_FILES = 500
const IMPORT_LINES = 200
const IMPORT_FEATURE = 'project/tests/e2e/features/02-daily-work/greeting.feature'
// 2 million added lines ran the guard past a job's 1 h timeout; 100,000 took
// 57 s before the guard decided once per file what depends only on the file,
// about 2 s after.
const IMPORT_BOUND_S = 15
const IMPORT_GUARD = `timeout ${IMPORT_BOUND_S} ${GUARD_LAST_COMMIT}`
let closeImportTerminal = null

After((test) => {
  if (!owns(test, '@no-cheat-whole-import')) return
  if (closeImportTerminal) closeImportTerminal()
  closeImportTerminal = null
  fs.rmSync(IMPORT_ROOT, { recursive: true, force: true })
})

const importCommit = (message) => {
  execFileSync('git', ['-C', IMPORT_ROOT, 'add', '-A'], { stdio: 'pipe' })
  execFileSync('git', ['-C', IMPORT_ROOT, 'commit', '--quiet', '-m', message], { stdio: 'pipe' })
}

storyboardStep(Given, 'a merge request imports 500 files of 200 lines, and switches one test off among them', async () => {
  fs.rmSync(IMPORT_ROOT, { recursive: true, force: true })
  fs.mkdirSync(IMPORT_ROOT)
  toolboxRepository(IMPORT_ROOT)
  const feature = path.join(IMPORT_ROOT, IMPORT_FEATURE)
  fs.writeFileSync(feature, FEATURE_BODY)
  importCommit('chore: start from the toolbox')

  fs.writeFileSync(feature, FEATURE_BODY.replace('  @greeting\n', '  @greeting\n  @skip\n'))
  const line = (j) => `const value${j} = ${j} // imported line\n`
  for (let i = 0; i < IMPORT_FILES; i++) {
    const file = path.join(IMPORT_ROOT, `project/app/src/module${i % 50}/file${i}.js`)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, Array.from({ length: IMPORT_LINES }, (_, j) => line(j)).join(''))
  }
  importCommit('feat: import the application')

  closeImportTerminal = await openLocalTerminal(I, { cwd: IMPORT_ROOT, env: nestedEnv(), port: 7719 })
  const screen = await card('no-cheat-whole-import-setup', 'git log -1 --format=%s && git diff --shortstat HEAD~1 && git diff HEAD~1 -- project/tests', DIFF_MASKS)
  for (const said of ['feat: import the application', `${IMPORT_FILES + 1} files changed, ${IMPORT_FILES * IMPORT_LINES + 1} insertions(+)`, '+  @skip']) {
    assert.ok(screen.includes(said), `Expected "${said}" on the setup card:\n${screen}`)
  }
})

storyboardStep(Then, 'the guard reads all 100,001 lines within 15 seconds and names the line that switches the test off', async () => {
  // The twin first, off camera: the same guard, read as plain text.
  const run = spawnSync('sh', ['-c', `${IMPORT_GUARD} 2>&1`], { cwd: IMPORT_ROOT, env: nestedEnv(), encoding: 'utf8' })
  const output = stripAnsiEscapeSequences(String(run.stdout))
  assert.notEqual(run.status, 124, `The guard was still reading after ${IMPORT_BOUND_S} s on ${IMPORT_FILES * IMPORT_LINES + 1} added lines:\n${output}`)
  assert.ok(output.includes(`${IMPORT_FEATURE}:4`), `The guard must name the @skip it reads:\n${output}`)
  assert.notEqual(run.status, 0, `The guard must refuse the change:\n${output}`)

  const screen = await card('no-cheat-whole-import-verdict', `${IMPORT_GUARD}; echo "exit code $?"`)
  for (const said of ['greeting.feature:4', '@skip', 'exit code 201']) {
    assert.ok(screen.includes(said), `Expected "${said}" on the verdict card:\n${screen}`)
  }
})

// ===========================================================================
// @red-evidence: the RED gate counts a failure only when the test reached its
// own check, the tag names one scenario, and the report is whole.
// ===========================================================================
//
// Two real failures from one real run of the toolbox's engine and JUnit
// reporter: one on a refused connection, one on the test's own check. The
// gate is then asked about each, about a tag both tests carry, and about the
// same report cut short.

// Fixed path, not a mkdtemp: the prompt and the report path print it.
const EVIDENCE = '/tmp/e2e-red-evidence'
const EVIDENCE_FEATURE = 'project/tests/e2e/features/greeting.feature'
const EVIDENCE_STEPS = 'project/tests/e2e/support/steps/greeting.js'
const EVIDENCE_REPORT = `${JUNIT_DIR}/results-1.xml`
const REFUSED = 'connect ECONNREFUSED 127.0.0.1:9' // DevSkim: ignore DS162092 -- Port 9 on loopback, picked because nothing listens there.
const UNWRITTEN = "expected 'Hello, Lambda', got ''"
const redGate = (tag) => `task devsecops:test:check:red-is-real -- ${tag}`
// Node prints the line numbers of its own modules (node:net) in a stack
// trace: they move with Node, never with the behaviour a card is about.
const NODE_MASKS = [[/\b(node:[a-z_]+):\d+:\d+/g, '$1:<line>']]

const EVIDENCE_FEATURE_BODY = `Feature: A toolbox that says hello
  @greeting @greeting-service
  Scenario: it asks the greeting service for the text
    Then the greeting service answers
  @greeting @greeting-text
  Scenario: it greets the developer by name
    Then the toolbox greets the developer by name
`

// Port 9 is the "discard" port: nothing listens there, in any container.
// The address is set here, out of the step file the card shows.
const GREETING_SERVICE = 'http://127.0.0.1:9/greeting' // DevSkim: ignore DS162092 -- Port 9 on loopback, picked because nothing listens there.
const EVIDENCE_STEPS_BODY = `/* global Then */
const http = require('http')

// The greeting service the toolbox will ask. Nobody has started it.
const SERVICE = '${GREETING_SERVICE}'
// The greeting itself. Nobody has written it yet.
const greeting = (name) => ''

Then('the greeting service answers', () => new Promise((resolve, reject) => {
  http.get(SERVICE, (answer) => { answer.resume(); resolve() }).on('error', reject)
}))

Then('the toolbox greets the developer by name', () => {
  const actual = greeting('Lambda')
  if (actual !== 'Hello, Lambda') throw new Error(\`expected 'Hello, Lambda', got '\${actual}'\`)
})
`

let evidence = null

const evidenceRun = (cmd) => runIn(EVIDENCE, evidence.env, cmd)
// The gate's verdict line, for an assertion message that quotes nothing else.
const verdict = (output) => stripAnsiEscapeSequences(output).split('\n').find(line => /[✅❌]/.test(line)) || '(no verdict)'

After((test) => {
  if (!owns(test, '@red-evidence')) return
  if (evidence && evidence.closeTerminal) evidence.closeTerminal()
  fs.rmSync(EVIDENCE, { recursive: true, force: true })
  evidence = null
})

storyboardStep(Given, 'a developer writes one test that needs a service nobody started, and one that checks a greeting nobody wrote', async () => {
  copyFrameworkWithEngine(EVIDENCE)
  // The real engine and the repository's JUnit reporter; no browser, and only
  // the probe's steps, so no other story's hook runs in the nested launch.
  fs.appendFileSync(path.join(EVIDENCE, CONFIG), '\nexports.config.helpers = {}\nexports.config.include = {}\n' +
    "exports.config.gherkin.steps = ['./support/steps/greeting.js']\n" +
    "exports.config.plugins = { junit: { require: './support/junit-reporter.js', enabled: true } }\n")
  fs.writeFileSync(path.join(EVIDENCE, EVIDENCE_FEATURE), EVIDENCE_FEATURE_BODY)
  fs.writeFileSync(path.join(EVIDENCE, EVIDENCE_STEPS), EVIDENCE_STEPS_BODY)
  evidence = { env: nestedEnv() }
  evidence.run = `TASK_CODECEPTJS_FEATURES=./features/greeting.feature ${engineCommand(EVIDENCE, evidence.env)}`

  evidence.closeTerminal = await openLocalTerminal(I, { cwd: EVIDENCE, env: evidence.env, port: 7702, height: 1500 })
  const screen = await card('red-evidence-two-tests', `cat ${EVIDENCE_FEATURE} ${EVIDENCE_STEPS}`)
  for (const said of ['@greeting @greeting-service', '@greeting @greeting-text', "const SERVICE = 'http://127.0.0.1:9/greeting'", "const greeting = (name) => ''"]) { // DevSkim: ignore DS162092 -- Port 9 on loopback, picked because nothing listens there.
    assert.ok(screen.includes(said), `Expected the two tests on screen, with "${said}":\n${screen}`)
  }
})

storyboardStep(When, 'both tests run and fail, one on the refused connection and one on its own check', async () => {
  const screen = await card('red-evidence-both-fail', `${evidence.run}; echo "exit code $?"; ls ${JUNIT_DIR}`, NODE_MASKS)
  for (const said of [REFUSED, UNWRITTEN, 'exit code 1', 'results-1.xml']) {
    assert.ok(screen.includes(said), `Expected both failures and the report on screen, with "${said}":\n${screen}`)
  }
  const xml = fs.readFileSync(path.join(EVIDENCE, EVIDENCE_REPORT), 'utf8')
  for (const message of [REFUSED, UNWRITTEN]) {
    assert.ok(xml.includes(`<failure message="${message}"`), `The report must record the failure "${message}":\n${xml}`)
  }
})

storyboardStep(Then, 'the toolbox refuses the failure caused by the refused connection', async () => {
  // The twin first, off camera: a wrong verdict fails here, before any card
  // can record it as the reference.
  const gate = evidenceRun(redGate('@greeting-service'))
  assert.notEqual(gate.code, 0, `The gate must refuse a failure caused by a refused connection; verdict: ${verdict(gate.output)}`)
  assert.match(gate.output, /stopped before its own check/)
  const screen = await card('red-evidence-connection-refused', redGate('@greeting-service'))
  for (const said of ['stopped before its own check', REFUSED, 'Failed to run task "devsecops:test:check:red-is-real"']) {
    assert.ok(screen.includes(said), `Expected the gate to refuse the refused connection, with "${said}":\n${screen}`)
  }
})

storyboardStep(Then, "the toolbox accepts the failure on the test's own check", async () => {
  const gate = evidenceRun(redGate('@greeting-text'))
  assert.equal(gate.code, 0, `The gate must accept the failure on the test's own check; verdict: ${verdict(gate.output)}`)
  const screen = await card('red-evidence-own-check', redGate('@greeting-text'))
  for (const said of ['The failure is real: the scenario ran and failed on its own check.', UNWRITTEN]) {
    assert.ok(screen.includes(said), `Expected the gate to accept the failure, with "${said}":\n${screen}`)
  }
})

storyboardStep(Then, 'a tag that names both tests is refused', async () => {
  const gate = evidenceRun(redGate('@greeting'))
  assert.notEqual(gate.code, 0, `The gate must refuse a tag that names two scenarios; verdict: ${verdict(gate.output)}`)
  assert.match(gate.output, /names 2 scenarios/)
  const screen = await card('red-evidence-ambiguous-tag', redGate('@greeting'))
  for (const said of ['The tag @greeting names 2 scenarios', 'it asks the greeting service for the text @greeting @greeting-service',
    'it greets the developer by name @greeting @greeting-text']) {
    assert.ok(screen.includes(said), `Expected the gate to list both scenarios, with "${said}":\n${screen}`)
  }
})

storyboardStep(Then, 'a report cut short is refused, even though the failure is still in it', async () => {
  const screen = await card('red-evidence-report-cut-short',
    `truncate -s -20 ${EVIDENCE_REPORT} && tail -n 3 ${EVIDENCE_REPORT}; echo; ${redGate('@greeting-text')}`)
  const xml = fs.readFileSync(path.join(EVIDENCE, EVIDENCE_REPORT), 'utf8')
  assert.ok(xml.includes(`<failure message="${UNWRITTEN}"`), `The cut report must still hold the failure:\n${xml}`)
  assert.equal(xml.trimEnd().endsWith('</testsuites>'), false, `The report must be cut short:\n${xml}`)
  for (const said of [UNWRITTEN, 'is not a whole JUnit report', 'Failed to run task "devsecops:test:check:red-is-real"']) {
    assert.ok(screen.includes(said), `Expected the gate to refuse the cut report, with "${said}":\n${screen}`)
  }
  const gate = evidenceRun(redGate('@greeting-text'))
  assert.notEqual(gate.code, 0, `The gate must refuse a report cut short; verdict: ${verdict(gate.output)}`)
})

const UNDEFINED_FIXTURE = '/tmp/e2e-red-undefined-step'
const UNDEFINED_TAG = '@greeting-missing'
const UNDEFINED_FEATURE = `Feature: A greeting
  ${UNDEFINED_TAG}
  Scenario: the application greets Ada
    Then the application greets Ada
`
const DEFINED_GREETING = `/* global Then */
const greeting = () => ''

Then('the application greets Ada', () => {
  if (greeting() !== 'Hello, Ada') throw new Error("expected 'Hello, Ada', got ''")
})
`
let undefinedStep = null

After((test) => {
  if (!owns(test, '@red-undefined-step')) return
  if (undefinedStep && undefinedStep.closeTerminal) undefinedStep.closeTerminal()
  fs.rmSync(UNDEFINED_FIXTURE, { recursive: true, force: true })
  undefinedStep = null
})

storyboardStep(Given, 'a greeting scenario has no matching step definition', async () => {
  copyFrameworkWithEngine(UNDEFINED_FIXTURE)
  fs.appendFileSync(path.join(UNDEFINED_FIXTURE, CONFIG), '\nexports.config.helpers = {}\nexports.config.include = {}\n' +
    "exports.config.gherkin.steps = ['./support/steps/greeting.js']\n" +
    "exports.config.plugins = { junit: { require: './support/junit-reporter.js', enabled: true } }\n")
  fs.writeFileSync(path.join(UNDEFINED_FIXTURE, EVIDENCE_FEATURE), UNDEFINED_FEATURE)
  fs.writeFileSync(path.join(UNDEFINED_FIXTURE, EVIDENCE_STEPS), '// The greeting step has not been registered.\n')
  undefinedStep = { env: nestedEnv() }
  undefinedStep.run = `TASK_CODECEPTJS_FEATURES=./features/greeting.feature ${engineCommand(UNDEFINED_FIXTURE, undefinedStep.env)}`
  undefinedStep.closeTerminal = await openLocalTerminal(I, { cwd: UNDEFINED_FIXTURE, env: undefinedStep.env, port: 7724, height: 1500 })
  const screen = await card('undefined-step-setup', `cat ${EVIDENCE_FEATURE} ${EVIDENCE_STEPS}`)
  assert.ok(screen.includes('Then the application greets Ada'))
  assert.ok(screen.includes('The greeting step has not been registered.'))
})

storyboardStep(Then, 'the toolbox refuses the missing step as proof of a failing application', async () => {
  const run = runIn(UNDEFINED_FIXTURE, undefinedStep.env, undefinedStep.run)
  assert.notEqual(run.code, 0, 'The scenario with no matching step must fail')
  const xml = fs.readFileSync(path.join(UNDEFINED_FIXTURE, EVIDENCE_REPORT), 'utf8')
  assert.ok(xml.includes('<failure message="No steps matching '), 'The real engine must record the missing step')
  const gate = runIn(UNDEFINED_FIXTURE, undefinedStep.env, redGate(UNDEFINED_TAG))
  assert.notEqual(gate.code, 0, 'A missing step definition must be refused')
  assert.match(gate.output, /stopped before its own check/)
  const screen = await card('undefined-step-refused', `${undefinedStep.run}; ${redGate(UNDEFINED_TAG)}`)
  assert.ok(screen.includes('No steps matching'))
  assert.ok(screen.includes('stopped before its own check'))
})

storyboardStep(When, 'the developer defines the step that checks the greeting', async () => {
  fs.writeFileSync(path.join(UNDEFINED_FIXTURE, EVIDENCE_STEPS), DEFINED_GREETING)
  const screen = await card('undefined-step-registered', `cat ${EVIDENCE_STEPS}`)
  assert.ok(screen.includes("Then('the application greets Ada'"))
  assert.ok(screen.includes("expected 'Hello, Ada', got ''"))
})

storyboardStep(Then, 'the toolbox accepts the greeting assertion as a real failure', async () => {
  const run = runIn(UNDEFINED_FIXTURE, undefinedStep.env, undefinedStep.run)
  assert.notEqual(run.code, 0, 'The implemented step must reach the failing greeting assertion')
  const xml = fs.readFileSync(path.join(UNDEFINED_FIXTURE, EVIDENCE_REPORT), 'utf8')
  assert.ok(xml.includes("expected 'Hello, Ada', got ''"))
  assert.equal(xml.includes('No steps matching'), false)
  const gate = runIn(UNDEFINED_FIXTURE, undefinedStep.env, redGate(UNDEFINED_TAG))
  assert.equal(gate.code, 0, 'A failure on the greeting assertion must be accepted')
  const screen = await card('undefined-step-real-failure', `${undefinedStep.run}; ${redGate(UNDEFINED_TAG)}`)
  assert.ok(screen.includes("expected 'Hello, Ada', got ''"))
  assert.ok(screen.includes('The failure is real'))
})
