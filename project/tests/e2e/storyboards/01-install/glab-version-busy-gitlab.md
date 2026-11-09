# Trusting the installer on a fresh machine

**Scenario:** On a GitLab that makes every client wait, the glab installer still prints glab's version at once

<a name="storyboard-result"></a>

> [!tip] PASSED
> 2 steps · 2 frames

**On this page**

[Result](#storyboard-result) · [Replay and source](#storyboard-replay)

<table width="100%">
<tr>
<th width="50%">

**1. Given a project whose GitLab holds every request, where glab gets no answer within 5 seconds**

</th>
<th width="50%">

**2. Then the glab installer prints glab's version within 15 seconds, without asking the stalled GitLab**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Given a project whose GitLab holds every request, where glab gets no answer within 5 seconds](../../screenshots/base/01-install/glab-version-busy-gitlab/glab-busy-gitlab-stalled.webp)](../../screenshots/base/01-install/glab-version-busy-gitlab/glab-busy-gitlab-stalled.webp)

A copy of the toolbox whose remote is the company's GitLab, at localhost:7721, with glab already installed and signed in to it. Here that GitLab is the test's own, and it holds every request without ever answering.
The developer asks it for its version through glab, with timeout 5. Nothing comes back, and timeout stops glab after 5 seconds with the exit code 124.

<details>
<summary>Command</summary>

```shell
git remote -v; timeout 5 glab api version; echo "exit code $?"
```

</details>

</td>
<td width="50%" valign="top">

[![Then the glab installer prints glab's version within 15 seconds, without asking the stalled GitLab](../../screenshots/base/01-install/glab-version-busy-gitlab/glab-busy-gitlab-version.webp)](../../screenshots/base/01-install/glab-version-busy-gitlab/glab-busy-gitlab-version.webp)

The developer runs the glab installer, with timeout 15. It finds glab already there and prints its version, glab X.Y.Z, then ends with the exit code 0, well inside the 15 seconds. The stalled GitLab received no request from it.
Before issue \#375, the installer read the version from inside the project. glab asked the stalled GitLab first, and timeout stopped it after 15 seconds with the exit code 124. Versions and glab's build commit show as X.Y.Z and &lt;commit&gt;.

<details>
<summary>Command</summary>

```shell
timeout 15 task glab:install; echo "exit code $?"
```

</details>

</td>
</tr>
</table>

<a name="storyboard-replay"></a>

<details>
<summary>Replay this scenario · source and checks</summary>

```shell
task test -- --grep "@glab-version-busy-gitlab"
```

**Source**

```text
project/tests/e2e/features/01-install/fresh-machine.feature
```

Every frame is its own pixel baseline (tolerance: 0).

</details>
