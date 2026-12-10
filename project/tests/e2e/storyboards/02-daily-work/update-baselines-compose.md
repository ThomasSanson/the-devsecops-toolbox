# The sample CodeceptJS compose forwards the baseline update mode

**Scenario:** the sample compose passes the update mode to the test container

<a name="storyboard-result"></a>

> [!tip] PASSED
> 3 steps · 3 frames

**On this page**

[Result](#storyboard-result) · [Replay and source](#storyboard-replay)

<table width="100%">
<tr>
<th width="50%">

**1. Given a project with the sample CodeceptJS compose**

</th>
<th width="50%">

**2. When the update mode is set outside CI**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Given a project with the sample CodeceptJS compose](../../screenshots/base/02-daily-work/update-baselines-compose/sample-environment.webp)](../../screenshots/base/02-daily-work/update-baselines-compose/sample-environment.webp)

A new project named acme-baselines, generated with every default answer. Its sample compose file for CodeceptJS sits in .config/codeceptjs/ and declares the environment of the codeceptjs service.

<details>
<summary>Command</summary>

```shell
grep -n "TASK_E2E_UPDATE_BASELINES\|CI=" .config/codeceptjs/docker-compose.sample.yml
```

</details>

</td>
<td width="50%" valign="top">

[![When the update mode is set outside CI](../../screenshots/base/02-daily-work/update-baselines-compose/mode-on.webp)](../../screenshots/base/02-daily-work/update-baselines-compose/mode-on.webp)

With TASK\_E2E\_UPDATE\_BASELINES\=1 and no CI variable, Docker Compose resolves the service environment. The update mode is 1 and CI is empty, so the engine writes the baselines and the Markdown pages.

<details>
<summary>Command</summary>

```shell
TASK_E2E_UPDATE_BASELINES=1 docker compose -f .config/codeceptjs/docker-compose.sample.yml --profile test config | grep -E "TASK_E2E_UPDATE_BASELINES|CI:"
```

</details>

</td>
</tr>
</table>

<table width="100%">
<tr>
<th width="50%">

**3. Then the test container receives no update mode by default**

</th>
<th width="50%">



</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Then the test container receives no update mode by default](../../screenshots/base/02-daily-work/update-baselines-compose/mode-off.webp)](../../screenshots/base/02-daily-work/update-baselines-compose/mode-off.webp)

Without the variable, both stay empty and the mode is off.

<details>
<summary>Command</summary>

```shell
docker compose -f .config/codeceptjs/docker-compose.sample.yml --profile test config | grep -E "TASK_E2E_UPDATE_BASELINES|CI:"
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
task test -- --grep "@update-baselines-compose"
```

**Source**

```text
project/tests/e2e/features/02-daily-work/update-baselines-compose.feature
```

Every frame is its own pixel baseline (tolerance: 0).

</details>
