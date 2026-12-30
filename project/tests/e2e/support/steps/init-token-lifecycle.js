/* global inject Before After Given When Then document window MutationObserver */
/**
 * Self-healing storyboard: `task devsecops:init` repairs its own GitLab setup
 * and `task devsecops:reload` puts a drifted project back.
 * ONE Gherkin sentence = ONE card = ONE pixel baseline, asserted inside the step
 * (tolerance: 0). Every card is a real GitLab page at 1440 px (gitlabFrame):
 * the access tokens, the CI/CD variables, the protected branches or a commit.
 * What a command prints is a twin of its card, checked line by line, together
 * with REST on the same fact and a sign-in with each CI/CD variable's token.
 *
 * Chapters 1 to 7 share one project, set up through workspaceRepo (a clone, a
 * copy of /workspace and a first `task devsecops:init`). Chapter 8 renders its
 * own project from the versioned template, so the reload has answers to read,
 * and chapters 9 and 10 go on with it.
 */

const fs = require('fs')
const { execSync } = require('child_process')
const { I, GitLabUserPage, GitLabProjectPage } = inject()
const {
  BASE_URL,
  projectPath,
  encodedProjectPath,
  getRootHeaders,
  createProject,
  createLambdaPersonalAccessToken,
  revokePersonalAccessToken,
  listProjectAccessTokens,
  createProjectAccessToken,
  revokeProjectAccessToken,
  readProjectVariable,
  createProjectVariable,
  updateProjectVariable,
  updateProjectSettings,
  listProjectMergeRequests,
  listProjectPipelines,
  getRepositoryFile,
  lintProjectCi,
  listCommits
} = require('../helpers/gitlabApi')
const { bootstrapWorkspaceRepo, runTaskInRepoCaptured } = require('../helpers/workspaceRepo')
const { freshGet, freshPost, freshDelete } = require('../helpers/http')
const { prepareVersionedTemplate, renderProjectFromTemplate } = require('../helpers/copierRender')
const { gitlabUrl, gitlabFrame, settlePage } = require('../helpers/gitlabCard')
const { storyboardStep } = require('../../../../../.config/codeceptjs/storyboard')

const TOKEN = 'TASK_COMMITIZEN_TOKEN'
const RENOVATE_TOKEN = 'TASK_RENOVATE_TOKEN'
const TAMPERED_VALUE = 'tampered-by-e2e'

// Per-scenario state. Both projects' glab tokens and working trees are kept
// for the After hook: chapter 8 moves projectName and glabToken on.
let projectName = null
let glabToken = null
let mintedPatIds = []
let repoDirs = []
let revokedTokenId = null
let healedTokenId = null
let weakTokenId = null
let guardedTokenId = null
let workingToken = null
let leftoverTokenId = null
let reloadTemplate = null
let tokenIdsBeforeReload = null
let hiddenToken = null

function repoDirFor (name) {
  return `/tmp/${name}-repo`
}

Before(() => {
  projectName = null
  glabToken = null
  mintedPatIds = []
  repoDirs = []
  revokedTokenId = null
  healedTokenId = null
  weakTokenId = null
  guardedTokenId = null
  workingToken = null
  leftoverTokenId = null
  tokenIdsBeforeReload = null
  hiddenToken = null
})

After(async () => {
  // Best-effort: drop the throwaway working trees and revoke the glab PATs so
  // credentials do not pile up on the test volume.
  for (const dir of repoDirs) {
    try { execSync(`rm -rf ${dir}`, { stdio: 'ignore' }) } catch (_) {}
  }
  for (const id of mintedPatIds) {
    try { await revokePersonalAccessToken(id, await getRootHeaders()) } catch (_) {}
  }
  repoDirs = []
  mintedPatIds = []
  // The versioned template the reload chapter renders from (see below).
  if (reloadTemplate) {
    try { execSync(`rm -rf ${reloadTemplate}`, { stdio: 'ignore' }) } catch (_) {}
    reloadTemplate = null
  }
})

// ---------------------------------------------------------------------------
// Setup + REST helpers.
// ---------------------------------------------------------------------------

async function ensureLambdaUser () {
  await GitLabUserPage.ensureUserViaApi(
    BASE_URL,
    process.env.TASK_GITLAB_ROOT_USER,
    process.env.TASK_GITLAB_ROOT_PASSWORD,
    {
      email: process.env.TASK_GITLAB_LAMBDA_EMAIL,
      username: process.env.TASK_GITLAB_LAMBDA_USER,
      name: 'Lambda User',
      password: process.env.TASK_GITLAB_LAMBDA_PASSWORD
    }
  )
}

// The lambda user signed in, a fresh project, and the first `task
// devsecops:init` that provisions the tokens, the CI/CD variables and the
// branch protection (bootstrapWorkspaceRepo also sets up the dev toolchain and
// glab auth, which chapter 3 relies on).
async function provisionInitialisedProject (name) {
  projectName = name
  await ensureLambdaUser()
  await GitLabProjectPage.deleteProjectIfExists(
    BASE_URL,
    process.env.TASK_GITLAB_ROOT_USER,
    process.env.TASK_GITLAB_ROOT_PASSWORD,
    projectPath(name)
  )
  await GitLabUserPage.loginAs(process.env.TASK_GITLAB_LAMBDA_USER, process.env.TASK_GITLAB_LAMBDA_PASSWORD)
  await GitLabProjectPage.createBlankPublicProject(name)

  const minted = await createLambdaPersonalAccessToken(
    `glab-cli-token-for-${name}`, ['api', 'write_repository'], await getRootHeaders()
  )
  glabToken = minted.token
  mintedPatIds.push(minted.id)
  repoDirs.push(repoDirFor(name))
  bootstrapWorkspaceRepo(name, repoDirFor(name), glabToken, { runInit: true, timeout: 600000 })
}

// Run a task in the project's working tree; its output is the card's twin.
function runTask (command) {
  let result = runTaskInRepoCaptured(command, repoDirFor(projectName), glabToken, { timeout: 600000 })
  if (result.exitCode === 201) {
    result = runTaskInRepoCaptured(command, repoDirFor(projectName), glabToken, { timeout: 600000 })
  }
  if (result.exitCode !== 0) {
    throw new Error(`${command} failed (exit ${result.exitCode}):\n${result.output}`)
  }
  return result.output
}

// GitLab creates pipelines and push-option merge requests in the background.
async function waitFor (what, check, { tries = 30, delayMs = 2000 } = {}) {
  for (let i = 0; i < tries; i++) {
    const value = await check()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, delayMs))
  }
  throw new Error(`Timed out waiting for ${what}`)
}

// What every init run prints once the GitLab setup is done; reload shares the
// branch line.
const BRANCH_DONE = "Done! Protected branch 'main' is configured."
const INIT_DONE = ['DevSecOps project initialization completed', BRANCH_DONE]

function assertPrinted (output, lines) {
  for (const line of lines) {
    if (!output.includes(line)) throw new Error(`Expected the command to print "${line}", it did not:\n${output}`)
  }
}

// Every token of the project, active or not, by name.
async function tokensNamed (name) {
  const tokens = await listProjectAccessTokens(projectName, await getRootHeaders())
  if (tokens.status >= 400) throw new Error(`Listing the access tokens of ${projectName} failed (${tokens.status})`)
  return (tokens.data || []).filter(t => t.name === name)
}

