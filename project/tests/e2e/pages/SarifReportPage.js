const assert = require('assert/strict')
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const { execFileSync, spawnSync } = require('child_process')
const { renderProject, removeRendered } = require('../support/helpers/copierRender')

const remote = new URL('https://example.invalid/project.git')
remote.username = 'storyboard-user'
// A fake token, built so the secret scan of this repository does not report it.
remote.password = ['storyboard', 'test', 'token'].join('-')
const REMOTE = remote.href
const REPORTS = ['sarif/REPOSITORY_DEVSKIM.sarif', 'megalinter-report.sarif']

class SarifReportPage {
  command (file, args, options = {}) {
    return execFileSync(file, args, { encoding: 'utf8', timeout: 300000, ...options })
  }

  prepare () {
    this.dir = renderProject()
    const quality = 'ENABLE_LINTERS: [REPOSITORY_DEVSKIM]\nSARIF_REPORTER: true\nCLEAR_REPORT_FOLDER: true\nVALIDATE_ALL_CODEBASE: true\n'
    fs.mkdirSync(path.join(this.dir, 'project'), { recursive: true })
    fs.writeFileSync(path.join(this.dir, 'project/quality.yml'), quality)
    fs.writeFileSync(path.join(this.dir, 'project/transport.js'), "module.exports = 'http:" + "//example.org/health'\n")
    for (const args of [
      ['init', '--quiet', '--initial-branch=main'],
      ['config', 'user.name', 'Storyboard'],
      ['config', 'user.email', 'storyboard@example.invalid'],
      ['config', 'core.hooksPath', '/dev/null'],
      ['remote', 'add', 'origin', REMOTE],
      ['add', '-A'], ['commit', '--quiet', '-m', 'test: native SARIF provenance']
    ]) this.command('git', ['-C', this.dir, ...args])
    const version = JSON.parse(fs.readFileSync(path.join(this.dir, '.config/megalinter/package.json'))).dependencies['mega-linter-runner']
    this.container = 'sarif-provenance-' + process.pid
    this.command('docker', ['create', '--name', this.container, '--network', 'none',
      '--security-opt', 'no-new-privileges', '--workdir', '/workspace',
      '--entrypoint', '/bin/sleep', 'ghcr.io/oxsecurity/megalinter:v' + version, 'infinity'])
    this.command('docker', ['cp', this.dir + '/.', this.container + ':/workspace'])
    this.command('docker', ['cp', '/usr/local/bin/task', this.container + ':/usr/local/bin/task'])
    this.command('docker', ['start', this.container])
    return this.command('git', ['-C', this.dir, 'remote', '-v']) +
      this.command('cat', ['project/transport.js', 'project/quality.yml'], { cwd: this.dir })
  }

  run (corrected) {
    if (corrected) {
      this.command('docker', ['exec', this.container, 'sed', '-i', 's/http:/https:/', 'project/transport.js'])
    }
    const result = spawnSync('docker', ['exec', this.container, 'task', 'megalinter:ci',
      'TASK_MEGALINTER_CONFIG=project/quality.yml'],
    { encoding: 'utf8', timeout: 300000 })
    assert.equal(result.error, undefined, 'The actual native task must complete')
    fs.mkdirSync(path.join(__dirname, '../_output/sarif-provenance'), { recursive: true })
    fs.writeFileSync(path.join(__dirname, '../_output/sarif-provenance', corrected ? 'passing.log' : 'failing.log'),
      result.stdout + result.stderr)
    assert.equal(result.status, corrected ? 0 : 201, 'The real task must preserve the scanner verdict')
    const documents = REPORTS.map(file => JSON.parse(this.command('docker', ['exec', this.container,
      'cat', '/workspace/megalinter-reports/' + file])))
    for (const document of documents) {
      const provenance = document.runs.flatMap(run => run.versionControlProvenance || [])
      assert.ok(provenance.length, 'Native repository provenance must remain available')
      for (const source of provenance) {
        assert.equal(source.repositoryUri, 'https://example.invalid/project.git',
          'SARIF repository provenance must not contain credentials')
      }
      const findings = document.runs.flatMap(run => run.results || [])
      assert.equal(findings.length, corrected ? 0 : 1, 'Native findings must be preserved')
      if (!corrected) {
        assert.equal(findings[0].ruleId, 'DS137138')
        assert.ok(findings[0].message.text.includes('Insecure URL'))
        assert.ok(findings[0].locations[0].physicalLocation.artifactLocation.uri.endsWith('project/transport.js'))
      }
    }
    assert.deepEqual(this.filesHolding(remote.password, '/workspace/megalinter-reports'), [],
      'No published file, scanner logs included, may hold the credentials')
    const directory = path.join(__dirname, '../_output/sarif-provenance', corrected ? 'passing' : 'failing')
    fs.mkdirSync(directory, { recursive: true })
    for (const file of REPORTS) {
      this.command('docker', ['cp', this.container + ':/workspace/megalinter-reports/' + file,
        path.join(directory, path.basename(file))])
    }
    return result.stdout + result.stderr
  }

