# a freshly generated project passes its own quality gate

**Scenario:** a failed report cleanup keeps raw credentials out of published artifacts

<a name="storyboard-result"></a>

> [!tip] PASSED
> 2 steps · 2 frames

**On this page**

[Result](#storyboard-result) · [Replay and source](#storyboard-replay)

<table width="100%">
<tr>
<th width="50%">

**1. Given a generated project has fake repository credentials and an insecure transport**

</th>
<th width="50%">

**2. When a native scan produces an invalid SARIF entry that must not be published**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Given a generated project has fake repository credentials and an insecure transport](../../screenshots/base/02-daily-work/sarif-provenance-error/sarif-controlled-project.webp)](../../screenshots/base/02-daily-work/sarif-provenance-error/sarif-controlled-project.webp)

The generated project again uses deliberately fake repository credentials.

</td>
<td width="50%" valign="top">

[![When a native scan produces an invalid SARIF entry that must not be published](../../screenshots/base/02-daily-work/sarif-provenance-error/sarif-refuses-invalid-report.webp)](../../screenshots/base/02-daily-work/sarif-provenance-error/sarif-refuses-invalid-report.webp)

A real post-scan command creates a directory with a SARIF suffix. Cleanup must refuse it without leaving authenticated reports in the published directory.

</td>
</tr>
</table>

<a name="storyboard-replay"></a>

<details>
<summary>Replay this scenario · source and checks</summary>

```shell
task test -- --grep "@sarif-provenance-error"
```

**Source**

```text
project/tests/e2e/features/02-daily-work/quality-gate.feature
```

Every frame is its own pixel baseline (tolerance: 0).

</details>