// The release tokens as GitLab's two tables list them: active and revoked.
async function releaseTokens () {
  const all = await tokensNamed(TOKEN)
  return { active: all.filter(t => t.active && !t.revoked), revoked: all.filter(t => t.revoked) }
}

async function assertReleaseTokens (activeCount, revokedCount) {
  const { active, revoked } = await releaseTokens()
  if (active.length !== activeCount || revoked.length !== revokedCount) {
    throw new Error(`Expected ${activeCount} active and ${revokedCount} revoked "${TOKEN}" for ${projectName}, ` +
      `found ${active.length} active and ${revoked.length} revoked`)
  }
  return { active, revoked }
}

async function variableValue (name) {
  const variable = await readProjectVariable(projectName, name, await getRootHeaders())
  const value = variable.data && variable.data.value
  if (!value) throw new Error(`CI/CD variable "${name}" is missing or empty for ${projectName}`)
  return value
}

// The CI/CD variable's value signs in to GitLab as the expected project access
// token, still active. A clone would prove nothing: the projects are public, so
// git never even sends the credentials.
async function assertVariableIsToken (name, expectedId) {
  await assertSignsInAs(await variableValue(name), expectedId, `CI/CD variable "${name}"`)
}

async function assertSignsInAs (value, expectedId, what) {
  const res = await freshGet(`${BASE_URL}/api/v4/personal_access_tokens/self`, { 'PRIVATE-TOKEN': value })
  const self = res.data || {}
  if (res.status !== 200 || self.id !== expectedId || !self.active || self.revoked) {
    throw new Error(`${what} should sign in as token ${expectedId}, GitLab answered ${res.status} ` +
      JSON.stringify({ id: self.id, active: self.active, revoked: self.revoked }))
  }
}

// ---------------------------------------------------------------------------
// GitLab cards.
// ---------------------------------------------------------------------------

// The access-tokens columns that change on every run: when a token was created,
// last used (init signs in with each token on every run) and from where, and
// when it expires. Blanked cell by cell, kept blank through a redraw, so the
// table keeps its layout whatever GitLab printed there.
const VOLATILE_TOKEN_COLUMNS = ['Created', 'Last Used', 'Last Used IPs', 'Expires']

// GitLab 19.4 draws a shimmer over the sidebar's "More features" item for its
// first seconds, then fades it out. The mask stops every animation, which
// freezes it fully visible: a blue box the reader would take for a click.
const SHIMMER = '.feature-library-shimmer::before'

// The access-tokens page: "Active project access tokens" and, below, the
// inactive ones GitLab keeps marked "Revoked". `rows` = [active, inactive], the
// row counts the REST twin expects, waited for so a half-loaded table is never shot.
// Two active rows and three inactive ones fit in 760 px. Each inactive row past
// the third makes the page 49 px taller, each active row past the second 81 px,
// and the card grows with it, so the last row stays in view.
async function tokensFrame (frameName, [active, inactive]) {
  await gitlabFrame(I, frameName, gitlabUrl.accessTokens(projectName), {
    height: Math.max(760, 760 + 49 * (inactive - 3) + 81 * (active - 2)),
    waitText: 'Active project access tokens',
    hide: [SHIMMER],
    prepare: async () => {
      // waitForFunction hands its argument array over as ONE argument.
      await I.waitForFunction(([a, i]) => {
        const rows = (id) => document.querySelectorAll(`#${id} tbody tr`).length
        return rows('active-project-access-tokens') === a && rows('inactive-project-access-tokens') === i
      }, [active, inactive], 60)
      await I.executeScript((labels) => {
        const cells = labels.map(l => `td[data-label="${l}"]`).join(', ')
        const blank = () => document.querySelectorAll(cells).forEach(td => { if (td.textContent !== '') td.textContent = '' })
        blank()
        if (window.__e2eTokenCells) window.__e2eTokenCells.disconnect()
        window.__e2eTokenCells = new MutationObserver(blank)
        window.__e2eTokenCells.observe(document.body, { childList: true, subtree: true, characterData: true })
      }, VOLATILE_TOKEN_COLUMNS)
    }
  })
}

// CI/CD settings, Variables open, values revealed the way a maintainer checks
// them. A real token keeps the prefix GitLab gives it ("glpat-") and loses its
// secret part to "*****"; the masks match the exact values read by REST, and
// the capture is refused while one of them is still on the page. GitLab gives
// no value for a hidden variable: `hidden` names it with the value it was made
// with, which must not show either.
async function variablesFrame (frameName, { hidden = {} } = {}) {
  const table = '[data-testid="ci-variable-table"]'
  const secrets = Object.values(hidden)
  for (const name of [TOKEN, RENOVATE_TOKEN].filter(n => !(n in hidden))) {
    const value = await variableValue(name)
    if (value !== TAMPERED_VALUE) secrets.push(value)
  }
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  await gitlabFrame(I, frameName, gitlabUrl.ciSettings(projectName), {
    height: 760,
    hide: [SHIMMER],
    textMasks: secrets.map(s => [new RegExp(escape(s)), `${(s.match(/^[a-z]+-/) || [''])[0]}*****`]),
    prepare: async () => {
      const open = '#js-cicd-variables-settings.expanded'
      if (!await I.grabNumberOfVisibleElements(open)) await I.click('Expand', '#js-cicd-variables-settings')
      await I.waitForElement(open, 30)
      await I.waitForVisible(table, 30)
      await I.waitForElement(`${table} [data-testid="hiddenValue"]`, 30)
      // A click sent while the section still opens can be lost: click again
      // until the values show. The wait below still fails if they never do.
      const revealed = `${table} [data-testid="revealedValue"]`
      for (let tries = 0; tries < 5 && !await I.grabNumberOfVisibleElements(revealed); tries++) {
        await I.click('Reveal values', table)
        await I.wait(1)
      }
      await I.waitForElement(revealed, 30)
    },
    // Runs after the mask, right before the capture.
    scrollTo: async () => {
      await I.executeScript((sel) => document.querySelector(sel).scrollIntoView({ block: 'center' }), table)
      const leaked = await I.executeScript((values) => values.filter(v => document.body.innerText.includes(v)).length, secrets)
      if (leaked) throw new Error(`${frameName}: ${leaked} token value(s) still readable on the page`)
    }
  })
}

// Repository settings, "Protected branches" open and at the top of the card.
async function protectedBranchFrame (frameName) {
  const section = '#js-protected-branches-settings'
  await gitlabFrame(I, frameName, gitlabUrl.repoSettings(projectName), {
    height: 640,
    hide: [SHIMMER],
    prepare: async () => {
      if (!await I.grabNumberOfVisibleElements(`${section}.expanded`)) await I.click('Expand', section)
      await I.waitForElement(`${section}.expanded`, 30)
      await I.waitForFunction(([sel]) => (document.querySelector(sel) || {}).textContent.includes('Allowed to push and merge'), [section], 30)
    },
    scrollTo: () => I.executeScript((sel) => document.querySelector(sel).scrollIntoView({ block: 'start' }), section)
  })
}

