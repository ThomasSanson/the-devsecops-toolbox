# a freshly generated project passes its own quality gate

**Scenario:** native security reports remove repository credentials without hiding findings

<a name="storyboard-result"></a>

> [!tip] PASSED
> 3 steps · 3 frames

**On this page**

[Result](#storyboard-result) · [Replay and source](#storyboard-replay)

<table width="100%">
<tr>
<th width="50%">

**1. Given a generated project has fake repository credentials and an insecure transport**

</th>
<th width="50%">

**2. When the native security task rejects the transport without publishing credentials**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Given a generated project has fake repository credentials and an insecure transport](../../screenshots/base/02-daily-work/sarif-provenance/sarif-controlled-project.webp)](../../screenshots/base/02-daily-work/sarif-provenance/sarif-controlled-project.webp)

A generated project uses a remote URL with deliberately fake credentials and an insecure transport fixture.

<details>
<summary>Command</summary>

```shell
git remote -v ; cat project/transport.js project/quality.yml
```

</details>

</td>
<td width="50%" valign="top">

[![When the native security task rejects the transport without publishing credentials](../../screenshots/base/02-daily-work/sarif-provenance/sarif-failed-scan.webp)](../../screenshots/base/02-daily-work/sarif-provenance/sarif-failed-scan.webp)

The real CI Task runs inside the MegaLinter image. DevSkim rejects HTTP, and both native and combined SARIF reports keep the finding without repository credentials.

<details>
<summary>Command</summary>

```shell
task megalinter:ci
```

</details>

</td>
</tr>
</table>

<table width="100%">
<tr>
<th width="50%">

**3. Then correcting the transport keeps clean repository provenance in passing reports**

</th>
<th width="50%">



</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Then correcting the transport keeps clean repository provenance in passing reports](../../screenshots/base/02-daily-work/sarif-provenance/sarif-passing-scan.webp)](../../screenshots/base/02-daily-work/sarif-provenance/sarif-passing-scan.webp)

Correct only the transport. The same Task succeeds, and its actual SARIF reports keep clean repository provenance.

<details>
<summary>Command</summary>

```shell
task megalinter:ci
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
task test -- --grep "@sarif-provenance"
```

**Source**

```text
project/tests/e2e/features/02-daily-work/quality-gate.feature
```

Every frame is its own pixel baseline (tolerance: 0).

</details>
