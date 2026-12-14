# When gitlab.com leaves a fetch unanswered, the fetch tries again and gets the branches and tags

**Feature:** Trusting the installer on a fresh machine

<a name="storyboard-result"></a>

> [!tip] PASSED
> 2 steps · 1 frames

**On this page**

[Result](#storyboard-result) · [Replay and source](#storyboard-replay)

<table width="100%">
<tr>
<th width="50%">

**2. Then task dev:fetch-git-data says the first try got no answer, and the second fetches the branches and tags**

</th>
<th width="50%">



</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Then task dev:fetch-git-data says the first try got no answer, and the second fetches the branches and tags](../../screenshots/base/01-install/git-fetch-retry/git-fetch-retry-second-try.webp)](../../screenshots/base/01-install/git-fetch-retry/git-fetch-retry-second-try.webp)

The developer runs the fetch of the CI init. The first try gets no answer and stops after 2 seconds here, 20 in CI, with the exit code 124 and one line that says so. The second try fetches main and 1.0.0, and the task ends on its success line.
Before issue \#400, the fetch waited on that first connection until the system gave up, about 2 minutes on the CI runners, then failed the job.

`task dev:fetch-git-data`

</td>
<td width="50%" valign="top">



</td>
</tr>
</table>

<a name="storyboard-replay"></a>

<details>
<summary>Replay this scenario · source and checks</summary>

```shell
task test -- --grep "@git-fetch-retry"
```

**Source**

```text
project/tests/e2e/features/01-install/fresh-machine.feature
```

Each screenshot is compared pixel by pixel with a reviewed reference image (tolerance: 0).

</details>