// A commit page: its title, its branch, its merge request and its diff, the
// card ending under the diff. The pipeline row carries a global id and a
// status, and the Pipelines tab a count that depends on timing: both go. The
// tab itself only exists once GitLab has created the commit's pipeline, so the
// card waits for it, unless the commit starts none (`pipeline: false`). The
// sidebar goes back to its top, where "Commits" still fits, instead of the
// half-cut item GitLab's own scroll leaves on top.
async function commitFrame (frameName, sha, { waitText, prepare = null, height = 660, scrollTo = null, pipeline = true }) {
  const headers = await getRootHeaders()
  if (pipeline) {
    await waitFor(`a pipeline for commit ${sha}`, async () =>
      ((await listProjectPipelines(projectName, headers, `?sha=${sha}`)).data || []).length)
  }
  await gitlabFrame(I, frameName, gitlabUrl.commit(projectName, sha), {
    height,
    waitText,
    prepare: async () => {
      if (prepare) await prepare()
      await I.executeScript(() => { document.querySelector('#super-sidebar .gl-scroll-scrim').scrollTop = 0 })
    },
    hide: ['.well-segment:has([data-testid="pipeline-path"])', '.js-pipelines-mr-count', SHIMMER],
    scrollTo
  })
}

// A commit of four files is taller than a card: the page scrolls up by the row
// above the commit title, which stays at the top, so the last diff fits. Each
// file name sits in a sticky header that Chromium sometimes paints on a layer
// of its own, half a pixel off: the headers stay in the page flow.
async function scrollToCommitTitle () {
  await I.executeScript(() => {
    document.querySelectorAll('.rd-diff-file-header-sticky').forEach(header => { header.style.position = 'static' })
    const panel = document.querySelector('.js-static-panel-inner')
    const title = panel && panel.querySelector('h1')
    const files = document.querySelectorAll('diff-file')
    if (!title || !files.length) throw new Error('The commit page shows no title or no diff')
    panel.scrollTop = 0
    panel.scrollTop = title.closest('header').getBoundingClientRect().top - panel.getBoundingClientRect().top - 16
    if (files[files.length - 1].getBoundingClientRect().bottom > panel.getBoundingClientRect().bottom) {
      throw new Error('The last diff of the commit does not fit the card')
    }
  })
  await settlePage(I, { quietMs: 300 })
}

// ===========================================================================
// Chapter 1: a revoked release token is rebuilt, and a second init is a no-op.
// ===========================================================================

storyboardStep(Given, 'a project the framework set up, whose release token someone then revoked in GitLab', async () => {
  await provisionInitialisedProject('e2e-token-healing')
  const { active } = await assertReleaseTokens(1, 0)
  revokedTokenId = active[0].id
  const res = await revokeProjectAccessToken(projectName, revokedTokenId, await getRootHeaders())
  if (res.status >= 400) throw new Error(`Failed to revoke token ${revokedTokenId} (${res.status})`)
  const { revoked } = await assertReleaseTokens(0, 1)
  if (revoked[0].id !== revokedTokenId) throw new Error(`Expected token ${revokedTokenId} to be the revoked one, found ${revoked[0].id}`)
  await tokensFrame('tokens-revoked', [1, 1])
})

storyboardStep(When, "the developer runs the framework's init again, a brand-new release token takes the revoked one's place", async () => {
  assertPrinted(runTask('task devsecops:init'), [`Token created and CI/CD variable '${TOKEN}' stored`, ...INIT_DONE])
  const { active } = await assertReleaseTokens(1, 1)
  healedTokenId = active[0].id
  if (healedTokenId === revokedTokenId) throw new Error(`The heal kept the revoked token ${revokedTokenId}`)
  // Each variable signs in as its own active token, the new release one included.
  const ids = await automationTokenIds()
  for (const name of [TOKEN, RENOVATE_TOKEN]) await assertVariableIsToken(name, ids[name])
  await tokensFrame('tokens-healed', [2, 1])
})

storyboardStep(When, 'the developer runs init a second time, GitLab keeps that release token and revokes nothing', async () => {
  assertPrinted(runTask('task devsecops:init'), [`Token '${TOKEN}' exists and is valid`, ...INIT_DONE])
  const { active } = await assertReleaseTokens(1, 1)
  if (active[0].id !== healedTokenId) {
    throw new Error(`The second init replaced the release token: ${healedTokenId} became ${active[0].id}`)
  }
  await assertVariableIsToken(TOKEN, healedTokenId)
  await tokensFrame('tokens-idempotent', [2, 1])
})

// ===========================================================================
// Chapter 2, same project: a planted duplicate and a tampered variable.
// ===========================================================================

storyboardStep(When, 'someone plants a second release token with the same name in GitLab', async () => {
  const expiresAt = new Date(Date.now() + 300 * 24 * 3600 * 1000).toISOString().slice(0, 10)
  const res = await createProjectAccessToken(projectName, {
    name: TOKEN, scopes: ['api', 'write_repository'], access_level: 40, expires_at: expiresAt
  }, await getRootHeaders())
  if (res.status >= 400) throw new Error(`Failed to plant duplicate token (${res.status}): ${JSON.stringify(res.data)}`)
  await assertReleaseTokens(2, 1)
  await tokensFrame('tokens-duplicate', [3, 1])
})

storyboardStep(When, "someone overwrites the release token's CI/CD variable with a bad value", async () => {
  const res = await updateProjectVariable(projectName, TOKEN, { value: TAMPERED_VALUE }, await getRootHeaders())
  if (res.status >= 400) throw new Error(`Failed to tamper variable (${res.status}): ${JSON.stringify(res.data)}`)
  if (await variableValue(TOKEN) !== TAMPERED_VALUE) throw new Error('Expected the CI/CD variable to carry the tampered value')
  await variablesFrame('variables-tampered')
})

storyboardStep(When, "the developer runs the framework's init once more, a single release token is left", async () => {
  assertPrinted(runTask('task devsecops:init'), ['Purging duplicates', 'out of sync. Rotating', ...INIT_DONE])
  // Revoked: chapter 1's token, init's own older duplicate (the purge keeps the
  // newest), and the planted one, replaced because the variable no longer matched it.
  await assertReleaseTokens(1, 3)
  await tokensFrame('tokens-purged', [2, 3])
})

storyboardStep(Then, 'the CI/CD variable holds a GitLab token again instead of the bad value', async () => {
  // The single release token left by the purge, the one the variable must sign in as.
  await assertVariableIsToken(TOKEN, (await automationTokenIds())[TOKEN])
  await variablesFrame('variables-healed')
})

// ===========================================================================
// Chapters 3 to 5, same project: each breaks one thing a sign-in alone would
// miss. The variable holds a real token that is not the release token; the
// release token cannot push; the variable is no longer masked, then no longer
// protected. Every init run here is also checked for printing no token.
// ===========================================================================

// Masked keeps the value out of job logs, protected keeps it away from
// pipelines on unprotected branches. GitLab's update takes the value along.
async function setVariableGuards (guards) {
  const res = await updateProjectVariable(projectName, TOKEN, { value: await variableValue(TOKEN), ...guards }, await getRootHeaders())
  if (res.status >= 400) throw new Error(`Failed to change the settings of "${TOKEN}" (${res.status})`)
}

