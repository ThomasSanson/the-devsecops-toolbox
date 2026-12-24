# a project that updates with an old Copier keeps its version number

**Feature:** A toolbox release changes a line I edited myself, and the update merge request shows both

<a name="storyboard-result"></a>

> [!tip] PASSED
> 3 steps · 3 frames

**On this page**

[Result](#storyboard-result) · [The project has its own version and its own MegaLinter line](#storyboard-chapter-1) · [The release changes the same files, and nothing is dropped](#storyboard-chapter-2) · [Replay and source](#storyboard-replay)

<a name="storyboard-chapter-1"></a>

## The project has its own version and its own MegaLinter line

<table width="100%">
<tr>
<th width="50%">

**1. Given a project on an old toolbox release moved its version to 0.5.1 and added a line to its MegaLinter settings**

</th>
<th width="50%">



</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Given a project on an old toolbox release moved its version to 0.5.1 and added a line to its MegaLinter settings](../../screenshots/base/03-evolution/old-copier-update/own-commit.webp)](../../screenshots/base/03-evolution/old-copier-update/own-commit.webp)

The project came from toolbox release 1.0.0, which ships Copier 9.14.3. The developer moves the version from 0.1.0 to 0.5.1 and adds one line to the MegaLinter settings, then pushes the commit to the main branch.
GitLab's page for that commit: the new version in .config/commitizen/cz.yaml and VERSION, and the added line in .config/megalinter/config.yml.

`sed -i 's/version: 0.1.0/version: 0.5.1/' .config/commitizen/cz.yaml && echo 0.5.1 > VERSION && echo 'SPELL_LYCHEE_DISABLE_ERRORS: true' >> .config/megalinter/config.yml && git commit -qam "chore: release 0.5.1 and let broken links pass" && git push -q`

</td>
<td width="50%" valign="top">



</td>
</tr>
</table>

<a name="storyboard-chapter-2"></a>

## The release changes the same files, and nothing is dropped

<table width="100%">
<tr>
<th width="50%">

**2. When the toolbox update, run by the old Copier, warns about the MegaLinter settings and runs to its end**

</th>
<th width="50%">

**3. Then the update branch keeps the project's version 0.5.1 and its MegaLinter line**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![When the toolbox update, run by the old Copier, warns about the MegaLinter settings and runs to its end](../../screenshots/base/03-evolution/old-copier-update/update-run.webp)](../../screenshots/base/03-evolution/old-copier-update/update-run.webp)

The first line shows the Copier this project has, 9.14.3. The developer asks for release 1.0.1, which changes both files too.
The MegaLinter settings changed at the same place on both sides. The clean-up skips that file and says so, then the update goes on, warns about it, and opens its merge request.

`cat .config/copier/requirements.txt && task devsecops:update`

</td>
<td width="50%" valign="top">

[![Then the update branch keeps the project's version 0.5.1 and its MegaLinter line](../../screenshots/base/03-evolution/old-copier-update/version-kept.webp)](../../screenshots/base/03-evolution/old-copier-update/version-kept.webp)

GitLab's page for .config/commitizen/cz.yaml on the update branch, the version highlighted: still 0.5.1, with the release's own changes around it. Before, it was back to 0.1.0, and the next release of the project failed.
The MegaLinter line waits under "&lt;&lt;&lt;&lt;&lt;&lt;&lt; before updating" in .config/megalinter/config.yml, for the developer to settle before merging. Not shown here; the test reads it on the update branch.

</td>
</tr>
</table>

<a name="storyboard-replay"></a>

<details>
<summary>Replay this scenario · source and checks</summary>

```shell
task test -- --grep "@old-copier-update"
```

**Source**

```text
project/tests/e2e/features/03-evolution/update-conflict.feature
```

Each screenshot is compared pixel by pixel with a reviewed reference image (tolerance: 0).

</details>
