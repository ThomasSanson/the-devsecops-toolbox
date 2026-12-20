# A generated project's merge request that changes the product with no storyboard gets a yellow warning, and still merges

**Feature:** A framework change without its proof card never reaches the main branch

<a name="storyboard-result"></a>

> [!tip] PASSED
> 3 steps · 3 frames

**On this page**

[Result](#storyboard-result) · [A product change that brings no storyboard, in a generated project](#storyboard-chapter-1) · [Replay and source](#storyboard-replay)

<a name="storyboard-chapter-1"></a>

## A product change that brings no storyboard, in a generated project

<table width="100%">
<tr>
<th width="50%">

**1. Given a generated project with a storyboard gets a merge request that changes its product and brings no storyboard**

</th>
<th width="50%">

**2. Then the pipeline passes with storyboard-warning in yellow, and the merge request can still be merged**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Given a generated project with a storyboard gets a merge request that changes its product and brings no storyboard](../../screenshots/base/03-evolution/storyboard-warning/warning-changes-without-card.webp)](../../screenshots/base/03-evolution/storyboard-warning/warning-changes-without-card.webp)

This project was set up by the toolbox, and it already has one storyboard: a scenario under project/tests/e2e/features/. This merge request changes the product, project/web/index.html, and the Changes tab shows that one file and nothing else.
No scenario moved and no reference image came with it. The change may be visible to the users, or it may not: nothing in the merge request tells.

`http://gitlab/<lambda-user>/<project>/-/merge_requests/1/diffs`

</td>
<td width="50%" valign="top">

[![Then the pipeline passes with storyboard-warning in yellow, and the merge request can still be merged](../../screenshots/base/03-evolution/storyboard-warning/warning-merge-allowed.webp)](../../screenshots/base/03-evolution/storyboard-warning/warning-merge-allowed.webp)

The pipeline's one stage is opened. storyboard-warning carries a yellow mark, and no-cheat is green. The pipeline itself reads Passed.
The box below still offers the Merge button: the warning reminds, it never blocks.

`http://gitlab/<lambda-user>/<project>/-/merge_requests/1`

</td>
</tr>
</table>

<table width="100%">
<tr>
<th width="50%">

**3. And the yellow job names the file and says what a storyboard would add**

</th>
<th width="50%">



</th>
</tr>
<tr>
<td width="50%" valign="top">

[![And the yellow job names the file and says what a storyboard would add](../../screenshots/base/03-evolution/storyboard-warning/warning-names-the-file.webp)](../../screenshots/base/03-evolution/storyboard-warning/warning-names-the-file.webp)

The yellow job says why: "The product changed and no storyboard came with it", then the file it caught.
It says what to do when the change shows something new: a sentence in a scenario and the reference image it captures. When nobody can see the change, the author can ignore it.

`http://gitlab/<lambda-user>/<project>/-/jobs/<id>`

</td>
<td width="50%" valign="top">



</td>
</tr>
</table>

<a name="storyboard-replay"></a>

<details>
<summary>Replay this scenario · source and checks</summary>

```shell
task test -- --grep "@storyboard-warning"
```

**Source**

```text
project/tests/e2e/features/03-evolution/test-discipline.feature
```

Each screenshot is compared pixel by pixel with a reviewed reference image (tolerance: 0).

</details>