async function assertVariableGuards (expected) {
  const { data } = await readProjectVariable(projectName, TOKEN, await getRootHeaders())
  const actual = { masked: data.masked, protected: data.protected }
  if (actual.masked !== expected.masked || actual.protected !== expected.protected) {
    throw new Error(`Expected "${TOKEN}" to be ${JSON.stringify(expected)}, GitLab says ${JSON.stringify(actual)}`)
  }
}

// GitLab gives a variable only to the jobs that name its environment, and to
// every job when the environment is "*".
async function openToEveryJob (name) {
  const res = await updateProjectVariable(projectName, name, { value: await variableValue(name), environment_scope: '*' }, await getRootHeaders())
  if (res.status >= 400) throw new Error(`Failed to open "${name}" to every job (${res.status})`)
}

async function assertVariableEnvironments (expected) {
  for (const [name, environment] of Object.entries(expected)) {
    const { data } = await readProjectVariable(projectName, name, await getRootHeaders())
    if (data.environment_scope !== environment) {
      throw new Error(`Expected "${name}" to be kept for the environment "${environment}", GitLab says "${data.environment_scope}"`)
    }
  }
}

// init prints what it did and never a token: neither the value it found in the
// variable nor the one it left there.
async function runInitPrinting (lines) {
  const found = await variableValue(TOKEN)
  const output = runTask('task devsecops:init')
  assertPrinted(output, lines)
  for (const secret of [found, await variableValue(TOKEN), await variableValue(RENOVATE_TOKEN)]) {
    if (output.includes(secret)) throw new Error('task devsecops:init printed a token value')
  }
}

storyboardStep(When, "someone pastes the dependency robot's token into the release token's CI/CD variable", async () => {
  const res = await updateProjectVariable(projectName, TOKEN, { value: await variableValue(RENOVATE_TOKEN) }, await getRootHeaders())
  if (res.status >= 400) throw new Error(`Failed to paste the robot's token into "${TOKEN}" (${res.status})`)
  // A real token, so it signs in, but as the robot's own token.
  await assertVariableIsToken(TOKEN, (await automationTokenIds())[RENOVATE_TOKEN])
  await assertVariableGuards({ masked: true, protected: true })
  await variablesFrame('variables-wrong-token')
})

storyboardStep(When, 'the developer runs init again, it replaces the release token the variable did not sign in as', async () => {
  const before = await automationTokenIds()
  await runInitPrinting([`Token '${RENOVATE_TOKEN}' exists and is valid`, 'out of sync. Rotating', ...INIT_DONE])
  await assertReleaseTokens(1, 4)
  const after = await automationTokenIds()
  if (after[TOKEN] === before[TOKEN]) throw new Error(`init kept the release token ${before[TOKEN]}, whose variable signed in as another token`)
  if (after[RENOVATE_TOKEN] !== before[RENOVATE_TOKEN]) throw new Error(`init replaced the robot's token ${before[RENOVATE_TOKEN]}`)
  for (const name of [TOKEN, RENOVATE_TOKEN]) await assertVariableIsToken(name, after[name])
  await tokensFrame('tokens-wrong-token-replaced', [2, 4])
})

storyboardStep(When, 'someone swaps the release token for one that cannot push to the repository', async () => {
  const headers = await getRootHeaders()
  const { active } = await assertReleaseTokens(1, 4)
  const revoked = await revokeProjectAccessToken(projectName, active[0].id, headers)
  if (revoked.status >= 400) throw new Error(`Failed to revoke token ${active[0].id} (${revoked.status})`)
  const expiresAt = new Date(Date.now() + 300 * 24 * 3600 * 1000).toISOString().slice(0, 10)
  const made = await createProjectAccessToken(projectName, {
    name: TOKEN, scopes: ['api'], access_level: 40, expires_at: expiresAt
  }, headers)
  if (made.status >= 400) throw new Error(`Failed to make a token without write_repository (${made.status})`)
  weakTokenId = made.data.id
  const stored = await updateProjectVariable(projectName, TOKEN, { value: made.data.token }, headers)
  if (stored.status >= 400) throw new Error(`Failed to store the hand-made token in "${TOKEN}" (${stored.status})`)
  const { active: now } = await assertReleaseTokens(1, 5)
  if (now[0].id !== weakTokenId || JSON.stringify(now[0].scopes) !== '["api"]') {
    throw new Error(`Expected the active "${TOKEN}" to be ${weakTokenId} with scope api only, found ${now[0].id} ${JSON.stringify(now[0].scopes)}`)
  }
  await assertVariableIsToken(TOKEN, weakTokenId)
  await tokensFrame('tokens-cannot-push', [2, 5])
})

storyboardStep(When, 'the developer runs init again, the release token can push to the repository again', async () => {
  await runInitPrinting(['Token is missing the scopes: write_repository', `Token created and CI/CD variable '${TOKEN}' stored`, ...INIT_DONE])
  const { active, revoked } = await assertReleaseTokens(1, 6)
  if (!revoked.some(t => t.id === weakTokenId)) throw new Error(`init left the token ${weakTokenId}, which cannot push, active`)
  if (JSON.stringify([...active[0].scopes].sort()) !== '["api","write_repository"]') {
    throw new Error(`Expected the new "${TOKEN}" to have api and write_repository, found ${JSON.stringify(active[0].scopes)}`)
  }
  await assertVariableIsToken(TOKEN, active[0].id)
  await tokensFrame('tokens-can-push-again', [2, 6])
})

storyboardStep(When, "someone turns masking off on the release token's CI/CD variable", async () => {
  guardedTokenId = (await automationTokenIds())[TOKEN]
  await setVariableGuards({ masked: false })
  await assertVariableGuards({ masked: false, protected: true })
  await variablesFrame('variables-unmasked')
})

storyboardStep(When, 'someone turns protection off on that variable as well', async () => {
  await setVariableGuards({ protected: false })
  await assertVariableGuards({ masked: false, protected: false })
  await variablesFrame('variables-unprotected')
})

storyboardStep(When, 'the developer runs init again, the variable is masked and protected again', async () => {
  await runInitPrinting([
    `CI/CD variable '${TOKEN}' settings repaired (masked=true, protected=true)`, `Token '${TOKEN}' exists and is valid`, ...INIT_DONE
  ])
  await assertVariableGuards({ masked: true, protected: true })
  await assertVariableIsToken(TOKEN, guardedTokenId)
  await variablesFrame('variables-guarded')
})

storyboardStep(Then, 'GitLab still lists the same release token, because init replaced nothing', async () => {
  const { active } = await assertReleaseTokens(1, 6)
  if (active[0].id !== guardedTokenId) throw new Error(`init replaced the release token ${guardedTokenId} with ${active[0].id}`)
  await tokensFrame('tokens-kept', [2, 6])
})

storyboardStep(When, 'someone opens that variable to every job of the pipeline', async () => {
  await openToEveryJob(TOKEN)
  await assertVariableEnvironments({ [TOKEN]: '*' })
  await variablesFrame('variables-every-job')
})

