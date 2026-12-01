# The toolbox scripts run on a Mac's own tools

**Scenario:** On a Mac, the Docker and Node installers and the agent runner get through without Linux's tools

<a name="storyboard-result"></a>

> [!tip] PASSED
> 4 steps · 4 frames

**On this page**

[Result](#storyboard-result) · [Replay and source](#storyboard-replay)

<table width="100%">
<tr>
<th width="50%">

**1. Given a Mac without flock or GNU timeout, where an earlier setup left a docker it cannot run**

</th>
<th width="50%">

**2. When the developer runs the Docker installer, it removes that docker, names Docker Desktop, OrbStack and Colima, and lets the setup go on**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Given a Mac without flock or GNU timeout, where an earlier setup left a docker it cannot run](../../screenshots/base/01-install/macos-tools/mac-without-linux-tools.webp)](../../screenshots/base/01-install/macos-tools/mac-without-linux-tools.webp)

The machine answers Darwin, like a Mac. It has no flock and no timeout, two Linux tools macOS does not ship. An earlier setup left the Linux docker in \~/.local/bin: the Mac cannot run it.

<details>
<summary>Command</summary>

```shell
uname -s; type flock timeout; docker --version
```

</details>

</td>
<td width="50%" valign="top">

[![When the developer runs the Docker installer, it removes that docker, names Docker Desktop, OrbStack and Colima, and lets the setup go on](../../screenshots/base/01-install/macos-tools/docker-installer-on-mac.webp)](../../screenshots/base/01-install/macos-tools/docker-installer-on-mac.webp)

The Docker installer removes the docker that cannot run. It downloads nothing: it names the three applications that run containers on a Mac, and ends with the exit code 0 so the setup goes on.

<details>
<summary>Command</summary>

```shell
sh .config/docker/install.sh; echo "exit code $?"; ls ~/.local/bin/docker
```

</details>

</td>
</tr>
</table>

<table width="100%">
<tr>
<th width="50%">

**3. Then two Node installers started at once both finish without flock**

</th>
<th width="50%">

**4. And the agent runner stops a task that runs past its time limit and comes back 124, without GNU timeout**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Then two Node installers started at once both finish without flock](../../screenshots/base/01-install/macos-tools/node-installers-without-flock.webp)](../../screenshots/base/01-install/macos-tools/node-installers-without-flock.webp)

Two Node installers start at the same time, as parallel tasks do. Without flock they take turns on a lock folder, and both finish.

<details>
<summary>Command</summary>

```shell
(bash .config/node/install.sh >/tmp/node-1.log 2>&1 & bash .config/node/install.sh >/tmp/node-2.log 2>&1; wait); tail -n 2 /tmp/node-1.log /tmp/node-2.log
```

</details>

</td>
<td width="50%" valign="top">

[![And the agent runner stops a task that runs past its time limit and comes back 124, without GNU timeout](../../screenshots/base/01-install/macos-tools/agent-runner-without-timeout.webp)](../../screenshots/base/01-install/macos-tools/agent-runner-without-timeout.webp)

The project's slow task sleeps for ten minutes. Without GNU timeout, the agent runner stops it itself at the 3-second limit and comes back with the exit code 124.

<details>
<summary>Command</summary>

```shell
TASK_DEVSECOPS_AGENT_RUN_TIMEOUT=3 bash .config/devsecops/scripts/agent-run.sh slow; echo "exit code $?"
```

</details>

</td>
</tr>
</table>

<a name="storyboard-replay"></a>

<details>
<summary>Replay this scenario · source and checks</summary>

```shell
task test -- --grep "@macos-tools"
```

**Source**

```text
project/tests/e2e/features/01-install/macos-tools.feature
```

Every frame is its own pixel baseline (tolerance: 0).

</details>
