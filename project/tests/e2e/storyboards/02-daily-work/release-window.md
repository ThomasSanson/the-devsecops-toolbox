# A release that fails leaves nothing broken behind

**Scenario:** a crashed release leaves the main branch locked, pushes no tag on its own, and its relaunch publishes the version commit with its tag without leaving its push token behind, and a pipeline with no new version publishes nothing

<a name="storyboard-result"></a>

> [!tip] PASSED
> 13 steps · 13 frames

**On this page**

[Result](#storyboard-result) · [The push window always closes](#storyboard-chapter-1) · [A release that cannot publish its image pushes nothing](#storyboard-chapter-2) · [A rejected push publishes nothing](#storyboard-chapter-3) · [The relaunched release pushes its version commit and its tag together](#storyboard-chapter-4) · [The push token is not left behind](#storyboard-chapter-5) · [A pipeline with no new version publishes nothing](#storyboard-chapter-6) · [Replay and source](#storyboard-replay)

<a name="storyboard-chapter-1"></a>

## The push window always closes

<table width="100%">
<tr>
<th width="50%">

**1. Given a release job on the main branch crashes mid-push while it still holds push access, then locks the main branch again on its way out**

</th>
<th width="50%">

**2. Then the main branch is locked again even though the release crashed**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Given a release job on the main branch crashes mid-push while it still holds push access, then locks the main branch again on its way out](../../screenshots/base/02-daily-work/release-window/after-script-relock.webp)](../../screenshots/base/02-daily-work/release-window/after-script-relock.webp)

Nobody may push straight to the main branch: every change goes through a reviewed merge request. The release job is the one exception, and this is its real log on GitLab, from the moment its new version is ready.
The release job opens that exception, "Temporarily opening push access for Maintainers", and dies on "Could not resolve host" right after "Pushing tags and the version commit to main...". On its way out the release job takes the push access back itself, "Default branch protection restored (push\=No one).", and GitLab's after\_script, a cleanup step that runs on every outcome, runs task glab:release:lock-default-branch a second time. It finds the main branch already locked and writes nothing, "Default branch protection already strict (push\=No one): nothing written." The job still ends on a red Failed pill.

<details>
<summary>Command</summary>

```shell
http://gitlab/<lambda-user>/<project>/-/jobs/<id>
```

</details>

</td>
<td width="50%" valign="top">

[![Then the main branch is locked again even though the release crashed](../../screenshots/base/02-daily-work/release-window/door-locked-after.webp)](../../screenshots/base/02-daily-work/release-window/door-locked-after.webp)

GitLab's own settings for the main branch, opened after the crash. In the "Protected branches" table the main branch reads "Allowed to merge: Maintainers" and "Allowed to push and merge: No one".
The crash left no push access behind: every change to the main branch goes through a reviewed merge request again. The release opened and closed this same rule, and never deleted it: without its rule, even for a second, the main branch would let a new pipeline start without its protected variables.

<details>
<summary>Command</summary>

```shell
http://gitlab/<lambda-user>/<project>/-/settings/repository
```

</details>

</td>
</tr>
</table>

<a name="storyboard-chapter-2"></a>

## A release that cannot publish its image pushes nothing

<table width="100%">
<tr>
<th width="50%">

**3. When the image of a second release cannot be published, so the release job stops before its push**

</th>
<th width="50%">

**4. Then the project has no tag at all, so the main branch never points at a missing image**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![When the image of a second release cannot be published, so the release job stops before its push](../../screenshots/base/02-daily-work/release-window/publish-failed.webp)](../../screenshots/base/02-daily-work/release-window/publish-failed.webp)

A release publishes two things that must stay in step: the container image every later pipeline runs on, and the tag plus version commit on the main branch that names it. The same release job page as the first card, for a second release.
This second release starts the same way, "Release version cut locally", then "Publishing the image for version 0.2.0...", and stops on "ERROR: the image could not be published". No "Pushing tags" line follows: the release gave up before touching the main branch.

<details>
<summary>Command</summary>

```shell
http://gitlab/<lambda-user>/<project>/-/jobs/<id>
```

</details>

</td>
<td width="50%" valign="top">

[![Then the project has no tag at all, so the main branch never points at a missing image](../../screenshots/base/02-daily-work/release-window/no-tag-without-its-image.webp)](../../screenshots/base/02-daily-work/release-window/no-tag-without-its-image.webp)

The tags page of the project reads "Repository has no tags yet". No tag names an image that was never published, so relaunching this release starts from a clean project instead of stopping on a tag that already exists.

<details>
<summary>Command</summary>

```shell
http://gitlab/<lambda-user>/<project>/-/tags
```

</details>