storyboardStep(When, 'the developer runs init again, only the release jobs can read the variable', async () => {
  await runInitPrinting([`Token '${TOKEN}' exists and is valid`, ...INIT_DONE])
  await assertVariableEnvironments({ [TOKEN]: 'release', [RENOVATE_TOKEN]: 'renovate' })
  await assertVariableGuards({ masked: true, protected: true })
  await assertVariableIsToken(TOKEN, guardedTokenId)
  await variablesFrame('variables-release-jobs')
})

// ===========================================================================
// Chapters 6 and 7, same project: a forced refresh of the release token, the
// one `task devsecops:reload` runs, that fails. GitLab refuses to make the new
// token, then to store it, and the old token must still work each time; the
// third try replaces it. Then the leftover of a refresh that stopped halfway,
// which init must clear without touching the token the variable holds.
// ===========================================================================

const REFRESH = 'task glab:commitizen-token TASK_GLAB_COMMITIZEN_TOKEN_FORCE=true'

// A run GitLab stops halfway: it must fail, and its output is the card's twin.
function runTaskExpectingFailure (command, extraEnv = {}) {
  const result = runTaskInRepoCaptured(command, repoDirFor(projectName), glabToken, { timeout: 600000, extraEnv })
  if (result.exitCode === 0) throw new Error(`${command} was expected to fail, it succeeded:\n${result.output}`)
  return result.output
}

function assertNoTokenPrinted (output, secrets) {
  if (secrets.some(secret => output.includes(secret))) throw new Error('The refresh printed a token value')
}

// The release token from before the refresh is still the only active one, and
// its value, read from the CI/CD variable before the refresh, still signs in.
async function assertWorkingTokenKept (revokedCount) {
  const { active } = await assertReleaseTokens(1, revokedCount)
  if (active[0].id !== workingToken.id) throw new Error(`The refresh replaced the release token ${workingToken.id} with ${active[0].id}`)
  await assertSignsInAs(workingToken.value, workingToken.id, 'The release token from before the refresh')
}

// "CI/CD" in the project's features: 'enabled' or 'disabled'.
async function setCiCd (level) {
  const headers = await getRootHeaders()
  const res = await updateProjectSettings(projectName, { builds_access_level: level }, headers)
  if (res.status >= 400) throw new Error(`Failed to set CI/CD to ${level} (${res.status})`)
  const project = await freshGet(`${BASE_URL}/api/v4/projects/${encodedProjectPath(projectName)}`, headers)
  if ((project.data || {}).builds_access_level !== level) {
    throw new Error(`Expected CI/CD to be ${level}, GitLab says ${(project.data || {}).builds_access_level}`)
  }
}

// General settings, "Visibility, project features, permissions" open, the
// CI/CD switch in the middle of the card. Its URL has no "/-/", so the
// project's name is passed for the mask.
async function ciCdSettingsFrame (frameName) {
  const section = '#js-shared-permissions'
  const row = 'label[for="builds_access_level"]'
  await gitlabFrame(I, frameName, gitlabUrl.generalSettings(projectName), {
    height: 760,
    projectNames: [projectName],
    hide: [SHIMMER],
    prepare: async () => {
      if (!await I.grabNumberOfVisibleElements(`${section}.expanded`)) await I.click('Expand', section)
      await I.waitForElement(`${section}.expanded`, 30)
      await I.waitForVisible(row, 30)
    },
    scrollTo: row
  })
}

storyboardStep(When, "someone forces a new release token while signed in with the robot's token, GitLab refuses to make it and the old one stays active", async () => {
  workingToken = { id: (await automationTokenIds())[TOKEN], value: await variableValue(TOKEN) }
  const robot = await variableValue(RENOVATE_TOKEN)
  const output = runTaskExpectingFailure(REFRESH, { GITLAB_TOKEN: robot })
  await assertWorkingTokenKept(6)
  await assertVariableIsToken(TOKEN, workingToken.id)
  assertPrinted(output, [`GitLab refused to create the new token: token #${workingToken.id} and the CI/CD variable '${TOKEN}' are unchanged`])
  assertNoTokenPrinted(output, [workingToken.value, robot])
  await tokensFrame('tokens-refresh-refused', [2, 6])
})

storyboardStep(When, "someone turns CI/CD off in the project's settings", async () => {
  await setCiCd('disabled')
  await ciCdSettingsFrame('settings-ci-cd-off')
})

storyboardStep(When, 'the developer forces a new release token again, GitLab refuses to store it, and the refresh revokes the new token', async () => {
  const output = runTaskExpectingFailure(REFRESH)
  // The one revoked row more is the new token: the old one is still active.
  await assertWorkingTokenKept(7)
  assertPrinted(output, [
    'Failed to store CI/CD variable',
    'Revoked the new token #',
    `token #${workingToken.id} and the CI/CD variable '${TOKEN}' are unchanged`
  ])
  assertNoTokenPrinted(output, [workingToken.value])
  await tokensFrame('tokens-store-refused', [2, 7])
})

storyboardStep(When, 'CI/CD is back on, the same refresh replaces the release token and revokes the old one last', async () => {
  await setCiCd('enabled')
  // The CI/CD variable still holds the token the two failed runs left alone.
  await assertVariableIsToken(TOKEN, workingToken.id)
  const output = runTask(REFRESH)
  const { active, revoked } = await assertReleaseTokens(1, 8)
  const newId = active[0].id
  if (newId === workingToken.id) throw new Error(`The refresh kept the release token ${workingToken.id}`)
  if (!revoked.some(t => t.id === workingToken.id)) throw new Error(`The refresh left the old release token ${workingToken.id} active`)
  await assertVariableIsToken(TOKEN, newId)
  const stored = `CI/CD variable '${TOKEN}' signs in as the new token #${newId}`
  const retired = `Revoked the old token #${workingToken.id}`
  assertPrinted(output, [`Force refresh: revoking existing token #${workingToken.id}`, stored, retired, `Token created and CI/CD variable '${TOKEN}' stored`])
  if (output.indexOf(retired) < output.indexOf(stored)) throw new Error('The refresh revoked the old token before the new one was stored and checked')
  assertNoTokenPrinted(output, [workingToken.value, await variableValue(TOKEN)])
  await tokensFrame('tokens-refresh-done', [2, 8])
})

storyboardStep(When, 'a forced refresh stops right after GitLab makes its new token', async () => {
  workingToken = { id: (await automationTokenIds())[TOKEN], value: await variableValue(TOKEN) }
  // What the refresh asks GitLab for first: same name, scopes, role and lifetime.
  const expiresAt = new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString().slice(0, 10)
  const made = await createProjectAccessToken(projectName, {
    name: TOKEN, scopes: ['api', 'write_repository'], access_level: 40, expires_at: expiresAt
  }, await getRootHeaders())
  if (made.status >= 400) throw new Error(`Failed to make the leftover token (${made.status})`)
  leftoverTokenId = made.data.id
  await assertReleaseTokens(2, 8)
  await assertVariableIsToken(TOKEN, workingToken.id)
  await tokensFrame('tokens-refresh-cut-short', [3, 8])
})

