/**
 * Every CI job starts with dev:init:ci, which fetches the branches and tags
 * from gitlab.com. On 14/12/2026 the network between the runners and
 * gitlab.com dropped some connections for 22 minutes: each dropped fetch
 * waited about 132 s, then failed its job (issue #400). A new connection
 * takes another port, so often another path, and a second try goes through.
 *
 * These tests run the real fetch-git-data task, from a throwaway Taskfile
 * that includes the toolbox's own, in a throwaway repository whose origin is
 * a local server. The server accepts the connection and never answers, the
 * way gitlab.com went silent. In the second test it stays silent once, then
 * serves a real repository. Each try is bounded at 2 s instead of 20 s to
 * keep the tests short. Run in the suite's container, where /workspace holds
 * the repository:
 *
 *   node --test project/tests/unit/git-fetch-retry.test.js
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const http = require('http')
const os = require('os')
const path = require('path')
const { execFileSync, spawn } = require('child_process')

const REPO = fs.existsSync('/workspace/.config/dev/Taskfile.yml') ? '/workspace' : path.resolve(__dirname, '../../..')
// Without the retry, a silent server keeps the task waiting past this limit.
const DEADLINE_MS = 30000

function git (cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
}

// The task runs in a process group of its own: at the deadline the whole group
// is killed, git with it. Killing task alone would leave git waiting on the
// silent server with the output pipes open, and the run would never end.
function run (cmd, args, env, cwd) {
  return new Promise(resolve => {
    const child = spawn(cmd, args, { env, cwd, stdio: ['ignore', 'pipe', 'pipe'], detached: true })
    let out = ''
    let killed = false
    const killGroup = () => {
      killed = true
      try { process.kill(-child.pid, 'SIGKILL') } catch (_) {} // The group is already gone.
    }
    const deadline = setTimeout(killGroup, DEADLINE_MS)
    child.stdout.on('data', chunk => { out += chunk })
    child.stderr.on('data', chunk => { out += chunk })
    child.on('error', error => {
      clearTimeout(deadline)
      resolve({ code: -1, out: `${out}${error.message}` })
    })
    child.on('close', (code, signal) => {
      clearTimeout(deadline)
      resolve({ code, signal: killed ? 'SIGKILL' : signal, out })
    })
  })
}

// A bare repository served as plain files: git falls back to its "dumb" HTTP
// protocol when the answer to info/refs is not the smart one.
function servedRepository (dir) {
  const work = path.join(dir, 'work')
  fs.mkdirSync(work)
  git(work, 'init', '--quiet', '--initial-branch=main')
  git(work, '-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '--quiet', '--allow-empty', '-m', 'first')
  git(work, 'tag', 'fetched-tag')
  const bare = path.join(dir, 'served', 'project.git')
  git(dir, 'clone', '--quiet', '--bare', work, bare)
  git(bare, 'update-server-info')
  return path.join(dir, 'served')
}

// Accepts every connection, stays silent on the first `silentConnections`,
// then serves the files under `root`.
function startServer (silentConnections, root) {
  const sockets = []
  const server = http.createServer((request, response) => {
    if (request.socket.silent) return
    const file = path.join(root, decodeURIComponent(new URL(request.url, 'http://localhost').pathname)) // DevSkim: ignore DS162092,DS137138 -- Only parses the path the test's own stand-in server received.
    if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      response.writeHead(404)
      response.end()
      return
    }
    response.writeHead(200, { 'Content-Type': 'application/octet-stream' })
    response.end(fs.readFileSync(file))
  })
  server.on('connection', socket => {
    sockets.push(socket)
    socket.silent = sockets.length <= silentConnections
  })
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ // DevSkim: ignore DS162092 -- The test's own stand-in gitlab.com on loopback.
    url: `http://127.0.0.1:${server.address().port}/project.git`,
    connections: () => sockets.length,
    close: () => {
      for (const socket of sockets) socket.destroy()
      server.close()
    }
  })))
}

function sandbox (url) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'git-fetch-retry-'))
  const project = path.join(dir, 'project')
  fs.mkdirSync(project)
  git(project, 'init', '--quiet', '--initial-branch=main')
  git(project, 'remote', 'add', 'origin', url)
  fs.writeFileSync(path.join(dir, 'Taskfile.yml'), [
    "version: '3'",
    'includes:',
    `  dev: { taskfile: ${REPO}/.config/dev/Taskfile.yml, dir: ${project} }`,
    'tasks:',
    '  fetch:',
    '    cmds: [{ task: dev:fetch-git-data }]',
    ''
  ].join('\n'))
  const env = { ...process.env, TASK_DEV_GIT_FETCH_TIMEOUT: '2', GIT_TERMINAL_PROMPT: '0' }
  return { dir, project, fetch: () => run('task', ['-d', dir, 'fetch'], env, dir) }
}

test('@git-fetch-retry a silent gitlab.com fails the fetch after three bounded tries, one log line each', async () => {
  const server = await startServer(Infinity, '/nonexistent')
  const box = sandbox(server.url)
  try {
    const started = Date.now()
    const result = await box.fetch()
    const seconds = (Date.now() - started) / 1000
    assert.notEqual(result.signal, 'SIGKILL', `The fetch was still waiting after ${DEADLINE_MS / 1000} s: each try must give up on its own.\n${result.out}`)
    assert.notEqual(result.code, 0, `Three silent tries must fail the job:\n${result.out}`)
    assert.equal(server.connections(), 3, `The task must try exactly three times:\n${result.out}`)
    for (const attempt of [1, 2, 3]) {
      assert.match(result.out, new RegExp(`attempt ${attempt}/3 failed`), `Try ${attempt} must leave a log line:\n${result.out}`)
    }
    assert.ok(seconds < 15, `Three tries of 2 s must end well before 15 s, took ${seconds} s`)
  } finally {
    server.close()
    fs.rmSync(box.dir, { recursive: true, force: true })
  }
})

test('@git-fetch-retry a fetch that goes silent once passes on its second try', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'git-fetch-served-'))
  const server = await startServer(1, servedRepository(dir))
  const box = sandbox(server.url)
  try {
    const result = await box.fetch()
    assert.notEqual(result.signal, 'SIGKILL', `The fetch was still waiting after ${DEADLINE_MS / 1000} s: the silent try must give up on its own.\n${result.out}`)
    assert.equal(result.code, 0, `The second try must fetch the repository:\n${result.out}`)
    assert.match(result.out, /attempt 1\/3 failed/, `The silent first try must leave a log line:\n${result.out}`)
    assert.doesNotMatch(result.out, /attempt 2\/3 failed/, `The second try must pass:\n${result.out}`)
    assert.match(git(box.project, 'tag', '--list'), /fetched-tag/, 'The tags must be fetched')
    assert.match(git(box.project, 'branch', '--remotes'), /origin\/main/, 'The branches must be fetched')
  } finally {
    server.close()
    fs.rmSync(box.dir, { recursive: true, force: true })
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
