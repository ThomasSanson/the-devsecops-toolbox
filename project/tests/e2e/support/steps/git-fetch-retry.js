/* global inject After Given Then */
/**
 * @git-fetch-retry: the git fetch of the CI init tries again when gitlab.com
 * leaves a connection unanswered (issue #400). The stand-in gitlab.com
 * accepts its first connection and never answers it, then serves a bare
 * repository as plain files, which git reads with its "dumb" HTTP protocol.
 * Each try is bounded at 2 s here instead of 20 s. One local terminal, one
 * card.
 */

const fs = require('fs')
const http = require('http')
const path = require('path')
const { execFileSync } = require('child_process')
const { toolboxRepository } = require('../helpers/frameworkCopy')
const { openLocalTerminal } = require('../helpers/localTerminal')
const { terminalCard } = require('../terminal/capture')
const { storyboardStep } = require('../../../../../.config/codeceptjs/storyboard')

const { I } = inject()

// Fixed paths and ports: the prompt and the fetch rows print them.
const ROOT = '/tmp/e2e-git-fetch-retry'
const PROJECT = path.join(ROOT, 'project')
const SERVED = path.join(ROOT, 'served')
const TERMINAL_PORT = 7723
const GITLAB_PORT = 7724
const REMOTE = `http://localhost:${GITLAB_PORT}/acme/widgets.git` // DevSkim: ignore DS162092,DS137138 -- The test's own stand-in, never a deployed endpoint.
const FETCH_LINE = 'task dev:fetch-git-data'
const TRY_SECONDS = '2'

const owns = (test, tag) => Boolean(test && test.tags && test.tags.includes(tag))

let gitlab = null
let closeTerminal = null

After((test) => {
  if (!owns(test, '@git-fetch-retry')) return
  if (closeTerminal) closeTerminal()
  closeTerminal = null
  if (gitlab) gitlab.stop()
  gitlab = null
  fs.rmSync(ROOT, { recursive: true, force: true })
})

function git (cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
}

// A bare repository with one branch and one tag, ready to be served as files.
function servedRepository () {
  const work = path.join(ROOT, 'work')
  fs.mkdirSync(work)
  git(work, 'init', '--quiet', '--initial-branch=main')
  git(work, '-c', 'user.name=Developer', '-c', 'user.email=developer@example.org', 'commit', '--quiet', '--allow-empty', '-m', 'first')
  git(work, 'tag', '1.0.0')
  const bare = path.join(SERVED, 'acme', 'widgets.git')
  git(ROOT, 'clone', '--quiet', '--bare', work, bare)
  git(bare, 'update-server-info')
}

// Accepts every connection, leaves the first one unanswered, then serves the
// files under SERVED.
function startGitlab () {
  let connections = 0
  const server = http.createServer((request, response) => {
    if (request.socket.unanswered) return
    const file = path.join(SERVED, decodeURIComponent(new URL(request.url, 'http://localhost').pathname)) // DevSkim: ignore DS162092,DS137138 -- Only parses the path the test's own stand-in server received.
    if (!file.startsWith(SERVED) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      response.writeHead(404)
      response.end()
      return
    }
    response.writeHead(200, { 'Content-Type': 'application/octet-stream' })
    response.end(fs.readFileSync(file))
  })
  server.on('connection', (socket) => {
    connections += 1
    socket.unanswered = connections === 1
  })
  // IPv4 loopback only: git, refused on the IPv6 loopback, goes straight to
  // the IPv4 one, so each try opens exactly one connection here.
  server.listen(GITLAB_PORT, '127.0.0.1') // DevSkim: ignore DS162092 -- The test's own stand-in gitlab.com on loopback.
  const stop = () => {
    server.closeAllConnections()
    server.close()
  }
  return { connections: () => connections, stop }
}

// A developer's shell, with the try bounded at 2 s to keep the card short.
function fetchEnv () {
  const env = {}
  for (const [name, value] of Object.entries(process.env)) {
    if (!/^(CI|CI_.*|GITLAB_.*|TASK_E2E_.*|TASK_CODECEPTJS_.*|TASK_DEV_.*)$/.test(name)) env[name] = value
  }
  return { ...env, TASK_DEV_GIT_FETCH_TIMEOUT: TRY_SECONDS, GIT_TERMINAL_PROMPT: '0' }
}

function expectOnScreen (screen, said) {
  for (const text of said) {
    if (!screen.includes(text)) throw new Error(`Expected the fetch card to show ${JSON.stringify(text)}:\n${screen}`)
  }
}

storyboardStep(Given, 'a project whose gitlab.com leaves the first connection unanswered', async () => {
  fs.rmSync(ROOT, { recursive: true, force: true })
  fs.mkdirSync(ROOT)
  servedRepository()
  // A copy of the toolbox, as a new repository whose remote is the stand-in.
  fs.mkdirSync(PROJECT)
  toolboxRepository(PROJECT)
  git(PROJECT, 'remote', 'add', 'origin', REMOTE)
  gitlab = startGitlab()
  closeTerminal = await openLocalTerminal(I, { cwd: PROJECT, env: fetchEnv(), port: TERMINAL_PORT })
})

storyboardStep(Then, 'task dev:fetch-git-data says the first try got no answer, and the second fetches the branches and tags', async () => {
  const screen = await terminalCard(I, 'git-fetch-retry-second-try', FETCH_LINE)
  expectOnScreen(screen, [
    `attempt 1/3 failed with exit code 124 (124: no answer within ${TRY_SECONDS} s)`,
    'Git data fetch completed successfully'
  ])
  if (screen.includes('attempt 2/3')) throw new Error(`Expected the second try to pass:\n${screen}`)
  if (gitlab.connections() < 2) throw new Error(`Expected a second connection to the stand-in gitlab.com, got ${gitlab.connections()}`)
  if (!/origin\/main/.test(git(PROJECT, 'branch', '--remotes'))) throw new Error('Expected the second try to fetch origin/main')
  if (!/1\.0\.0/.test(git(PROJECT, 'tag', '--list'))) throw new Error('Expected the second try to fetch the 1.0.0 tag')
})