storyboardStep(When, 'the developer runs init again, it keeps the release token the CI/CD variable holds and revokes the other', async () => {
  await runInitPrinting(['Purging duplicates', `Revoked duplicate token #${leftoverTokenId}`, `Token '${TOKEN}' exists and is valid`, ...INIT_DONE])
  const { revoked } = await assertReleaseTokens(1, 9)
  if (!revoked.some(t => t.id === leftoverTokenId)) throw new Error(`init left the leftover token ${leftoverTokenId} active`)
  await assertWorkingTokenKept(9)
  await assertVariableIsToken(TOKEN, workingToken.id)
  await tokensFrame('tokens-leftover-revoked', [2, 9])
})

// ===========================================================================
// Chapter 8: a project that drifted the way a live one does, put back by ONE
// `task devsecops:reload`, which replaces tokens that still worked: exactly what
// init must NOT do (chapters 1 and 5).
// ===========================================================================

const RELOAD_PROJECT = 'e2e-framework-reload'
const PIPELINE_FILE = '.gitlab-ci.yml'
const HAND_EDIT = '# a hand-edited line the toolbox never wrote'
const HAND_EDIT_TITLE = 'chore: tweak the pipeline by hand'
// The four files the toolbox writes a few lines of and the project owns the
// rest of: one line of the project's own at the end of each, which a reload
// must leave where it is.
const PROJECT_LINES = {
  '.env.dist': 'APP_URL=https://app.example.org',
  '.env.dev': 'APP_URL=http://localhost:3000', // DevSkim: ignore DS162092,DS137138 -- A project's own development setting written into a test fixture; nothing serves it.
  '.config/megalinter/config.yml': 'SHOW_ELAPSED_TIME: true',
  '.config/trivy/trivyignore.yml': '  - {id: DS002, paths: [project/legacy/Dockerfile]}'
}
const PROJECT_LINES_TITLE = "chore: add the project's own settings"
// A release moves the version in VERSION and in the Commitizen settings, and
// Commitizen stops when the two disagree: the version is the project's, and a
// reload must leave it in both.
const CZ_CONFIG = '.config/commitizen/cz.yaml'
const RELEASED = '0.2.0'
const RELEASE_TITLE = `build: bump version 0.1.0 → ${RELEASED}`
const RESTORE_BRANCH = 'reload-framework'
const RESTORE_TITLE = 'chore: put the framework files back'

function protectedBranchUrl () {
  return `${BASE_URL}/api/v4/projects/${encodedProjectPath(projectName)}/protected_branches/main`
}

async function pushAccessLevels () {
  const res = await freshGet(protectedBranchUrl(), await getRootHeaders())
  return ((res.data || {}).push_access_levels || []).map(l => l.access_level)
}

// Both automation tokens, by name, as { name: id }: the ids are what proves a
// reload replaced them rather than kept them.
async function automationTokenIds () {
  const ids = {}
  for (const name of [TOKEN, RENOVATE_TOKEN]) {
    const found = (await tokensNamed(name)).filter(t => t.active && !t.revoked)
    if (found.length !== 1) {
      throw new Error(`Expected exactly 1 active token "${name}" for ${projectName}, found ${found.length}`)
    }
    ids[name] = found[0].id
  }
  return ids
}

function git (command) {
  return execSync(command, { cwd: repoDirFor(projectName), stdio: 'pipe', timeout: 120000, encoding: 'utf8' }).trim()
}

// A project GENERATED from the template (so it carries a real answers file for
// the reload to read), pushed to its own GitLab project, with the GitLab side
// provisioned the way install day leaves it. Chapter 1 already signed the
// browser in.
async function provisionGeneratedProject (name) {
  projectName = name
  await GitLabProjectPage.deleteProjectIfExists(
    BASE_URL,
    process.env.TASK_GITLAB_ROOT_USER,
    process.env.TASK_GITLAB_ROOT_PASSWORD,
    projectPath(name)
  )
  const minted = await createLambdaPersonalAccessToken(
    `glab-cli-token-for-${name}`, ['api', 'write_repository'], await getRootHeaders()
  )
  glabToken = minted.token
  mintedPatIds.push(minted.id)
  repoDirs.push(repoDirFor(name))

  // No README: the generated project's own first commit is what lands on main,
  // so the push below is a plain fast-forward.
  const created = await createProject(
    { name, visibility: 'public', initialize_with_readme: false },
    { 'PRIVATE-TOKEN': glabToken }
  )
  if (created.status >= 400) {
    throw new Error(`Failed to create project "${name}" (status ${created.status}): ${JSON.stringify(created.data)}`)
  }

  // Render at release 1.0.0 of a versioned copy of the template, so the answers
  // file records a release `copier recopy --vcs-ref :current:` can go back to.
  reloadTemplate = prepareVersionedTemplate()
  const rendered = renderProjectFromTemplate(reloadTemplate, '1.0.0')
  execSync(`rm -rf ${repoDirFor(name)} && mv ${rendered} ${repoDirFor(name)}`)

  const lambdaUser = process.env.TASK_GITLAB_LAMBDA_USER
  const remote = new URL(`${BASE_URL}/${lambdaUser}/${name}.git`)
  remote.username = lambdaUser
  remote.password = glabToken
  git(`git remote add origin ${remote} && git push -q -u origin main`)

  // The GitLab side only (tokens, merge settings, protected branch): the
  // toolchain is already installed by chapter 1, and dev:setup-environment
  // mutates it globally.
  runTask('task devsecops:init:configure')
}

// What a maintainer clicking through the settings does: drop the strict rule
// and let Maintainers push to the main branch again.
async function loosenMainBranch () {
  const headers = await getRootHeaders()
  await freshDelete(protectedBranchUrl(), headers)
  const res = await freshPost(
    `${BASE_URL}/api/v4/projects/${encodedProjectPath(projectName)}/protected_branches?name=main&merge_access_level=40&push_access_level=40`,
    {}, headers
  )
  if (res.status >= 400) throw new Error(`Failed to loosen main (status ${res.status}): ${JSON.stringify(res.data)}`)
  if (!(await pushAccessLevels()).includes(40)) {
    throw new Error('Expected main to allow Maintainer pushes after the hand loosening')
  }
}

storyboardStep(Given, 'a project the framework set up, whose main branch someone then loosened by hand', async () => {
  await provisionGeneratedProject(RELOAD_PROJECT)
  tokenIdsBeforeReload = await automationTokenIds()
  await loosenMainBranch()
  await protectedBranchFrame('reload-branch-loosened')
})

storyboardStep(Given, 'the project added its own settings to .env.dist, .env.dev, the MegaLinter settings and the Trivy ignore list', async () => {
  for (const [file, line] of Object.entries(PROJECT_LINES)) {
    fs.appendFileSync(`${repoDirFor(projectName)}/${file}`, `${line}\n`)
  }
  git(`git commit --quiet --no-verify -am "${PROJECT_LINES_TITLE}" && git push -q --no-verify origin main`)
  const sha = git('git rev-parse HEAD')
  const headers = await getRootHeaders()
  const head = (await listCommits(projectName, 'main', headers))[0]
  if (head.id !== sha || head.title !== PROJECT_LINES_TITLE) {
    throw new Error(`Expected "${PROJECT_LINES_TITLE}" (${sha}) on top of main, found "${head.title}" (${head.id})`)
  }
  for (const [file, line] of Object.entries(PROJECT_LINES)) {
    if (!(await getRepositoryFile(projectName, file, 'main', headers)).includes(line)) {
      throw new Error(`${file} on main does not carry the project's line "${line}"`)
    }
  }
  await commitFrame('reload-project-lines', sha, { waitText: PROJECT_LINES['.env.dist'], height: 1100, scrollTo: scrollToCommitTitle })
})

