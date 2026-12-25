/**
 * A release opens push access on the default branch for the seconds its push
 * takes, then locks the branch again. It used to delete the protection rule
 * and create it again each time, because GitLab CE has no REST call that
 * changes who can push on an existing rule. In that gap GitLab saw the branch
 * unprotected: a pipeline born then ran without its protected variables, and
 * GitLab kept the answer "not protected" in its cache (issue #295).
 *
 * These tests run the real lock task, and the script the release opens the
 * branch with, against a stand-in GitLab on loopback that keeps the rules and
 * records each request. The rule must never be deleted, the lock must write
 * nothing when the rule is already strict, and a refused change must fail.
 *
 * GitLab also protects the default branch by itself, a moment after the first
 * push. When its rule lands at the same moment as the one the installation
 * creates, main carries two rules and the more open one wins: Maintainers can
 * push. The @one-rule-on-main tests run the real installation script and the
 * real lock on that case.
 * Run in the suite's container, where /workspace holds the repository:
 *
 *   node --test project/tests/unit/release-protection-in-place.test.js
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const http = require('http')
const os = require('os')
const path = require('path')
const { execFileSync, spawn } = require('child_process')

const REPO = fs.existsSync('/workspace/.config/glab/Taskfile.yml') ? '/workspace' : path.resolve(__dirname, '../../..')
const SCRIPT = path.join(REPO, '.config/glab/release-protection.sh')
const INSTALL_SCRIPT = path.join(REPO, '.config/glab/protected-branch.sh')
const TOKEN = 'release-token-for-the-test'
const PROJECT_PATH = `/api/v4/projects/${encodeURIComponent('group/project')}`
const RULES_PATH = `${PROJECT_PATH}/protected_branches`
const RULE_PATH = `${RULES_PATH}/main`
const GRAPHQL_PATH = '/api/graphql'
const RULE_ID = 7

let nextLevelId = 100
function level (accessLevel, owner = {}) {
  return { id: nextLevelId++, access_level: accessLevel, user_id: null, group_id: null, deploy_key_id: null, ...owner }
}

function rule ({ push = [level(0)], merge = [level(40)], codeOwner } = {}) {
  const found = { id: RULE_ID, name: 'main', push_access_levels: push, merge_access_levels: merge, allow_force_push: false }
  if (codeOwner !== undefined) found.code_owner_approval_required = codeOwner // gitlab.com answers it, GitLab CE does not
  return found
}

const NOT_FOUND = { message: '404 Not found' }

// POST /protected_branches: creates the rule, 409 when it exists. `races` is
// how many creations GitLab's own rule still lands on at the same moment.
function createRule (state, query) {
  if (state.rule) return [409, { message: "Protected branch 'main' already exists" }]
  const created = rule({
    push: [level(Number(query.get('push_access_level')))],
    merge: [level(Number(query.get('merge_access_level')))]
  })
  created.id = state.nextRuleId++
  state.rules.push(created)
  if (state.races > 0) {
    state.races--
    state.rules.push({ ...rule({ push: [level(40)] }), id: state.nextRuleId++ })
  }
  return [201, created]
}

// branchRuleUpdate: replaces the push and merge levels of the same rule.
function updateRule (state, input) {
  if (state.refuse) return [200, { data: { branchRuleUpdate: { errors: ['Failed to update branch rule'] } } }]
  const target = state.rules.find(found => input.id === `gid://gitlab/Projects::BranchRule/${found.id}`)
  if (!target) {
    return [200, { data: { branchRuleUpdate: null }, errors: [{ message: 'The resource that you are attempting to access does not exist' }] }]
  }
  const protection = input.branchProtection
  target.push_access_levels = protection.pushAccessLevels.map(l => level(l.accessLevel))
  target.merge_access_levels = protection.mergeAccessLevels.map(l => level(l.accessLevel))
  target.allow_force_push = protection.allowForcePush ?? false
  if ('code_owner_approval_required' in target) target.code_owner_approval_required = protection.codeOwnerApprovalRequired ?? true
  return [200, { data: { branchRuleUpdate: { errors: [] } } }]
}

// The protection rules, kept and changed the way GitLab does: GET on the list
// answers them all, GET and DELETE on the name reach the first one only, POST
// creates one (409 when it exists), and the GraphQL mutation branchRuleUpdate
// replaces the push and merge levels of one rule in place.
const ROUTES = {
  [`GET ${PROJECT_PATH}`]: () => [200, { permissions: { project_access: { access_level: 40 }, group_access: null } }],
  [`GET ${RULES_PATH}`]: state => [200, state.rules],
  [`GET ${RULE_PATH}`]: state => state.rule ? [200, state.rule] : [404, NOT_FOUND],
  [`DELETE ${RULE_PATH}`]: state => state.rules.shift() ? [204] : [404, NOT_FOUND],
  [`POST ${RULES_PATH}`]: (state, request) => createRule(state, request.query),
  [`POST ${GRAPHQL_PATH}`]: (state, request) => updateRule(state, JSON.parse(request.body).variables.input)
}

async function standInGitLab (initialRules, { refuse = false, races = 0 } = {}) {
  const state = {
    rules: [initialRules].flat().filter(Boolean),
    get rule () { return this.rules[0] },
    nextRuleId: RULE_ID + 1,
    refuse,
    races,
    requests: []
  }
  const server = http.createServer((request, response) => {
    let body = ''
    request.on('data', chunk => { body += chunk })
    request.on('end', () => {
      const url = new URL(request.url, 'http://stand-in') // DevSkim: ignore DS137138 -- A base to read the request path, never fetched.
      const seen = { method: request.method, path: url.pathname, query: url.searchParams, body, token: request.headers['private-token'] }
      state.requests.push(seen)
      const route = ROUTES[`${seen.method} ${seen.path}`] || (() => [404, NOT_FOUND])
      const [status, payload] = route(state, seen)
      response.writeHead(status, { 'Content-Type': 'application/json' })
      response.end(payload === undefined ? '' : JSON.stringify(payload))
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)) // DevSkim: ignore DS162092 -- The test's own stand-in API on loopback.
  state.apiUrl = `http://127.0.0.1:${server.address().port}/api/v4` // DevSkim: ignore DS162092,DS137138 -- The test's own stand-in API on loopback.
  state.close = () => server.close()
  return state
}

function run (command, args, options) {
  return new Promise(resolve => {
    const child = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    child.stdout.on('data', chunk => { out += chunk })
    child.stderr.on('data', chunk => { out += chunk })
    child.on('close', code => resolve({ code, out }))
  })
}

function releaseEnv (gitlab, home) {
  return {
    ...process.env,
    HOME: home,
    TASK_DEVSECOPS_RELEASE_PUSH_TOKEN: TOKEN,
    TASK_DEVSECOPS_RELEASE_ALLOW_PUSH: 'true',
    TASK_DEVSECOPS_RELEASE_CURRENT_BRANCH: 'main',
    TASK_DEVSECOPS_RELEASE_DEFAULT_BRANCH: 'main',
    TASK_DEVSECOPS_RELEASE_PROJECT_PATH: 'group/project',
    TASK_DEVSECOPS_RELEASE_GITLAB_API_URL: gitlab.apiUrl
  }
}

// The real glab:release:lock-default-branch, the one the release's EXIT trap
// and the CI after_script both call.
async function lock (gitlab) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-protection-'))
  try {
    const project = path.join(dir, 'project')
    fs.mkdirSync(project)
    execFileSync('git', ['init', '--quiet', project])
    fs.writeFileSync(path.join(dir, 'Taskfile.yml'), [
      "version: '3'",
      'includes:',
      `  glab: { taskfile: ${REPO}/.config/glab/Taskfile.yml, dir: ${project} }`,
      ''
    ].join('\n'))
    return await run('task', ['-d', dir, 'glab:release:lock-default-branch'], { cwd: dir, env: releaseEnv(gitlab, dir) })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

// The script the release push opens the branch with, before its git push.
async function open (gitlab) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-protection-'))
  try {
    return await run('bash', [SCRIPT, 'open', 'group/project', 'main'], { cwd: dir, env: releaseEnv(gitlab, dir) })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

// glab, reduced to `glab api [--method M] <path>`: it calls the stand-in, prints
// the answer, and fails on an HTTP error as glab does.
const GLAB = `#!/usr/bin/env node
const args = process.argv.slice(2)
if (args.shift() !== 'api') process.exit(0)
const at = args.indexOf('--method')
const method = at < 0 ? 'GET' : args.splice(at, 2)[1]
fetch(process.env.STAND_IN_API_URL + '/' + args[0], { method }).then(async answer => {
  process.stdout.write(await answer.text())
  process.exitCode = answer.ok ? 0 : 1
})
`

// The script the installation protects main with.
async function install (gitlab) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'protected-branch-'))
  try {
    const project = path.join(dir, 'project')
    execFileSync('git', ['init', '--quiet', project])
    execFileSync('git', ['-C', project, 'remote', 'add', 'origin', 'https://gitlab.test/group/project.git'])
    fs.writeFileSync(path.join(dir, 'glab'), GLAB, { mode: 0o755 })
    const env = { ...process.env, HOME: dir, PATH: `${dir}:${process.env.PATH}`, STAND_IN_API_URL: gitlab.apiUrl }
    return await run('bash', [INSTALL_SCRIPT], { cwd: project, env })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

const deletes = gitlab => gitlab.requests.filter(r => r.method === 'DELETE')
const writes = gitlab => gitlab.requests.filter(r => r.method !== 'GET')
const mutations = gitlab => gitlab.requests.filter(r => r.path === GRAPHQL_PATH).map(r => JSON.parse(r.body).variables.input)
const pushLevels = gitlab => gitlab.rule.push_access_levels.map(l => l.access_level)
const everyPushLevel = gitlab => gitlab.rules.map(found => found.push_access_levels.map(l => l.access_level))

test('@release-protection-in-place the lock writes nothing when the rule already says No one', async () => {
  const gitlab = await standInGitLab(rule({ codeOwner: false }))
  try {
    const { code, out } = await lock(gitlab)

    assert.equal(code, 0, `The lock must succeed on a strict rule:\n${out}`)
    assert.deepEqual(writes(gitlab), [], `A strict rule must be left untouched, not rewritten:\n${out}`)
    assert.match(out, /already strict/, 'The log must say the rule was already strict')
    assert.equal(gitlab.rule.id, RULE_ID, 'The rule must be the same one')
  } finally {
    gitlab.close()
  }
})

test('@release-protection-in-place the lock closes an open rule in place, without deleting it', async () => {
  const stale = level(40, { user_id: 12 })
  const gitlab = await standInGitLab(rule({ push: [level(40), stale], codeOwner: false }))
  try {
    const { code, out } = await lock(gitlab)

    assert.equal(code, 0, `The lock must succeed:\n${out}`)
    assert.deepEqual(deletes(gitlab), [], `The rule must never be deleted:\n${out}`)
    assert.deepEqual(mutations(gitlab), [{
      id: `gid://gitlab/Projects::BranchRule/${RULE_ID}`,
      name: 'main',
      branchProtection: {
        pushAccessLevels: [{ accessLevel: 0 }],
        mergeAccessLevels: [{ accessLevel: 40 }],
        allowForcePush: false,
        codeOwnerApprovalRequired: false
      }
    }], 'The lock must change the existing rule through branchRuleUpdate, code owner approval as it was')
    assert.equal(gitlab.rule.id, RULE_ID, 'The rule must be the same one')
    assert.deepEqual(pushLevels(gitlab), [0], 'Only "No one" may push, the stale user right is gone')
    assert.match(out, /Default branch protection restored \(push=No one\)/, 'The log must say the rule was restored')
    assert.ok(gitlab.requests.every(r => r.token === TOKEN), 'Every request must carry the release token')
    assert.ok(!out.includes(TOKEN), 'The token must not be printed')
  } finally {
    gitlab.close()
  }
})

test('@release-protection-in-place the release opens the same rule to Maintainers, without deleting it', async () => {
  const gitlab = await standInGitLab(rule())
  try {
    const { code, out } = await open(gitlab)

    assert.equal(code, 0, `Opening must succeed:\n${out}`)
    assert.deepEqual(deletes(gitlab), [], `The rule must never be deleted:\n${out}`)
    assert.deepEqual(mutations(gitlab).map(m => m.branchProtection), [{
      pushAccessLevels: [{ accessLevel: 40 }],
      mergeAccessLevels: [{ accessLevel: 40 }],
      allowForcePush: false
    }], 'On GitLab CE the rule has no code owner approval: the mutation must not name it')
    assert.equal(gitlab.rule.id, RULE_ID, 'The rule must be the same one')
    assert.deepEqual(pushLevels(gitlab), [40], 'Maintainers may push for the release')
  } finally {
    gitlab.close()
  }
})

test('@release-protection-in-place the lock keeps the code owner approval the rule already has', async () => {
  const gitlab = await standInGitLab(rule({ push: [level(40)], codeOwner: true }))
  try {
    const { code, out } = await lock(gitlab)

    assert.equal(code, 0, `The lock must succeed:\n${out}`)
    assert.equal(mutations(gitlab)[0]?.branchProtection.codeOwnerApprovalRequired, true, 'A rule that asked for code owner approval must keep asking')
  } finally {
    gitlab.close()
  }
})

test('@release-protection-in-place a change GitLab refuses fails the lock and leaves the rule in place', async () => {
  const gitlab = await standInGitLab(rule({ push: [level(40)], codeOwner: false }), { refuse: true })
  try {
    const { code, out } = await lock(gitlab)

    assert.notEqual(code, 0, `A refused change must fail the lock, so the job goes red:\n${out}`)
    assert.deepEqual(deletes(gitlab), [], `A refused change must not fall back to deleting the rule:\n${out}`)
    assert.equal(gitlab.rule?.id, RULE_ID, 'The rule must still be there')
  } finally {
    gitlab.close()
  }
})

test('@release-protection-in-place a missing rule is created strict, never deleted first', async () => {
  const gitlab = await standInGitLab(null)
  try {
    const { code, out } = await lock(gitlab)

    assert.equal(code, 0, `The lock must succeed:\n${out}`)
    assert.deepEqual(deletes(gitlab), [], `Nothing must be deleted:\n${out}`)
    assert.deepEqual(pushLevels(gitlab), [0], 'The new rule lets no one push')
    assert.deepEqual(gitlab.rule.merge_access_levels.map(l => l.access_level), [40], 'The new rule lets Maintainers merge')
  } finally {
    gitlab.close()
  }
})

test('@one-rule-on-main the installation leaves one strict rule when GitLab adds its own at the same moment', async () => {
  const gitlab = await standInGitLab(null, { races: 1 })
  try {
    const { code, out } = await install(gitlab)

    assert.equal(code, 0, `The installation must recover:\n${out}`)
    assert.deepEqual(everyPushLevel(gitlab), [[0]], `main must carry one rule, push=No one:\n${out}`)
  } finally {
    gitlab.close()
  }
})

test('@one-rule-on-main the installation replaces two rules left on main by one strict rule', async () => {
  const gitlab = await standInGitLab([rule(), { ...rule({ push: [level(40)] }), id: 3 }])
  try {
    const { code, out } = await install(gitlab)

    assert.equal(code, 0, `The installation must succeed:\n${out}`)
    assert.deepEqual(everyPushLevel(gitlab), [[0]], `main must carry one rule, push=No one:\n${out}`)
    assert.doesNotMatch(out, /retrying/, 'Both rules must go in the first try')
  } finally {
    gitlab.close()
  }
})

test('@one-rule-on-main the installation fails when main still carries two rules after its last try', async () => {
  const gitlab = await standInGitLab(null, { races: Infinity })
  try {
    const { code, out } = await install(gitlab)

    assert.notEqual(code, 0, `The installation must not announce a protected branch:\n${out}`)
    assert.doesNotMatch(out, /Done!/, 'The log must not say main is configured')
    assert.match(out, /2 protection rules/, 'The log must say why')
  } finally {
    gitlab.close()
  }
})

test('@one-rule-on-main the lock closes the second rule when the first one is already strict', async () => {
  const gitlab = await standInGitLab([rule(), { ...rule({ push: [level(40)] }), id: 3 }])
  try {
    const { code, out } = await lock(gitlab)

    assert.equal(code, 0, `The lock must succeed:\n${out}`)
    assert.deepEqual(everyPushLevel(gitlab), [[0], [0]], `No rule may let anyone push:\n${out}`)
    assert.deepEqual(deletes(gitlab), [], 'No rule may be deleted')
    assert.equal(mutations(gitlab).length, 1, 'The strict rule must be left untouched')
    assert.match(out, /Default branch protection restored \(push=No one\)/, 'The log must say main was open')
  } finally {
    gitlab.close()
  }
})
