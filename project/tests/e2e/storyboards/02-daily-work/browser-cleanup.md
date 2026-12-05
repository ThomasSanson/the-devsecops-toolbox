# The CodeceptJS browser container stops when the tests end

**Scenario:** codeceptjs:docker stops its browser container after a failed run

<a name="storyboard-result"></a>

> [!tip] PASSED
> 3 steps · 3 frames

**On this page**

[Result](#storyboard-result) · [Replay and source](#storyboard-replay)

<table width="100%">
<tr>
<th width="50%">

**1. Given a project whose browser container reports one failed scenario**

</th>
<th width="50%">

**2. When the tests run through codeceptjs:docker and fail**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Given a project whose browser container reports one failed scenario](../../screenshots/base/02-daily-work/browser-cleanup/stand-in-browser-container.webp)](../../screenshots/base/02-daily-work/browser-cleanup/stand-in-browser-container.webp)

A new project named acme-browser, generated with every default answer. Its tests start the browser through codeceptjs:docker, with the stand-in compose file shown here: one codeceptjs service, built on Alpine, whose codeceptjs command reports one failed scenario.

<details>
<summary>Command</summary>

```shell
cat project/tests/browser/docker-compose.yml
```

</details>

</td>
<td width="50%" valign="top">

[![When the tests run through codeceptjs:docker and fail](../../screenshots/base/02-daily-work/browser-cleanup/run-fails.webp)](../../screenshots/base/02-daily-work/browser-cleanup/run-fails.webp)

The task starts the container, copies the tests in, runs them and copies the reports back. The stand-in reports its failed scenario, so the task stops with exit code 1.

<details>
<summary>Command</summary>

```shell
task -x codeceptjs:docker TASK_CODECEPTJS_COMPOSE_COMMAND="docker compose --progress quiet -p acme-browser -f project/tests/browser/docker-compose.yml" TASK_CODECEPTJS_TESTS_PATH_HOST=project/tests/browser; echo "exit code: $?"
```

</details>

</td>
</tr>
</table>

<table width="100%">
<tr>
<th width="50%">

**3. Then no container of the run is left running**

</th>
<th width="50%">



</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Then no container of the run is left running](../../screenshots/base/02-daily-work/browser-cleanup/nothing-left-running.webp)](../../screenshots/base/02-daily-work/browser-cleanup/nothing-left-running.webp)

Docker lists the containers of the acme-browser project that still run. There are none: the task stopped the browser container on its way out, even though the tests failed.

<details>
<summary>Command</summary>

```shell
echo "running: $(docker ps -q --filter label=com.docker.compose.project=acme-browser | wc -l)"
```

</details>

</td>
<td width="50%" valign="top">



</td>
</tr>
</table>

<a name="storyboard-replay"></a>

<details>
<summary>Replay this scenario · source and checks</summary>

```shell
task test -- --grep "@browser-cleanup"
```

**Source**

```text
project/tests/e2e/features/02-daily-work/browser-cleanup.feature
```

Every frame is its own pixel baseline (tolerance: 0).

</details>