storyboardStep(Given, 'the project released version 0.2.0, written to VERSION and to the Commitizen settings', async () => {
  const dir = repoDirFor(projectName)
  const cz = fs.readFileSync(`${dir}/${CZ_CONFIG}`, 'utf8')
  if (!/^ {2}version: 0\.1\.0$/m.test(cz)) throw new Error(`Expected ${CZ_CONFIG} at version 0.1.0 before the release:\n${cz}`)
  fs.writeFileSync(`${dir}/${CZ_CONFIG}`, cz.replace(/^ {2}version: 0\.1\.0$/m, `  version: ${RELEASED}`))
  fs.writeFileSync(`${dir}/VERSION`, `${RELEASED}\n`)
  git(`git commit --quiet --no-verify -am "${RELEASE_TITLE}" && git push -q --no-verify origin main`)
  const sha = git('git rev-parse HEAD')
  const headers = await getRootHeaders()
  const head = (await listCommits(projectName, 'main', headers))[0]
  if (head.id !== sha || head.title !== RELEASE_TITLE) {
    throw new Error(`Expected "${RELEASE_TITLE}" (${sha}) on top of main, found "${head.title}" (${head.id})`)
  }
  if (!(await getRepositoryFile(projectName, CZ_CONFIG, 'main', headers)).includes(`  version: ${RELEASED}\n`) ||
    (await getRepositoryFile(projectName, 'VERSION', 'main', headers)).trim() !== RELEASED) {
    throw new Error(`Expected ${CZ_CONFIG} and VERSION on main at version ${RELEASED}`)
  }
  // The pipeline's workflow rules skip a "build: bump version" commit: no
  // pipeline to wait for.
  await commitFrame('reload-release-version', sha, { waitText: `version: ${RELEASED}`, height: 800, scrollTo: scrollToCommitTitle, pipeline: false })
})

storyboardStep(Given, 'someone pushed a hand edit of the pipeline file straight to the main branch', async () => {
  fs.appendFileSync(`${repoDirFor(projectName)}/${PIPELINE_FILE}`, `${HAND_EDIT}\n`)
  // The push goes through only because the main branch was loosened.
  git(`git commit --quiet --no-verify -am "${HAND_EDIT_TITLE}" && git push -q --no-verify origin main`)
  const sha = git('git rev-parse HEAD')
  const headers = await getRootHeaders()
  const head = (await listCommits(projectName, 'main', headers))[0]
  if (head.id !== sha || head.title !== HAND_EDIT_TITLE) {
    throw new Error(`Expected "${HAND_EDIT_TITLE}" (${sha}) on top of main, found "${head.title}" (${head.id})`)
  }
  if (!(await getRepositoryFile(projectName, PIPELINE_FILE, 'main', headers)).includes(HAND_EDIT)) {
    throw new Error(`${PIPELINE_FILE} on main does not carry the hand edit`)
  }
  await commitFrame('reload-hand-edit', sha, { waitText: HAND_EDIT })
})

storyboardStep(When, 'the developer reloads the framework, both automation tokens are revoked and replaced by new ones', async () => {
  const output = runTask('task devsecops:reload')
  assertPrinted(output, ['Copier recopy completed successfully', BRANCH_DONE, '♻️ Framework reloaded'])
  const refreshes = output.split('Force refresh: revoking existing token').length - 1
  if (refreshes !== 2) throw new Error(`Expected reload to force-refresh 2 tokens, it refreshed ${refreshes}:\n${output}`)
  const after = await automationTokenIds()
  for (const name of [TOKEN, RENOVATE_TOKEN]) {
    if (after[name] === tokenIdsBeforeReload[name]) {
      throw new Error(`Expected "${name}" to be a new token after the reload, still id ${after[name]}`)
    }
    const old = (await tokensNamed(name)).find(t => t.id === tokenIdsBeforeReload[name])
    if (!old || !old.revoked) throw new Error(`Expected the install-day "${name}" (${tokenIdsBeforeReload[name]}) to be revoked`)
    await assertVariableIsToken(name, after[name])
  }
  await tokensFrame('reload-tokens-replaced', [2, 2])
})

storyboardStep(Then, 'the main branch is locked down again', async () => {
  const levels = await pushAccessLevels()
  if (!levels.includes(0) || levels.includes(40)) {
    throw new Error(`Expected main to allow no push at all after the reload, got access levels ${JSON.stringify(levels)}`)
  }
  await protectedBranchFrame('reload-branch-strict')
})

storyboardStep(Then, 'the developer sends the restored pipeline file back through a merge request', async () => {
  // The project's own lines are still in the four files it shares with the
  // toolbox: the reload put back the toolbox's files, not the project's.
  for (const [file, line] of Object.entries(PROJECT_LINES)) {
    if (!fs.readFileSync(`${repoDirFor(projectName)}/${file}`, 'utf8').includes(line)) {
      throw new Error(`Expected the reload to keep the project's line "${line.trim()}" in ${file}, it is gone`)
    }
  }
  // The release version is the project's too: still the one in VERSION.
  const czAfter = fs.readFileSync(`${repoDirFor(projectName)}/${CZ_CONFIG}`, 'utf8')
  const versionAfter = fs.readFileSync(`${repoDirFor(projectName)}/VERSION`, 'utf8').trim()
  if (!czAfter.includes(`  version: ${RELEASED}\n`) || versionAfter !== RELEASED) {
    throw new Error(`Expected the reload to keep version ${RELEASED} in ${CZ_CONFIG} and VERSION, VERSION says ${versionAfter} and ${CZ_CONFIG}:\n${czAfter}`)
  }
  // reload touched exactly one file: the pipeline file, without the hand edit.
  const changed = git('git status --porcelain')
  if (changed !== `M ${PIPELINE_FILE}`) throw new Error(`Expected reload to change only ${PIPELINE_FILE}, git status says:\n${changed}`)
  if (fs.readFileSync(`${repoDirFor(projectName)}/${PIPELINE_FILE}`, 'utf8').includes(HAND_EDIT)) {
    throw new Error(`Expected the reload to restore ${PIPELINE_FILE}, the hand edit is still there`)
  }
  git(`git switch -q -c ${RESTORE_BRANCH} && git commit --quiet --no-verify -am "${RESTORE_TITLE}" && ` +
    `git push -q --no-verify -o merge_request.create -o merge_request.target=main origin ${RESTORE_BRANCH}`)
  const sha = git('git rev-parse HEAD')
  const headers = await getRootHeaders()
  const mrs = await waitFor(`a merge request from ${RESTORE_BRANCH}`, async () => {
    const found = (await listProjectMergeRequests(projectName, headers, `?source_branch=${RESTORE_BRANCH}`)).data || []
    return found.length && found
  })
  if (mrs.length !== 1 || mrs[0].target_branch !== 'main') {
    throw new Error(`Expected one merge request from ${RESTORE_BRANCH} to main, found ${JSON.stringify(mrs.map(m => [m.iid, m.target_branch]))}`)
  }
  const diff = (await freshGet(
    `${BASE_URL}/api/v4/projects/${encodedProjectPath(projectName)}/repository/commits/${sha}/diff`, headers
  )).data || []
  if (diff.length !== 1 || diff[0].new_path !== PIPELINE_FILE || !diff[0].diff.includes(`-${HAND_EDIT}`)) {
    throw new Error(`Expected the commit to remove the hand edit from ${PIPELINE_FILE} only, got ${JSON.stringify(diff.map(d => d.new_path))}`)
  }
  await commitFrame('reload-restore', sha, {
    waitText: HAND_EDIT,
    prepare: () => I.waitForText('1 merge request', 60)
  })
})

