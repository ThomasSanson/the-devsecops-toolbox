/* global inject After Given Then */
/**
 * @apt-update-retry: the script that updates apt in the test images tries again
 * when Ubuntu's package server sends a package list of the wrong size (issue
 * #405). The stand-in server does it once, and apt is told to know no other
 * server: the machine's own apt is left alone. One local terminal, one card.
 */

const fs = require('fs')
const path = require('path')
const { toolboxRepository } = require('../helpers/frameworkCopy')
const { openLocalTerminal } = require('../helpers/localTerminal')
const { aptEnvironment, startPackageServer } = require('../helpers/packageServer')
const { terminalCard } = require('../terminal/capture')
const { storyboardStep } = require('../../../../../.config/codeceptjs/storyboard')

const { I } = inject()

// Fixed paths and ports: the prompt and apt's rows print them.
const ROOT = '/tmp/e2e-apt-update-retry'
const PROJECT = path.join(ROOT, 'project')
const APT = path.join(ROOT, 'apt')
const TERMINAL_PORT = 7725
const SERVER_PORT = 7726
const UPDATE_LINE = 'sh .config/apt/update.sh && apt-cache policy hello'
const PAUSE_SECONDS = '2'

const owns = (test, tag) => Boolean(test && test.tags && test.tags.includes(tag))

let packageServer = null
let closeTerminal = null

After((test) => {
  if (!owns(test, '@apt-update-retry')) return
  if (closeTerminal) closeTerminal()
  closeTerminal = null
  if (packageServer) packageServer.stop()
  packageServer = null
  fs.rmSync(ROOT, { recursive: true, force: true })
})

storyboardStep(Given, 'a package server in the middle of an update, which sends a list of the wrong size once', async () => {
  fs.rmSync(ROOT, { recursive: true, force: true })
  fs.mkdirSync(PROJECT, { recursive: true })
  toolboxRepository(PROJECT)
  packageServer = await startPackageServer({ wrongAnswers: 1, port: SERVER_PORT })
  const env = { ...process.env, ...aptEnvironment(APT, SERVER_PORT), APT_UPDATE_PAUSE: PAUSE_SECONDS, LC_ALL: 'C.UTF-8' }
  closeTerminal = await openLocalTerminal(I, { cwd: PROJECT, env, port: TERMINAL_PORT })
})

storyboardStep(Then, 'the script says the first try failed, and the second gets the package list', async () => {
  const screen = await terminalCard(I, 'apt-update-retry-second-try', UPDATE_LINE)
  for (const text of ['File has unexpected size', 'attempt 1/5 failed with exit code 100', 'Candidate: 1.0']) {
    if (!screen.includes(text)) throw new Error(`Expected the card to show ${JSON.stringify(text)}:\n${screen}`)
  }
  if (screen.includes('attempt 2/5')) throw new Error(`Expected the second try to pass:\n${screen}`)
  if (packageServer.downloads() !== 2) throw new Error(`Expected two downloads of the package list, got ${packageServer.downloads()}`)
})
