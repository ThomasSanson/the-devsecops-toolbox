/**
 * A stand-in for Ubuntu's package server, in the middle of an update: its index
 * promises a package list of one size, and the first `wrongAnswers` downloads of
 * that list are one byte short. apt then stops on "File has unexpected size", as
 * it did in CI on 15/12/2026 (issue #405).
 *
 * Used by the unit test (../../../unit/apt-update-retry.test.js) and by the card
 * of the fresh-machine story (../steps/apt-update-retry.js).
 */
// cspell:ignore codename dists sourcelist sourceparts
const crypto = require('crypto')
const fs = require('fs')
const http = require('http')
const path = require('path')

// One package, so that a successful update has something to show.
const PACKAGES = Buffer.from([
  'Package: hello',
  'Version: 1.0',
  'Architecture: amd64',
  'Maintainer: The test suite <test@example.org>',
  'Description: the only package of the stand-in server',
  'Filename: pool/hello.deb',
  'Size: 1',
  `SHA256: ${'0'.repeat(64)}`,
  '',
  ''
].join('\n'))

const RELEASE = Buffer.from([
  'Origin: Stand-in',
  'Suite: noble-security',
  'Codename: noble-security',
  'Date: Tue, 15 Dec 2026 13:10:00 UTC',
  'Architectures: amd64',
  'Components: main',
  'SHA256:',
  ` ${crypto.createHash('sha256').update(PACKAGES).digest('hex')} ${PACKAGES.length} main/binary-amd64/Packages`,
  ''
].join('\n'))

/** Start the server on `port` (0: any free port). */
function startPackageServer ({ wrongAnswers, port = 0 }) {
  let downloads = 0
  const server = http.createServer((request, response) => {
    let body = null
    if (request.url === '/dists/noble-security/Release') body = RELEASE
    if (request.url === '/dists/noble-security/main/binary-amd64/Packages') {
      downloads += 1
      body = downloads <= wrongAnswers ? PACKAGES.subarray(0, -1) : PACKAGES
    }
    response.writeHead(body ? 200 : 404, { 'Content-Length': body ? body.length : 0 })
    response.end(body)
  })
  return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve({ // DevSkim: ignore DS162092 -- The test's own stand-in package server on loopback.
    port: server.address().port,
    downloads: () => downloads,
    stop: () => {
      server.closeAllConnections()
      server.close()
    }
  })))
}

/**
 * Write in `dir` an apt configuration that only knows the stand-in server, with
 * its lists and its cache in `dir` too: the machine's own apt is left alone.
 * Returns the environment that makes every apt command use it.
 */
function aptEnvironment (dir, port) {
  const lists = path.join(dir, 'lists')
  const cache = path.join(dir, 'cache')
  fs.mkdirSync(path.join(lists, 'partial'), { recursive: true })
  fs.mkdirSync(path.join(cache, 'archives', 'partial'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'sources.list'), `deb [trusted=yes] http://127.0.0.1:${port} noble-security main\n`) // DevSkim: ignore DS162092,DS137138 -- The test's own stand-in package server on loopback.
  fs.writeFileSync(path.join(dir, 'apt.conf'), [
    `Dir::Etc::sourcelist "${dir}/sources.list";`,
    'Dir::Etc::sourceparts "-";',
    `Dir::State::lists "${lists}";`,
    `Dir::Cache "${cache}";`,
    'APT::Architecture "amd64";',
    'APT::Architectures { "amd64"; };',
    'APT::Sandbox::User "root";',
    'Acquire::Languages "none";',
    ''
  ].join('\n'))
  return { APT_CONFIG: path.join(dir, 'apt.conf') }
}

module.exports = { startPackageServer, aptEnvironment }