// ===========================================================================
// Chapter 9, same project: the order an update from an earlier toolbox goes
// through. Its jobs name no environment, so a token kept for one would no
// longer reach the release. init must wait for the update on the main branch.
// ===========================================================================

const JOBS_BY_ENVIRONMENT = { release: ['plan', 'release'], renovate: ['feedback'] }
const ENVIRONMENT_LINES = /^ {2}environment:\n(?: {4}.*\n)+/m

async function assertJobEnvironments (expected) {
  const { data } = await lintProjectCi(projectName, await getRootHeaders())
  const actual = Object.fromEntries((data.jobs || []).map(job => [job.name, job.environment]))
  for (const [job, environment] of Object.entries(expected)) {
    if (actual[job] !== environment) {
      throw new Error(`Expected the job "${job}" on main to name the environment ${environment}, GitLab says ${actual[job]}`)
    }
  }
}

function pushToMain (title) {
  git(`git commit --quiet --no-verify -am "${title}" && git push -q --no-verify origin HEAD:main`)
}

storyboardStep(When, 'the developer runs init while the main branch still has the jobs of an earlier toolbox, every job keeps reading both tokens', async () => {
  await loosenMainBranch()
  git('git switch -q main')
  for (const job of Object.values(JOBS_BY_ENVIRONMENT).flat()) {
    const file = `${repoDirFor(projectName)}/.config/gitlab/ci/devsecops/${job}.yml`
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(ENVIRONMENT_LINES, ''))
  }
  pushToMain('chore: go back to the jobs of an earlier toolbox')
  await assertJobEnvironments({ plan: null, release: null, feedback: null })
  for (const name of [TOKEN, RENOVATE_TOKEN]) await openToEveryJob(name)

  const before = await automationTokenIds()
  assertPrinted(runTask('task devsecops:init:configure'), [
    "these jobs do not name the 'release' environment yet: plan, release",
    "these jobs do not name the 'renovate' environment yet: feedback"
  ])
  await assertVariableEnvironments({ [TOKEN]: '*', [RENOVATE_TOKEN]: '*' })
  for (const name of [TOKEN, RENOVATE_TOKEN]) await assertVariableIsToken(name, before[name])
  await variablesFrame('variables-earlier-toolbox')
})

storyboardStep(When, 'the toolbox update reaches the main branch, the same command keeps each token for the jobs that use it', async () => {
  await loosenMainBranch()
  git('git revert --no-commit HEAD')
  pushToMain('chore: update the toolbox')
  await assertJobEnvironments({ plan: 'release', release: 'release', feedback: 'renovate' })

  const before = await automationTokenIds()
  assertPrinted(runTask('task devsecops:init:configure'), [
    `CI/CD variable '${TOKEN}' is now kept for the 'release' environment`,
    `CI/CD variable '${RENOVATE_TOKEN}' is now kept for the 'renovate' environment`
  ])
  await assertVariableEnvironments({ [TOKEN]: 'release', [RENOVATE_TOKEN]: 'renovate' })
  for (const name of [TOKEN, RENOVATE_TOKEN]) await assertVariableIsToken(name, before[name])
  await variablesFrame('variables-each-for-its-jobs')
})

// ===========================================================================
// Chapter 10, same project: the release token's CI/CD variable is hidden, so
// GitLab gives its value to the jobs and to nobody else. init must keep the
// token it cannot check and say so, and a forced refresh must still finish.
// ===========================================================================

async function assertVariableIsHidden () {
  const { data } = await readProjectVariable(projectName, TOKEN, await getRootHeaders())
  if (data.hidden !== true || data.value) throw new Error(`Expected "${TOKEN}" to be hidden and GitLab to give no value for it`)
}

storyboardStep(When, "someone makes the release token's CI/CD variable again as a hidden one, open to every job", async () => {
  const headers = await getRootHeaders()
  hiddenToken = { id: (await automationTokenIds())[TOKEN], value: await variableValue(TOKEN) }
  // GitLab only hides a variable when it is created.
  const removed = await freshDelete(`${BASE_URL}/api/v4/projects/${encodedProjectPath(projectName)}/variables/${TOKEN}`, headers)
  if (removed.status >= 400) throw new Error(`Failed to delete "${TOKEN}" (${removed.status})`)
  const made = await createProjectVariable(projectName, {
    key: TOKEN, value: hiddenToken.value, masked_and_hidden: true, protected: true, environment_scope: '*'
  }, headers)
  if (made.status >= 400) throw new Error(`Failed to make "${TOKEN}" hidden (${made.status})`)
  await assertVariableIsHidden()
  await variablesFrame('variables-hidden-every-job', { hidden: { [TOKEN]: hiddenToken.value } })
})

storyboardStep(When, 'the developer runs the same command, only the release jobs can read the hidden variable and its token is kept', async () => {
  const output = runTask('task devsecops:init:configure')
  assertPrinted(output, [
    `CI/CD variable '${TOKEN}' is now kept for the 'release' environment`,
    `could not check that it holds token #${hiddenToken.id}`,
    `Token '${TOKEN}' exists and is valid`
  ])
  assertNoTokenPrinted(output, [hiddenToken.value])
  await assertVariableIsHidden()
  await assertVariableEnvironments({ [TOKEN]: 'release', [RENOVATE_TOKEN]: 'renovate' })
  const kept = (await automationTokenIds())[TOKEN]
  if (kept !== hiddenToken.id) throw new Error(`init replaced the release token ${hiddenToken.id} with ${kept}`)
  await assertSignsInAs(hiddenToken.value, hiddenToken.id, 'The release token in the hidden variable')
  await variablesFrame('variables-hidden-release-jobs', { hidden: { [TOKEN]: hiddenToken.value } })
})

storyboardStep(When, 'the developer forces a new release token, it goes into the hidden variable and the old one is revoked', async () => {
  const output = runTask(REFRESH)
  const { active, revoked } = await assertReleaseTokens(1, 2)
  if (active[0].id === hiddenToken.id) throw new Error(`The refresh kept the release token ${hiddenToken.id}`)
  if (!revoked.some(t => t.id === hiddenToken.id)) throw new Error(`The refresh left the old release token ${hiddenToken.id} active`)
  assertPrinted(output, [`could not check that it holds token #${active[0].id}`, `Revoked the old token #${hiddenToken.id}`])
  assertNoTokenPrinted(output, [hiddenToken.value])
  await assertVariableIsHidden()
  await tokensFrame('tokens-hidden-variable-refreshed', [2, 3])
})
