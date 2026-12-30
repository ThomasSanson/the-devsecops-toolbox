/**
 * `task devsecops:init` keeps each automation token for the jobs that use it:
 * GitLab gives a CI/CD variable kept for an environment only to the jobs that
 * name it. The order matters for a project that already has its tokens: while
 * the jobs of its default branch name no environment, a token kept for one
 * would no longer reach the release.
 *
 * These tests run the real task against a stand-in GitLab on loopback that
 * keeps the tokens, the variables and the jobs of the default branch, and
 * answers the way GitLab does, down to the 409 for a variable with two copies.
 * The self-healing storyboard checks the same order on a real GitLab. Run in
 * the suite's container, where /workspace holds the repository:
 *
 *   node --test project/tests/unit/token-environment.test.js
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const http = require('http')
const os = require('os')
const path = require('path')
const { execFileSync, spawn } = require('child_process')

const REPO = fs.existsSync('/workspace/.config/glab/Taskfile.yml') ? '/workspace' : path.resolve(__dirname, '../../..')
const NAME = 'TASK_COMMITIZEN_TOKEN'
const HOST = 'gitlab.test'
// The test image has no glab: this one sends `glab api` to the stand-in GitLab
// and, like the real one, prints the answer and fails on an HTTP error.
const GLAB = `#!/usr/bin/env node
const args = process.argv.slice(3)
const option = name => args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : undefined
const [method, , input] = ['--method', '--hostname', '--input', '-H'].map(option)
const body = input && require('fs').readFileSync(0)
const headers = { 'private-token': process.env.GITLAB_TOKEN }
fetch(process.env.STAND_IN_API + args[0], { method, body, headers }).then(async response => {
  process.stdout.write(await response.text())
  process.exitCode = response.ok ? 0 : 1
})
`
const DEVELOPER = 'developer-token-for-the-test'
const PROJECT = `/api/v4/projects/${encodeURIComponent('group/project')}`

const EARLIER_JOBS = [{ name: 'plan', environment: null }, { name: 'code', environment: null }, { name: 'release', environment: null }]
const UPDATED_JOBS = EARLIER_JOBS.map(job => job.name === 'code' ? job : { ...job, environment: 'release' })
const VALID = jobs => ({ valid: true, errors: [], jobs })
const NO_PIPELINE = { valid: false, errors: ['Please provide content of .gitlab-ci.yml'], jobs: null }
const BROKEN_PIPELINE = { valid: false, errors: ['jobs config should contain at least one visible job'], jobs: null }

const NOT_FOUND = [404, { message: '404 Not Found' }]

function token (id) {
  return { id, name: NAME, active: true, revoked: false, access_level: 40, scopes: ['api', 'write_repository'], created_at: `2026-01-01T00:00:${id}Z`, token: `value-of-token-${id}` }
}

function variable (environment, value) {
  return { key: NAME, value, masked: true, protected: true, hidden: false, environment_scope: environment }
}

// What GitLab answers about a variable: never the value of a hidden one.
function shown (found) {
  return found.hidden ? { ...found, value: null } : found
}

// The variable the request means: GitLab wants the environment when the name
// alone leaves a choice.
function findVariables (state, url) {
  const wanted = url.searchParams.get('filter[environment_scope]')
  return state.variables.filter(v => wanted === null || v.environment_scope === wanted)
}

const VARIABLE_ACTIONS = {
  GET: (state, found) => [200, shown(found)],
  PUT: (state, found, body) => {
    Object.assign(found, body, { masked: String(body.masked) === 'true', protected: String(body.protected) === 'true' })
    return [200, shown(found)]
  },
  DELETE: (state, found) => {
    state.variables.splice(state.variables.indexOf(found), 1)
    return [204, null]
  }
}

function oneVariable (state, { method, url, body }) {
  const found = findVariables(state, url)
  if (found.length > 1) return [409, { message: "There are multiple variables with provided parameters. Please use 'filter[environment_scope]'" }]
  return found.length ? VARIABLE_ACTIONS[method](state, found[0], body) : NOT_FOUND
}

const ROUTES = {
  [`GET ${PROJECT}`]: () => [200, { ci_config_path: '', permissions: { project_access: { access_level: 40 }, group_access: null } }],
  [`GET ${PROJECT}/ci/lint`]: state => [200, state.pipeline],
  [`GET ${PROJECT}/repository/files/.gitlab-ci.yml`]: state =>
    state.pipeline === NO_PIPELINE ? [404, { message: '404 File Not Found' }] : [200, { file_path: '.gitlab-ci.yml' }],
  [`GET ${PROJECT}/access_tokens`]: state => [200, state.tokens],
  [`POST ${PROJECT}/access_tokens`]: state => {
    state.tokens.push(token(state.tokens.length + 10))
    return [201, state.tokens.at(-1)]
  },
  [`POST ${PROJECT}/variables`]: (state, { body }) => {
    state.variables.push({ ...variable(body.environment_scope ?? '*', body.value) })
    return [201, state.variables.at(-1)]
  },
  'GET /api/v4/personal_access_tokens/self': (state, { signedInWith }) => {
    const found = state.tokens.find(t => t.active && t.token === signedInWith)
    return found ? [200, { id: found.id }] : [401, { message: '401 Unauthorized' }]
  }
}

function answer (state, request) {
  const { method, url } = request
  if (url.pathname === `${PROJECT}/variables/${NAME}`) return oneVariable(state, request)
  const revoked = method === 'DELETE' && url.pathname.match(/\/access_tokens\/(\d+)$/)
  if (revoked) {
    Object.assign(state.tokens.find(t => t.id === Number(revoked[1])), { active: false, revoked: true })
    return [204, null]
  }
  const route = ROUTES[`${method} ${url.pathname}`]
  return route ? route(state, request) : NOT_FOUND
}

async function standInGitLab (state) {
  const server = http.createServer(async (request, response) => {
    let text = ''
    for await (const chunk of request) text += chunk
    const [status, body] = answer(state, {
      method: request.method,
      url: new URL(request.url, 'http://gitlab.test'), // DevSkim: ignore DS137138 -- Only a base to parse the path with.
      body: text ? JSON.parse(text) : {},
      signedInWith: request.headers['private-token']
    })
    response.writeHead(status, { 'Content-Type': 'application/json' })
    response.end(body === null ? '' : JSON.stringify(body))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)) // DevSkim: ignore DS162092 -- The test's own stand-in API on loopback.
  return server
}

// Runs the real task in a project whose GitLab is in `state`, and returns what
// it printed. `state` holds what GitLab was left with.
async function init (state, ...options) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'token-environment-'))
  const server = await standInGitLab(state)
  try {
    const api = `http://127.0.0.1:${server.address().port}/api/v4/` // DevSkim: ignore DS162092,DS137138 -- The test's own stand-in API on loopback.
    const project = path.join(dir, 'project')
    execFileSync('git', ['init', '--quiet', project])
    execFileSync('git', ['-C', project, 'remote', 'add', 'origin', `https://${HOST}/group/project.git`])
    fs.symlinkSync(path.join(REPO, '.config'), path.join(project, '.config'))
    fs.writeFileSync(path.join(dir, 'Taskfile.yml'), [
      "version: '3'",
      'includes:',
      `  glab: { taskfile: ${REPO}/.config/glab/Taskfile.yml, dir: ${project} }`,
      ''
    ].join('\n'))
    fs.writeFileSync(path.join(dir, 'glab'), GLAB, { mode: 0o755 })
    const env = {
      ...process.env,
      HOME: dir,
      PATH: `${dir}:${process.env.PATH}`,
      GITLAB_HOST: HOST,
      GITLAB_TOKEN: DEVELOPER,
      STAND_IN_API: api
    }
    const { code, out } = await new Promise(resolve => {
      const child = spawn('task', ['-d', dir, 'glab:commitizen-token', ...options], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] })
      let out = ''
      child.stdout.on('data', chunk => { out += chunk })
      child.stderr.on('data', chunk => { out += chunk })
      child.on('close', code => resolve({ code, out }))
    })
    assert.equal(code, 0, `The task must succeed:\n${out}`)
    for (const { token: value } of state.tokens) assert.ok(!out.includes(value), 'No token value may be printed')
    return out
  } finally {
    server.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

const FORCE = 'TASK_GLAB_COMMITIZEN_TOKEN_FORCE=true'
const kept = state => state.variables.map(v => [v.environment_scope, v.value])

test('@token-environment a new project gets its token kept for the release jobs', async () => {
  const state = { pipeline: NO_PIPELINE, tokens: [], variables: [] }
  await init(state)
  assert.deepEqual(kept(state), [['release', 'value-of-token-10']])
})

test('@token-environment a project whose jobs name the environment has its open variable kept for it, same token', async () => {
  const state = { pipeline: VALID(UPDATED_JOBS), tokens: [token(1)], variables: [variable('*', token(1).token)] }
  const out = await init(state)
  assert.match(out, /'TASK_COMMITIZEN_TOKEN' is now kept for the 'release' environment/)
  assert.deepEqual(kept(state), [['release', 'value-of-token-1']])
  assert.deepEqual([state.variables[0].masked, state.variables[0].protected], [true, true])
})

test('@token-environment a variable already kept for its environment is left alone', async () => {
  const state = { pipeline: VALID(UPDATED_JOBS), tokens: [token(1)], variables: [variable('release', token(1).token)] }
  const out = await init(state)
  assert.doesNotMatch(out, /now kept|repaired/)
  assert.deepEqual(kept(state), [['release', 'value-of-token-1']])
})

test('@token-environment the jobs of an earlier toolbox keep reading the token, renewed or not', async () => {
  const state = { pipeline: VALID(EARLIER_JOBS), tokens: [token(1)], variables: [variable('*', token(1).token)] }
  const out = await init(state)
  assert.match(out, /do not name the 'release' environment yet: plan, release\n/)
  assert.match(out, /merge the toolbox update, then run this again/)
  assert.deepEqual(kept(state), [['*', 'value-of-token-1']])

  await init(state, FORCE)
  assert.deepEqual(kept(state), [['*', 'value-of-token-11']])
})

test('@token-environment one job left to update is enough to wait', async () => {
  const jobs = UPDATED_JOBS.map(job => job.name === 'plan' ? { ...job, environment: null } : job)
  const state = { pipeline: VALID(jobs), tokens: [token(1)], variables: [variable('*', token(1).token)] }
  const out = await init(state)
  assert.match(out, /environment yet: plan\n/)
  assert.deepEqual(kept(state), [['*', 'value-of-token-1']])
})

test('@token-environment a pipeline GitLab cannot read changes nothing', async () => {
  const state = { pipeline: BROKEN_PIPELINE, tokens: [token(1)], variables: [variable('*', token(1).token)] }
  const out = await init(state)
  assert.match(out, /could not read the pipeline of the default branch/)
  assert.deepEqual(kept(state), [['*', 'value-of-token-1']])
})

test('@token-environment a second copy open to every job is removed once the jobs are ready', async () => {
  const state = {
    pipeline: VALID(UPDATED_JOBS),
    tokens: [token(1)],
    variables: [variable('*', token(1).token), variable('release', token(1).token)]
  }
  const out = await init(state)
  assert.match(out, /Removed the copy of CI\/CD variable 'TASK_COMMITIZEN_TOKEN' that every job could read/)
  assert.deepEqual(kept(state), [['release', 'value-of-token-1']])
})

test('@token-environment with two copies and the jobs of an earlier toolbox, a renewal reaches the copy they read', async () => {
  const state = {
    pipeline: VALID(EARLIER_JOBS),
    tokens: [token(1)],
    variables: [variable('*', token(1).token), variable('release', token(1).token)]
  }
  await init(state, FORCE)
  assert.deepEqual(kept(state)[0], ['*', 'value-of-token-11'])
})

// A variable created "Masked and hidden": the value reaches the jobs, and
// GitLab shows it to nobody, the API included.
const hidden = (environment, value) => ({ ...variable(environment, value), hidden: true })
const active = state => state.tokens.filter(t => t.active).map(t => t.id)

test('@token-environment @hidden-variable a hidden variable is kept for its environment, same token, and the run says what it could not check', async () => {
  const state = { pipeline: VALID(UPDATED_JOBS), tokens: [token(1)], variables: [hidden('*', token(1).token)] }
  const out = await init(state)
  assert.match(out, /'TASK_COMMITIZEN_TOKEN' is now kept for the 'release' environment/)
  assert.match(out, /'TASK_COMMITIZEN_TOKEN' is hidden: .*could not check that it holds token #1\n/)
  assert.deepEqual(kept(state), [['release', 'value-of-token-1']])
  assert.deepEqual(active(state), [1])

  const again = await init(state)
  assert.doesNotMatch(again, /now kept|repaired/)
  assert.deepEqual(kept(state), [['release', 'value-of-token-1']])
  assert.deepEqual(active(state), [1])
})

test('@token-environment @hidden-variable a forced refresh stores the new token in a hidden variable and revokes the old one', async () => {
  const state = { pipeline: VALID(UPDATED_JOBS), tokens: [token(1)], variables: [hidden('release', token(1).token)] }
  const out = await init(state, FORCE)
  assert.match(out, /'TASK_COMMITIZEN_TOKEN' is hidden: .*could not check that it holds token #11\n/)
  assert.doesNotMatch(out, /signs in as/)
  assert.deepEqual(kept(state), [['release', 'value-of-token-11']])
  assert.deepEqual(active(state), [11])
})

test('@token-environment @hidden-variable with two active tokens, nothing tells which one a hidden variable holds: one new token replaces both', async () => {
  const state = { pipeline: VALID(UPDATED_JOBS), tokens: [token(1), token(2)], variables: [hidden('release', token(1).token)] }
  await init(state)
  assert.deepEqual(kept(state), [['release', 'value-of-token-12']])
  assert.deepEqual(active(state), [12])

  await init(state)
  assert.deepEqual(active(state), [12])
})
