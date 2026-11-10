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
Inside the project, the developer asks glab for its version. glab first looks the project up on that GitLab, so after 5 seconds it has still printed nothing and the prompt has not come back. This is the call the installer made before issue \#375.

<details>
<summary>Command</summary>

```shell
glab --version
```

</details>

</td>
<td width="50%" valign="top">

[![Then the glab installer prints glab's version within 15 seconds, without asking the stalled GitLab](../../screenshots/base/01-install/glab-version-busy-gitlab/glab-busy-gitlab-version.webp)](../../screenshots/base/01-install/glab-version-busy-gitlab/glab-busy-gitlab-version.webp)

In the same project, the developer runs the glab installer. It finds glab already there, prints its version, glab X.Y.Z, and the prompt comes back. Behind the card, the same run ends with the exit code 0 well inside 15 seconds, and the stalled GitLab received no request from it.
Before issue \#375, the installer read the version from inside the project and waited on the stalled GitLab like the card above. Versions and glab's build commit show as X.Y.Z and &lt;commit&gt;.

<details>
<summary>Command</summary>

```shell
task glab:install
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
