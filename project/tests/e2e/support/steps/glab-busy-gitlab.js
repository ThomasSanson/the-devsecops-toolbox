/* global inject After Given Then */
/**
 * @glab-version-busy-gitlab: the glab installer prints the installed glab's
 * version at once, even in a project whose GitLab makes every client wait
 * (issue #375). Inside a project, glab looks the project up on its remote's
 * GitLab before it prints anything, and only when it runs in a terminal: the
 * off-camera twin gets one through script(1). One local terminal, two cards.
 */

const fs = require('fs')
const http = require('http')
const path = require('path')
const { execFileSync, spawnSync } = require('child_process')
const { stripAnsiEscapeSequences } = require('../helpers/docker')
const { toolboxRepository } = require('../helpers/frameworkCopy')
const { openLocalTerminal } = require('../helpers/localTerminal')
const { captureTerminalFrame, clearTerminal, terminalCard, terminalScreenText, waitForPromptReturn } = require('../terminal/capture')
const { storyboardStep, addStoryboardFrame } = require('../../../../../.config/codeceptjs/storyboard')

const { I } = inject()

// Fixed paths and ports: the prompt and the remote rows print them.
const ROOT = '/tmp/e2e-glab-busy-gitlab'
const GLAB_CONFIG = '/tmp/e2e-glab-busy-gitlab-config'
const TERMINAL_PORT = 7720
const GITLAB = 'localhost:7721' // DevSkim: ignore DS162092 -- The test's own GitLab, inside the suite container.
const REMOTE = `http://${GITLAB}/acme/widgets.git` // DevSkim: ignore DS137138 -- The test's own GitLab, never a deployed endpoint.
const STALL_S = 5
const BOUND_S = 15
// The cards show only what a developer types: the bound and the exit code are
// the off-camera twin's to check.
const VERSION_LINE = 'glab --version'
const INSTALL_LINE = 'task glab:install'
// glab's version and build commit move with every Renovate bump.
const VERSION_MASK = [[/\d+\.\d+\.\d+/g, 'X.Y.Z'], [/\(([0-9a-f]{7,40})\)/g, '(<commit>)']]

const owns = (test, tag) => Boolean(test && test.tags && test.tags.includes(tag))

let gitlab = null
let closeTerminal = null

After((test) => {
  if (!owns(test, '@glab-version-busy-gitlab')) return
  if (closeTerminal) closeTerminal()
  closeTerminal = null
  if (gitlab) gitlab.stop()
  gitlab = null
  fs.rmSync(ROOT, { recursive: true, force: true })
  fs.rmSync(GLAB_CONFIG, { recursive: true, force: true })
})

// A GitLab that never answers, and records what it was asked.
function startStalledGitlab () {
  const asked = []
  const server = http.createServer((req) => { asked.push(req.url) })
  server.listen(Number(GITLAB.split(':')[1]))
  const stop = () => {
    server.closeAllConnections()
    server.close()
  }
  return { asked, stop }
}

// A developer's machine: none of the suite's, the runner's or glab's own settings.
function developerEnv () {
  const env = {}
  for (const [name, value] of Object.entries(process.env)) {
    if (!/^(CI|CI_.*|GITLAB_.*|GLAB_.*|TASK_E2E_.*|TASK_CODECEPTJS_.*|TASK_GLAB_.*)$/.test(name)) env[name] = value
  }
  return { ...env, GLAB_CONFIG_DIR: GLAB_CONFIG }
}

function expectOnScreen (screen, said, card) {
  for (const text of said) {
    if (!screen.includes(text)) throw new Error(`Expected the ${card} card to show ${JSON.stringify(text)}:\n${screen}`)
  }
}

storyboardStep(Given, 'a project whose GitLab holds every request, where glab gets no answer within 5 seconds', async () => {
  fs.rmSync(ROOT, { recursive: true, force: true })
  fs.mkdirSync(ROOT)
  toolboxRepository(ROOT)
  execFileSync('git', ['-C', ROOT, 'remote', 'add', 'origin', REMOTE], { stdio: 'pipe' })
  // glab already installed, as on a developer's machine: the suite's image has
  // none. From /, so this run never meets the stalled GitLab.
  const install = spawnSync('bash', [path.join(ROOT, '.config/glab/install.sh')], { cwd: '/', encoding: 'utf8' })
  if (install.status !== 0) throw new Error(`Could not install glab:\n${install.stdout}${install.stderr}`)
  // Signed in to that GitLab: glab looks a project up only on a host it knows.
  // No update check: it asks gitlab.com, which answers 429 to CI runners and
  // glab then sleeps out Retry-After (journeyContainer.js does the same).
  fs.rmSync(GLAB_CONFIG, { recursive: true, force: true })
  fs.mkdirSync(GLAB_CONFIG, { mode: 0o700 })
  fs.writeFileSync(path.join(GLAB_CONFIG, 'config.yml'),
    `check_update: false\nhosts:\n  ${GITLAB}:\n    api_protocol: http\n    token: not-a-real-token\n`, { mode: 0o600 })
  gitlab = startStalledGitlab()

  closeTerminal = await openLocalTerminal(I, { cwd: ROOT, env: developerEnv(), port: TERMINAL_PORT })
  // The card is taken while glab still waits, then Ctrl+C gives the prompt back.
  await clearTerminal(I)
  I.type(VERSION_LINE)
  I.pressKey('Enter')
  await I.wait(STALL_S)
  const screen = await terminalScreenText(I)
  if (!gitlab.asked.length) throw new Error(`Expected glab to ask the stalled GitLab:\n${screen}`)
  if (/glab version|\d+\.\d+\.\d+/.test(screen)) throw new Error(`Expected glab to print nothing while it waits on the stalled GitLab:\n${screen}`)
  await addStoryboardFrame(I, await captureTerminalFrame(I, 'glab-busy-gitlab-stalled', { fromMarker: VERSION_LINE }))
  I.pressKey(['Control', 'c'])
  await waitForPromptReturn(I, `Ctrl+C on ${VERSION_LINE}`, 10000)
})

storyboardStep(Then, "the glab installer prints glab's version within 15 seconds, without asking the stalled GitLab", async () => {
  // The twin first, off camera, in a terminal of its own: glab asks the remote
  // only when it runs in one.
  const before = gitlab.asked.length
  const run = spawnSync('script', ['-qec', `timeout ${BOUND_S} ${INSTALL_LINE}`, '/dev/null'], { cwd: ROOT, env: developerEnv(), encoding: 'utf8' })
  const output = stripAnsiEscapeSequences(String(run.stdout))
  if (run.status === 124) throw new Error(`The glab installer was still waiting on the stalled GitLab after ${BOUND_S} s:\n${output}`)
  if (run.status !== 0) throw new Error(`Expected the glab installer to succeed, it exited ${run.status}:\n${output}`)
  if (!output.includes('glab is already installed.')) throw new Error(`Expected the installer to find glab installed:\n${output}`)
  const asked = gitlab.asked.slice(before)
  if (asked.length) throw new Error(`Expected the installer to ask the stalled GitLab nothing, it asked:\n${asked.join('\n')}`)

  const screen = await terminalCard(I, 'glab-busy-gitlab-version', INSTALL_LINE, { mask: VERSION_MASK })
  expectOnScreen(screen, ['glab is already installed.', 'glab installation complete.'], 'installer')
})