  refuseInvalidReport () {
    const config = 'POST_COMMANDS:\n  - command: mkdir "$REPORT_OUTPUT_FOLDER/a.sarif"\n'
    this.command('docker', ['exec', this.container, 'bash', '-c',
      'printf %s "$1" >> project/quality.yml', 'fixture', config])
    const result = spawnSync('docker', ['exec', this.container, 'task', 'megalinter:ci',
      'TASK_MEGALINTER_CONFIG=project/quality.yml'], { encoding: 'utf8', timeout: 300000 })
    assert.equal(result.error, undefined, 'The real native task must complete')
    assert.equal(result.status, 201, 'The native scan and cleanup error must fail the task')
    const published = spawnSync('docker', ['exec', this.container, 'test', '-e',
      '/workspace/megalinter-reports'], { encoding: 'utf8' })
    assert.equal(published.status, 1, 'A failed cleanup must leave no raw artifact directory to publish')
    this.checkScannersSkipRawReports()
    return result.stdout + result.stderr
  }

  filesHolding (text, folder) {
    const found = spawnSync('docker', ['exec', this.container, 'grep', '-rlF', '-e', text, folder],
      { encoding: 'utf8', timeout: 60000 })
    assert.ok([0, 1].includes(found.status), 'The search must complete: ' + found.stderr)
    return found.stdout.split('\n').filter(file => file && !file.startsWith('/workspace/.git/'))
  }

  // The refused scan leaves its raw reports in place: a secret scanner that
  // read them would copy the credentials into its own, published, log.
  checkScannersSkipRawReports () {
    const raw = this.filesHolding(remote.password, '/workspace')
    assert.ok(raw.length, 'The refused scan must leave its raw reports to check')
    const token = ['glpat', crypto.randomBytes(10).toString('hex')].join('-')
    const secretsFoundWith = file => {
      this.command('docker', ['exec', this.container, 'sh', '-c', 'printf "token: %s\\n" "$1" > "$2"', 'probe', token, file])
      const scan = spawnSync('docker', ['exec', this.container, 'betterleaks', 'dir', '--redact', '--no-banner',
        '--config', '.config/betterleaks/config.toml', '.'], { encoding: 'utf8', timeout: 120000 })
      this.command('docker', ['exec', this.container, 'rm', file])
      assert.ok([0, 1].includes(scan.status), 'The secret scan must complete: ' + scan.stderr)
      return scan.status === 1
    }
    assert.ok(secretsFoundWith('/workspace/project/probe.txt'), 'The secret scan must find a token in the project')
    for (const report of raw) {
      assert.equal(secretsFoundWith(path.posix.join(path.posix.dirname(report), 'probe.txt')), false,
        'The secret scan must not read the raw reports: ' + report)
    }
  }

  cleanup () {
    if (this.container) this.command('docker', ['rm', '--force', this.container])
    if (this.dir) removeRendered(this.dir)
  }
}

module.exports = SarifReportPage