</td>
</tr>
</table>

<a name="storyboard-chapter-3"></a>

## A rejected push publishes nothing

<table width="100%">
<tr>
<th width="50%">

**5. When a teammate's change moves the main branch while a third release waits, so the release job's push is rejected and sends neither the version commit nor its tag**

</th>
<th width="50%">

**6. Then the project still has no tag after the rejected push**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![When a teammate's change moves the main branch while a third release waits, so the release job's push is rejected and sends neither the version commit nor its tag](../../screenshots/base/02-daily-work/release-window/push-rejected.webp)](../../screenshots/base/02-daily-work/release-window/push-rejected.webp)

A third release starts on the commit "feat: scaffold the project from the devsecops toolbox", in the Commit box on the right. While it waits for its runner, a teammate's change lands on the main branch, so the main branch has moved on before the release job starts.
The release job cuts version 0.2.0 on top of that older commit, and the project's own publish step keeps a tag of its own, "Tagged the image build image-0.2.0, a tag for this job only.". Git rejects the version commit, "HEAD -&gt; main (non-fast-forward)", because the main branch moved on, and rejects its tag with it, "0.2.0 -&gt; 0.2.0 (atomic push failed)": the push sends both or nothing. image-0.2.0 is not part of the push at all.

<details>
<summary>Command</summary>

```shell
http://gitlab/<lambda-user>/<project>/-/jobs/<id>
```

</details>

</td>
<td width="50%" valign="top">

[![Then the project still has no tag after the rejected push](../../screenshots/base/02-daily-work/release-window/no-tag-after-rejected-push.webp)](../../screenshots/base/02-daily-work/release-window/no-tag-after-rejected-push.webp)

The tags page of the project still reads "Repository has no tags yet". No tag points at a version commit the main branch never received, so version 0.2.0 is still free for the next release.

<details>
<summary>Command</summary>

```shell
http://gitlab/<lambda-user>/<project>/-/tags
```

</details>

</td>
</tr>
</table>

<a name="storyboard-chapter-4"></a>

## The relaunched release pushes its version commit and its tag together

<table width="100%">
<tr>
<th width="50%">

**7. When the release is relaunched on the updated main branch and pushes its version commit and its tag together**

</th>
<th width="50%">

**8. Then the project has exactly one tag, 0.2.0, on the version commit at the tip of the main branch**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![When the release is relaunched on the updated main branch and pushes its version commit and its tag together](../../screenshots/base/02-daily-work/release-window/relaunch-pushed.webp)](../../screenshots/base/02-daily-work/release-window/relaunch-pushed.webp)

The same release job page, for the release relaunched on the updated main branch: its Commit box now reads "docs: explain how to contribute", the teammate's change. It cuts version 0.2.0 again, and one push carries "HEAD -&gt; main" and "\[new tag\] 0.2.0 -&gt; 0.2.0", nothing else: image-0.2.0 stays in the job.
The release job ends on "Job succeeded" and a green Passed pill. Its pipeline reads Canceled only because the story stops the other jobs of that pipeline, which it does not need.

<details>
<summary>Command</summary>

```shell
http://gitlab/<lambda-user>/<project>/-/jobs/<id>
```

</details>

</td>
<td width="50%" valign="top">

[![Then the project has exactly one tag, 0.2.0, on the version commit at the tip of the main branch](../../screenshots/base/02-daily-work/release-window/one-tag-with-its-commit.webp)](../../screenshots/base/02-daily-work/release-window/one-tag-with-its-commit.webp)

The tags page now lists one tag, 0.2.0, on "build: bump version 0.1.0 → 0.2.0", the version commit at the tip of the main branch. image-0.2.0, the tag the publish step kept in the job, never reached GitLab.

<details>
<summary>Command</summary>

```shell
http://gitlab/<lambda-user>/<project>/-/tags
```

</details>

</td>
</tr>
</table>

<table width="100%">
<tr>
<th width="50%">

**9. And the main branch, which had a second protection rule that let Maintainers push, is locked by both rules**

</th>
<th width="50%">



</th>
</tr>
<tr>
<td width="50%" valign="top">

[![And the main branch, which had a second protection rule that let Maintainers push, is locked by both rules](../../screenshots/base/02-daily-work/release-window/second-rule-closed.webp)](../../screenshots/base/02-daily-work/release-window/second-rule-closed.webp)

GitLab protects the main branch by itself, a moment after the first push. When its rule lands at the same moment as the one the installation creates, the main branch carries both, and the more open one wins: Maintainers can push. The test gave the main branch two such rules, "No one" and "Maintainers", before the relaunch above.
The same "Protected branches" table as after the crash. The main branch is there twice, and "Allowed to push and merge" reads "No one" both times: the release pushed its version commit, then closed both rules, without deleting one.

