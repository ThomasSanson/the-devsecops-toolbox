/* global inject Given When Then After */
/**
 * Storyboard of features/01-install/macos-tools.feature: on a Mac, the Docker
 * and Node installers and the agent runner get through without the Linux
 * tools they used to assume (issue #379).
 *
 * ONE throwaway container of the compose `ubuntu` image standing in for a Mac:
 * uname answers Darwin, flock and timeout are taken away, Node is installed
 * beforehand (while uname still tells the truth, so nvm picks a Node this
 * machine runs), and the Linux docker the old installer left behind sits in
 * ~/.local/bin as a file this machine cannot run. ONE live terminal in a
 * project folder holding the working branch's .config and a slow task.
 * ONE Gherkin sentence = ONE card = ONE pixel baseline, asserted inside the
 * step (tolerance: 0), twinned with a check of the same fact on the machine.
 */
const assert = require('assert/strict')
const {
  shellEscape,
  runCommand,
  containerName,
  execInContainer,
  execInContainerAsUser,
  removeContainer,
  waitForTtyd
} = require('../helpers/docker')
const {
  CONTAINER_WORKDIR,
  PROJECT_DIR,
  prepareWorkingBranchInstaller,
  preinstallToolchain
} = require('../helpers/journeyContainer')
const { openTerminal, terminalCard } = require('../terminal/capture')
const { storyboardStep } = require('../../../../../.config/codeceptjs/storyboard')

const { I } = inject()

const HOME = '/home/bootstrap'
const STALE_DOCKER = `${HOME}/.local/bin/docker`
const LOCK_FILE = `${HOME}/.local/state/devsecops/node-install.lock.pid`
const SLOW = 'sleep 600'

// The fake uname of a Mac: Darwin for the system, arm64 for the machine.
const UNAME = `#!/bin/sh
case "$*" in
  "" | -s) echo Darwin ;;
  -m) echo arm64 ;;
  *) exec /usr/bin/uname "$@" ;;
esac
`

// The project's own slow task, for the agent runner to stop.
const TASKFILE = `version: "3"

tasks:
  slow:
    desc: Sleep for ten minutes
    cmds:
      - ${SLOW}
`

// Each run's folder is named after its start time and process id.
const RUN_MASKS = [[/tmp\/agent-runs\/\d{8}T\d{6}Z-\d+/g, 'tmp/agent-runs/<run>']]

let machine = null

After(() => {
  if (machine) removeContainer(machine)
  machine = null
})

function onMachine (script) {
  return execInContainerAsUser(machine, 'bootstrap', script, { timeout: 300000 })
}

function asRoot (name, script, what) {
  const result = execInContainer(name, script, { user: 'root' })
  if (result.exitCode !== 0) {
    removeContainer(name)
    throw new Error(`Failed to ${what}:\n${result.output}`)
  }
}

function asDeveloper (name, script, what) {
  const result = execInContainerAsUser(name, 'bootstrap', script, { timeout: 300000 })
  if (result.exitCode !== 0) {
    removeContainer(name)
    throw new Error(`Failed to ${what}:\n${result.output}`)
  }
}

function assertScreen (screen, lines) {
  for (const said of lines) {
    assert.ok(screen.includes(said), `Expected the card to show "${said}":\n${screen}`)
  }
}

// Off camera: the machine, the project folder with the toolbox's .config and a
// slow task, task and Node installed, then the Mac's tools put in place of
// Linux's, the stale docker left behind, and a terminal in the folder.
function setupMac () {
  const name = containerName()
  runCommand(`cd ${CONTAINER_WORKDIR}/project && docker compose run -d --name ${shellEscape(name)} ubuntu`, { timeout: 300000 })
  asRoot(name, `install -d -o bootstrap -g bootstrap ${PROJECT_DIR}`, 'create the project folder')
  prepareWorkingBranchInstaller(name)
  preinstallToolchain(name)
  runCommand(`docker cp ${shellEscape(`${CONTAINER_WORKDIR}/.config`)} ${shellEscape(`${name}:${PROJECT_DIR}/.config`)}`, { timeout: 300000 })
  asRoot(name, `chown -R bootstrap:bootstrap ${PROJECT_DIR}`, 'hand the project folder to the developer')
  asDeveloper(name, [
    `cd ${PROJECT_DIR}`,
    `cat > Taskfile.yml <<'EOF'\n${TASKFILE}EOF`,
    'bash .config/node/install.sh'
  ].join('\n'), 'install Node and write the slow task')
  asRoot(name, [
    'for tool in flock timeout; do path="$(command -v "$tool")" && mv "$path" "/root/linux-$tool"; done',
    `cat > /usr/local/bin/uname <<'EOF'\n${UNAME}EOF`,
    'chmod 0755 /usr/local/bin/uname'
  ].join('\n'), 'turn the machine into a stand-in Mac')
  // The first bytes of an x86-64 Linux program for a 64-bit ARM Mac: the
  // system refuses to run it, as macOS refused the Linux docker.
  asDeveloper(name, [
    `printf '\\177ELF\\002\\001\\001\\000\\000\\000\\000\\000\\000\\000\\000\\000' > ${STALE_DOCKER}`,
    `chmod +x ${STALE_DOCKER}`,
    `cd ${PROJECT_DIR} && nohup ttyd -p 7681 -W -t scrollback=5000 -t rendererType=dom bash >/tmp/ttyd.log 2>&1 &`,
    'sleep 1'
  ].join('\n'), 'leave the stale docker and start ttyd')
  waitForTtyd(name, 30000)
  return name
}

