# a freshly generated project passes its own quality gate

**Scenario:** Trivy skips the folders its settings list and still reports the project's own dependencies

<a name="storyboard-result"></a>

> [!tip] PASSED
> 4 steps · 4 frames

**On this page**

[Result](#storyboard-result) · [Replay and source](#storyboard-replay)

<table width="100%">
<tr>
<th width="50%">

**1. Given a generated project holds the same vulnerable lockfile at its root and in a library under vendor/**

</th>
<th width="50%">

**2. When the developer scans the project with Trivy's settings, it reports the root lockfile and skips vendor/**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Given a generated project holds the same vulnerable lockfile at its root and in a library under vendor/](../../screenshots/base/02-daily-work/trivy-skip-dirs/trivy-lockfiles.webp)](../../screenshots/base/02-daily-work/trivy-skip-dirs/trivy-lockfiles.webp)

A project generated from the toolbox holds the same lockfile twice. package-lock.json, at the root, lists the project's own dependencies. vendor/acme/widget/package-lock.json stands for a library a package manager installed under vendor/. Both pin lodash 4.17.20, a version with a known vulnerability.

<details>
<summary>Command</summary>

```shell
grep -H -A1 '"node_modules/lodash"' package-lock.json vendor/acme/widget/package-lock.json
```

</details>

</td>
<td width="50%" valign="top">

[![When the developer scans the project with Trivy's settings, it reports the root lockfile and skips vendor/](../../screenshots/base/02-daily-work/trivy-skip-dirs/trivy-scan.webp)](../../screenshots/base/02-daily-work/trivy-skip-dirs/trivy-scan.webp)

Trivy scans the project with its settings file and saves what it finds as JSON. jq, a JSON reader, then lists the files in which Trivy found a vulnerability.
There is one: package-lock.json, the project's own lockfile. vendor/acme/widget/package-lock.json pins the same lodash 4.17.20 and is not listed: Trivy skipped the vendor folder.

<details>
<summary>Command</summary>

```shell
trivy fs --quiet --scanners vuln --config .config/trivy/config.yml --format json --output /tmp/trivy.json . && jq -r '.Results[] | select(.Vulnerabilities) | .Target' /tmp/trivy.json
```

</details>

</td>
</tr>
</table>

<table width="100%">
<tr>
<th width="50%">

**3. Then Trivy's settings file lists the folders to skip and still points to the file of accepted findings**

</th>
<th width="50%">

**4. And Trivy reports the project's own Dockerfile for the faults the toolbox accepts in its own files only**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Then Trivy's settings file lists the folders to skip and still points to the file of accepted findings](../../screenshots/base/02-daily-work/trivy-skip-dirs/trivy-settings.webp)](../../screenshots/base/02-daily-work/trivy-skip-dirs/trivy-settings.webp)

The settings file MegaLinter hands Trivy. Its scan.skip-dirs list names vendor next to the other folders that hold no code of the project's own, such as .cache, .git and venv. Trivy reads the list from this file.
Its ignorefile line still points Trivy to trivyignore.yml, the file of findings the project accepts.

<details>
<summary>Command</summary>

```shell
cat .config/trivy/config.yml
```

</details>

</td>
<td width="50%" valign="top">

[![And Trivy reports the project's own Dockerfile for the faults the toolbox accepts in its own files only](../../screenshots/base/02-daily-work/trivy-skip-dirs/trivy-own-dockerfile.webp)](../../screenshots/base/02-daily-work/trivy-skip-dirs/trivy-own-dockerfile.webp)

The developer adds a Dockerfile with three faults: the latest tag, no USER line, so it runs as root, and no HEALTHCHECK. The toolbox accepts these faults in two Dockerfiles of its own, .config/kaniko/Dockerfile and .config/codeceptjs/Dockerfile.
Trivy reports the three faults of project/web/Dockerfile and nothing else: what trivyignore.yml accepts counts for the files it names.

<details>
<summary>Command</summary>

```shell
trivy fs --quiet --scanners misconfig --skip-check-update --config .config/trivy/config.yml --format json --output /tmp/trivy.json . && jq -r '.Results[] | .Target as $file | .Misconfigurations[]? | "\($file) \(.ID) \(.Title)"' /tmp/trivy.json
```

</details>

</td>
</tr>
</table>

<a name="storyboard-replay"></a>

<details>
<summary>Replay this scenario · source and checks</summary>

```shell
task test -- --grep "@trivy-skip-dirs"
```

**Source**

```text
project/tests/e2e/features/02-daily-work/quality-gate.feature
```

Every frame is its own pixel baseline (tolerance: 0).

</details>
