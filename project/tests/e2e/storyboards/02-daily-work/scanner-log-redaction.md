# a secret is blocked without copying its value into the scan log

**Feature:** the framework guards what reaches the repository: clean commits and no secrets

<a name="storyboard-result"></a>

> [!tip] PASSED
> 8 steps · 8 frames

**On this page**

[Result](#storyboard-result) · [Ordinary work passes in both modes](#storyboard-chapter-1) · [A detected value stays out of the log](#storyboard-chapter-2) · [A key found here stays here](#storyboard-chapter-3) · [A broken scanner is never read as a secret](#storyboard-chapter-4) · [Replay and source](#storyboard-replay)

<a name="storyboard-chapter-1"></a>

## Ordinary work passes in both modes

<table width="100%">
<tr>
<th width="50%">

**1. Given clean framework projects use Docker and binary scanners from their install answers**

</th>
<th width="50%">

**2. Then full, staged and branch scans pass on ordinary work in both modes**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Given clean framework projects use Docker and binary scanners from their install answers](../../screenshots/base/02-daily-work/scanner-log-redaction/install-answers.webp)](../../screenshots/base/02-daily-work/scanner-log-redaction/install-answers.webp)

Two projects generated with different install answers. The Docker one keeps the Taskfile default, "docker". The binary one answered that its runners refuse privileged containers, and its .env.dist says TASK\_BETTERLEAKS\_MODE\=binary.
Each has a clean commit and a clean staged change, so no scan reads an empty input.

</td>
<td width="50%" valign="top">

[![Then full, staged and branch scans pass on ordinary work in both modes](../../screenshots/base/02-daily-work/scanner-log-redaction/clean-scans.webp)](../../screenshots/base/02-daily-work/scanner-log-redaction/clean-scans.webp)

The three scans, in each project. All six print their own "No secrets detected" line.

`task betterleaks:scan-full && task betterleaks:protect && task betterleaks:scan-branch`

</td>
</tr>
</table>

<a name="storyboard-chapter-2"></a>

## A detected value stays out of the log

<table width="100%">
<tr>
<th width="50%">

**3. When a synthetic password is committed and staged in both projects**

</th>
<th width="50%">

**4. Then full scans block the secret and redact its value in both modes**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![When a synthetic password is committed and staged in both projects](../../screenshots/base/02-daily-work/scanner-log-redaction/synthetic-password.webp)](../../screenshots/base/02-daily-work/scanner-log-redaction/synthetic-password.webp)

Only a synthetic password is used. One line is committed and a second one is staged, so every scan has a real finding to block.

</td>
<td width="50%" valign="top">

[![Then full scans block the secret and redact its value in both modes](../../screenshots/base/02-daily-work/scanner-log-redaction/full-blocked.webp)](../../screenshots/base/02-daily-work/scanner-log-redaction/full-blocked.webp)

The full scan finds both lines. Each finding names the rule generic-password, the file and the line, and shows "REDACTED" where the value was.

`task betterleaks:scan-full`

</td>
</tr>
</table>

<table width="100%">
<tr>
<th width="50%">

**5. And staged scans block the secret and redact its value in both modes**

</th>
<th width="50%">

**6. And branch scans block the secret and redact its value in both modes**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![And staged scans block the secret and redact its value in both modes](../../screenshots/base/02-daily-work/scanner-log-redaction/staged-blocked.webp)](../../screenshots/base/02-daily-work/scanner-log-redaction/staged-blocked.webp)

The staged scan finds the staged line, line 2, and hides its value the same way.

`task betterleaks:protect`

</td>
<td width="50%" valign="top">

[![And branch scans block the secret and redact its value in both modes](../../screenshots/base/02-daily-work/scanner-log-redaction/branch-blocked.webp)](../../screenshots/base/02-daily-work/scanner-log-redaction/branch-blocked.webp)

The branch scan finds the committed line, line 1, in the commit that added it, and hides its value the same way.

`task betterleaks:scan-branch`

</td>
</tr>
</table>

<a name="storyboard-chapter-3"></a>

## A key found here stays here

<table width="100%">
<tr>
<th width="50%">

**7. Then a staged GitHub token is blocked in both modes without being sent to GitHub**

</th>
<th width="50%">



</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Then a staged GitHub token is blocked in both modes without being sent to GitHub](../../screenshots/base/02-daily-work/scanner-log-redaction/staged-github.webp)](../../screenshots/base/02-daily-work/scanner-log-redaction/staged-github.webp)

Betterleaks 2 can send a key it finds to the service the key belongs to, to learn whether it still works. The scans never ask for that. A made-up GitHub token is staged in each project.
Both scans block the token, name the rule github-pat and print "REDACTED". Neither prints the analysis betterleaks adds once it has asked GitHub.

`task betterleaks:protect`

</td>
<td width="50%" valign="top">



</td>
</tr>
</table>

<a name="storyboard-chapter-4"></a>

## A broken scanner is never read as a secret

<table width="100%">
<tr>
<th width="50%">

**8. Then a staged scan that cannot run says so in both modes, never that it found a secret**

</th>
<th width="50%">



</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Then a staged scan that cannot run says so in both modes, never that it found a secret](../../screenshots/base/02-daily-work/scanner-log-redaction/staged-broken.webp)](../../screenshots/base/02-daily-work/scanner-log-redaction/staged-broken.webp)

The staged scan is pointed at a config file that does not exist, so betterleaks stops before reading anything. The Docker project runs the image tagged with the version in .config/betterleaks/version, never "latest".
Both scans print the scanner's own error, then "Betterleaks could not run (exit code 1): nothing was scanned.", and never claim a secret.

`TASK_BETTERLEAKS_CONFIG=.config/betterleaks/missing.toml task betterleaks:protect`

</td>
<td width="50%" valign="top">



</td>
</tr>
</table>

<a name="storyboard-replay"></a>

<details>
<summary>Replay this scenario · source and checks</summary>

```shell
task test -- --grep "@scanner-log-redaction"
```

**Source**

```text
project/tests/e2e/features/02-daily-work/secret-scans.feature
```

Each screenshot is compared pixel by pixel with a reviewed reference image (tolerance: 0).

</details>
