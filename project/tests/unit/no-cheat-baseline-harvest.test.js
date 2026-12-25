/**
 * Two ways to switch a picture check off without touching `tolerance`: force
 * the baseline update, which copies whatever the screen shows over the
 * reference, or raise the pixel `threshold` above the 0.1 the framework ships.
 * The no-cheat gate must refuse both, and nothing that merely names or forwards
 * the setting.
 *
 *   node --test project/tests/unit/no-cheat-baseline-harvest.test.js
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFileSync, spawnSync } = require('child_process')

const REPO = process.env.REPO || (fs.existsSync('/workspace/.config/devsecops/scripts/check-no-cheat.sh') ? '/workspace' : path.resolve(__dirname, '../../..'))
const GATE = path.join(REPO, '.config', 'devsecops', 'scripts', 'check-no-cheat.sh')

const FLAG = 'TASK_E2E_UPDATE_BASELINES'

// One added line per file, written as quoted strings: the gate reads this file
// too, and must not find a switched-off check in its fixtures.
const REFUSED = {
  '.gitlab-ci.yml': '  TASK_E2E_UPDATE_BASELINES: "1"',
  '.config/gitlab/ci/e2e.yml': '    - TASK_E2E_UPDATE_BASELINES=1 task project:test:e2e',
  '.config/gitlab/ci/export.yml': '      export TASK_E2E_UPDATE_BASELINES=1',
  'project/docker-compose.yml': '      - TASK_E2E_UPDATE_BASELINES=1',
  'project/compose.test.yaml': '      - "TASK_E2E_UPDATE_BASELINES=1"',
  'project/Taskfile.yml': "      TASK_E2E_UPDATE_BASELINES: '1'",
  'project/tests/e2e/setup.js': "process.env.TASK_E2E_UPDATE_BASELINES = '1'",
  'project/tests/e2e/codecept.conf.js': '      threshold: 0.2,',
  'project/tests/a/codecept.conf.js': '      threshold: 0.11,',
  'project/tests/b/codecept.conf.js': '      threshold: 1,',
  'project/tests/f/codecept.conf.js': '      "threshold": 0.9,',
  'project/compose.default.yml': `      - ${FLAG}=\${${FLAG}:-1}`,
  'project/compose.map.yml': `      ${FLAG}: "\${${FLAG}:-1}"`,
  'project/app/.env.dev': `${FLAG}=1 # temporary`,
  'project/app/ci.env': `${FLAG}=1`,
  'project/app/Dockerfile': `ENV ${FLAG}=1`,
  'project/tests/g/codecept.conf.js': '    VisualHelper: { threshold: 0.3 },'
}
const ALLOWED = {
  'docker-compose.yml': `      - ${FLAG}=\${${FLAG}:-}`,
  '.config/gitlab/ci/off.yml': '  TASK_E2E_UPDATE_BASELINES: "0"',
  '.config/codeceptjs/README.md': 'TASK_E2E_UPDATE_BASELINES=1 task project:test:e2e',
  'project/app/Taskfile.yml': '        TASK_E2E_UPDATE_BASELINES=1  regenerate drifted baselines (local only)',
  'project/tests/c/codecept.conf.js': '      threshold: 0.1,',
  'project/tests/d/codecept.conf.js': '      threshold: 0.05,',
  'project/tests/e/codecept.conf.js': '      threshold: 0.100,',
  'project/tests/unit/alert.test.js': '  threshold: 80,',
  'project/app/Dockerfile.dev': `ENV ${FLAG}=0`,
  'project/tests/h/codecept.conf.js': '    VisualHelper: { threshold: 0.1 },',
  'project/tests/i/codecept.conf.js': '    // { threshold: 0.3 } would hide a change'
}

test('@no-cheat-baseline-harvest refuses a forced baseline update and a raised threshold, and only those', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'no-cheat-baseline-'))
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()
  const commit = (files, message) => {
    for (const [file, line] of Object.entries(files)) {
      const target = path.join(repo, file)
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.writeFileSync(target, line + '\n')
    }
    git('add', '-A')
    git('-c', 'user.name=dev', '-c', 'user.email=dev@example.org', 'commit', '-q', '-m', message)
    return git('rev-parse', 'HEAD')
  }
  try {
    git('init', '-q', '-b', 'main')
    const base = commit({ 'README.md': 'start' }, 'chore: start')
    commit({ ...REFUSED, ...ALLOWED }, 'feat: change')
    const run = spawnSync('bash', [GATE], { cwd: repo, env: { ...process.env, BASE: base }, encoding: 'utf8' })
    const output = run.stdout + run.stderr
    assert.equal(run.status, 1, output)
    for (const file of Object.keys(REFUSED)) assert.ok(output.includes(`${file}:1`), `${file} not refused\n${output}`)
    for (const file of Object.keys(ALLOWED)) assert.ok(!output.includes(` ${file}:1`), `${file} refused\n${output}`)
  } finally {
    fs.rmSync(repo, { recursive: true, force: true })
  }
})
