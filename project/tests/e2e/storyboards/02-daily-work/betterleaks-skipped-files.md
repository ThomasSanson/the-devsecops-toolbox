# both secret scans skip images, PDF files and lock files, and still block a password in the project's own code

**Feature:** a freshly generated project passes its own quality gate

<a name="storyboard-result"></a>

> [!tip] PASSED
> 3 steps · 3 frames

**On this page**

[Result](#storyboard-result) · [Replay and source](#storyboard-replay)

<table width="100%">
<tr>
<th width="50%">

**1. Given a generated project holds the same made-up password in its own code, a logo, a PDF guide and a lock file**

</th>
<th width="50%">

**2. When the developer runs MegaLinter's secret scan, it blocks the password in the project's own code only**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Given a generated project holds the same made-up password in its own code, a logo, a PDF guide and a lock file](../../screenshots/base/02-daily-work/betterleaks-skipped-files/skipped-files-planted.webp)](../../screenshots/base/02-daily-work/betterleaks-skipped-files/skipped-files-planted.webp)

A project generated from the toolbox. The same made-up password sits in four of its files. One is the developer's own code, src/mailer.php. The others are a logo, a PDF guide and the lock file npm writes.

`grep -rl password docs src | sort`

</td>
<td width="50%" valign="top">

[![When the developer runs MegaLinter's secret scan, it blocks the password in the project's own code only](../../screenshots/base/02-daily-work/betterleaks-skipped-files/skipped-files-megalinter.webp)](../../screenshots/base/02-daily-work/betterleaks-skipped-files/skipped-files-megalinter.webp)

The developer runs MegaLinter with betterleaks alone, then reads the findings back from the report that run wrote. MegaLinter ships its own betterleaks, one major version behind the toolbox's.
The finding fails the run, so task ends on "exit code 201". The report names one file, src/mailer.php, and neither the logo, the PDF guide nor the lock file.

`task megalinter > /dev/null 2>&1; echo "exit code $?"; jq -r '.runs[].results[] | .locations[0].physicalLocation.artifactLocation.uri' megalinter-reports/megalinter-report.sarif`

</td>
</tr>
</table>

<table width="100%">
<tr>
<th width="50%">

**3. Then the full secret scan blocks the same file only**

</th>
<th width="50%">



</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Then the full secret scan blocks the same file only](../../screenshots/base/02-daily-work/betterleaks-skipped-files/skipped-files-full-scan.webp)](../../screenshots/base/02-daily-work/betterleaks-skipped-files/skipped-files-full-scan.webp)

The project's full scan runs betterleaks 2 with the same settings file. It names the same file and no other: "leaks found: 1".

`task betterleaks:scan-full 2>&1 | grep -oE 'path [.]+ .*|leaks found: [0-9]+'`

</td>
<td width="50%" valign="top">



</td>
</tr>
</table>

<a name="storyboard-replay"></a>

<details>
<summary>Replay this scenario · source and checks</summary>

```shell
task test -- --grep "@betterleaks-skipped-files"
```

**Source**

```text
project/tests/e2e/features/02-daily-work/quality-gate.feature
```

Each screenshot is compared pixel by pixel with a reviewed reference image (tolerance: 0).

</details>