<details>
<summary>Command</summary>

```shell
http://gitlab/<lambda-user>/<project>/-/settings/repository
```

</details>

</td>
<td width="50%" valign="top">



</td>
</tr>
</table>

<a name="storyboard-chapter-5"></a>

## The push token is not left behind

<table width="100%">
<tr>
<th width="50%">

**10. Then the release job's copy of the project still points at GitLab without the push token**

</th>
<th width="50%">



</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Then the release job's copy of the project still points at GitLab without the push token](../../screenshots/base/02-daily-work/release-window/remote-without-push-token.webp)](../../screenshots/base/02-daily-work/release-window/remote-without-push-token.webp)

The same release job page, read from "$ git remote get-url origin", a line this test project adds to its release job right after task release. It prints the address the job's copy of the project uses to reach GitLab.
The address is the one GitLab's runner cloned the project with: "gitlab-ci-token", the job's own token, which GitLab hides as \[MASKED\] and which stops working when the job ends. The release's push token is not in it, so it does not stay behind in the project's git settings once the release is done.

<details>
<summary>Command</summary>

```shell
http://gitlab/<lambda-user>/<project>/-/jobs/<id>
```

</details>

</td>
<td width="50%" valign="top">



</td>
</tr>
</table>

<a name="storyboard-chapter-6"></a>

## A pipeline with no new version publishes nothing

<table width="100%">
<tr>
<th width="50%">

**11. When a scheduled pipeline runs on the main branch with nothing new since 0.2.0, so the release job cuts no version and does not run the project's release step**

</th>
<th width="50%">

**12. And a pipeline started by hand on the main branch does not run the project's release step either**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![When a scheduled pipeline runs on the main branch with nothing new since 0.2.0, so the release job cuts no version and does not run the project's release step](../../screenshots/base/02-daily-work/release-window/scheduled-publishes-nothing.webp)](../../screenshots/base/02-daily-work/release-window/scheduled-publishes-nothing.webp)

The main branch still ends on the version commit of 0.2.0, "build: bump version 0.1.0 → 0.2.0" in the Commit box, and nothing has landed since. A pipeline schedule, the nightly kind that runs Renovate, starts a pipeline on it anyway: the side panel reads "Source" and "Schedule". This is its release job, from the same line as the relaunched release above.
The version step ends on its usual "Release version cut locally", but the version did not move, and the release job says so: "No new version on main: VERSION is still 0.2.0, so project:release does not run and publishes nothing." No "Starting project release phase" follows, so the image published as 0.2.0 is not built and pushed again under the same name. The push has nothing to send either: Git answers "Everything up-to-date".

<details>
<summary>Command</summary>

```shell
http://gitlab/<lambda-user>/<project>/-/jobs/<id>
```

</details>

</td>
<td width="50%" valign="top">

[![And a pipeline started by hand on the main branch does not run the project's release step either](../../screenshots/base/02-daily-work/release-window/by-hand-publishes-nothing.webp)](../../screenshots/base/02-daily-work/release-window/by-hand-publishes-nothing.webp)

The same page, for a pipeline started by hand with the "Run pipeline" button: the side panel reads "Source" and "Web". The release job decides from the version, not from what started the pipeline, so the same line comes back and the project's release step does not run.

<details>
<summary>Command</summary>

```shell
http://gitlab/<lambda-user>/<project>/-/jobs/<id>
```

</details>

</td>
</tr>
</table>

<table width="100%">
<tr>
<th width="50%">

**13. Then a merge request pipeline still runs the project's release step, as a dry run that publishes nothing**

</th>
<th width="50%">



</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Then a merge request pipeline still runs the project's release step, as a dry run that publishes nothing](../../screenshots/base/02-daily-work/release-window/merge-request-dry-run.webp)](../../screenshots/base/02-daily-work/release-window/merge-request-dry-run.webp)

A merge request pipeline runs the release job too: this one is for merge request !1, "feat: greet the reader", and the side panel reads "Source" and "Merge Request". Nothing is pushed from a merge request, so the release only rehearses its steps: a dry run.
"Starting project release phase" is there, and the test project's step answers "Building the image without publishing it: a dry run, off the main branch.". The push is skipped, "Skip: no remote push performed", so a project proves here that its package still builds, before anything is released.

<details>
<summary>Command</summary>

```shell
http://gitlab/<lambda-user>/<project>/-/jobs/<id>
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
task test -- --grep "@release-window"
```

**Source**

```text
project/tests/e2e/features/02-daily-work/release-window.feature
```

Every frame is its own pixel baseline (tolerance: 0).

</details>