storyboardStep(Given, 'a Mac without flock or GNU timeout, where an earlier setup left a docker it cannot run', async () => {
  machine = setupMac()
  await openTerminal(I, machine, { width: 1440, height: 900 })
  const screen = await terminalCard(I, 'mac-without-linux-tools', 'uname -s; type flock timeout; docker --version')
  assertScreen(screen, ['Darwin', 'bash: type: flock: not found', 'bash: type: timeout: not found', 'cannot execute binary file'])
  assert.notEqual(onMachine('command -v flock || command -v timeout').exitCode, 0, 'The machine must have neither flock nor timeout')
  assert.equal(onMachine(`test -f ${STALE_DOCKER} && ! ${STALE_DOCKER} --version`).exitCode, 0, 'The stale docker must be there and unable to run')
})

storyboardStep(When, 'the developer runs the Docker installer, it removes that docker, names Docker Desktop, OrbStack and Colima, and lets the setup go on', async () => {
  const screen = await terminalCard(I, 'docker-installer-on-mac',
    'sh .config/docker/install.sh; echo "exit code $?"; ls ~/.local/bin/docker')
  assertScreen(screen, [
    `Removing ${STALE_DOCKER}: it cannot run on this machine.`,
    'On macOS, install Docker Desktop, OrbStack or Colima',
    'exit code 0',
    'No such file or directory'
  ])
  assert.ok(!screen.includes('download.docker.com/linux'), `The installer must download nothing on a Mac:\n${screen}`)
  assert.notEqual(onMachine(`test -e ${STALE_DOCKER}`).exitCode, 0, 'The stale docker must be gone')
})

storyboardStep(Then, 'two Node installers started at once both finish without flock', async () => {
  const screen = await terminalCard(I, 'node-installers-without-flock',
    '(bash .config/node/install.sh >/tmp/node-1.log 2>&1 & bash .config/node/install.sh >/tmp/node-2.log 2>&1; wait); tail -n 2 /tmp/node-1.log /tmp/node-2.log')
  const node = onMachine(`cat ${PROJECT_DIR}/.config/node/version`).output.trim()
  assert.equal(screen.split(`node installed successfully: v${node}`).length - 1, 2,
    `Both installers must end on "node installed successfully: v${node}":\n${screen}`)
  const logs = onMachine('cat /tmp/node-1.log /tmp/node-2.log').output
  assert.ok(!logs.includes('flock'), `No installer may reach for flock:\n${logs}`)
  assert.notEqual(onMachine(`test -e ${LOCK_FILE}`).exitCode, 0, 'The lock file must be gone once both finished')
})

storyboardStep(Then, 'the agent runner stops a task that runs past its time limit and comes back 124, without GNU timeout', async () => {
  const screen = await terminalCard(I, 'agent-runner-without-timeout',
    'TASK_DEVSECOPS_AGENT_RUN_TIMEOUT=3 bash .config/devsecops/scripts/agent-run.sh slow; echo "exit code $?"', { mask: RUN_MASKS })
  assertScreen(screen, ['task: slow', 'state: timed-out', 'exit_code: 124', 'exit code 124'])
  // The stop reaches the task's own command, not only task itself.
  const left = onMachine(`for cmd in /proc/[0-9]*/cmdline; do tr '\\0' ' ' < "$cmd" 2>/dev/null; echo; done | grep -x '${SLOW} *' || true`).output.trim()
  assert.equal(left, '', `The runner must stop the task's command too, still running:\n${left}`)
})
