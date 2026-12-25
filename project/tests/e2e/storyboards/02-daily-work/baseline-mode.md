# Only an explicit local request may replace an image reference

**Feature:** The toolbox checks the test really failed first, instead of taking anyone's word for it

<a name="storyboard-result"></a>

> [!tip] PASSED
> 8 steps · 8 frames

**On this page**

[Result](#storyboard-result) · [A visible difference must fail](#storyboard-chapter-1) · [A developer rewrites the references, a reviewer accepts them](#storyboard-chapter-2) · [Replay and source](#storyboard-replay)

<a name="storyboard-chapter-1"></a>

## A visible difference must fail

<table width="100%">
<tr>
<th width="50%">

**1. Given a reference image and a captured page differ visibly in their pixels**

</th>
<th width="50%">

**2. Then a flag set to zero, like no flag at all, is not passed on, and both checks refuse the difference**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Given a reference image and a captured page differ visibly in their pixels](../../screenshots/base/02-daily-work/baseline-mode/baseline-mode-difference.webp)](../../screenshots/base/02-daily-work/baseline-mode/baseline-mode-difference.webp)

The page under test, as Chromium captures it: the box labelled Current is now orange. The committed reference image of this page has both boxes in blue, so the two images differ in their pixels.
A throwaway copy of the toolbox holds that reference twice, once for each of the suite's two visual checks, and one test that compares the page with both.

</td>
<td width="50%" valign="top">

[![Then a flag set to zero, like no flag at all, is not passed on, and both checks refuse the difference](../../screenshots/base/02-daily-work/baseline-mode/baseline-mode-zero.webp)](../../screenshots/base/02-daily-work/baseline-mode/baseline-mode-zero.webp)

Each card types the same line with another setting. First, what task project:test:e2e would hand to its test container: with the flag set to 0, the bare command, so the test never sees the flag.
Then the test itself, run with the 0 anyway. Both checks fail on "Visual mismatch", the run exits with the code 1, and git status prints nothing: both references are untouched. No flag at all gives the same result.

`TASK_E2E_UPDATE_BASELINES=0 task --dry project:test:e2e 2>&1 | grep -o "exec -T.* codeceptjs node"; TASK_E2E_UPDATE_BASELINES=0 codeceptjs run --features --config project/tests/e2e/codecept.conf.js --grep @baseline-probe | grep -E "mismatch|forbidden|passed"; echo "exit code ${PIPESTATUS[0]}"; git status --short project/tests/e2e/screenshots`

</td>
</tr>
</table>

<table width="100%">
<tr>
<th width="50%">

**3. And in CI the flag set to 1 reaches the test with CI set, and both checks refuse to rewrite anything**

</th>
<th width="50%">

**4. And a deleted reference makes its check fail, and no check writes a new one**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![And in CI the flag set to 1 reaches the test with CI set, and both checks refuse to rewrite anything](../../screenshots/base/02-daily-work/baseline-mode/baseline-mode-ci.webp)](../../screenshots/base/02-daily-work/baseline-mode/baseline-mode-ci.webp)

Same line, as a CI job would run it, with the flag set to 1. The task hands the flag over together with CI\=true, so the test knows where it runs.
Both checks refuse at once, "TASK\_E2E\_UPDATE\_BASELINES is forbidden in CI", and git sees no change. In CI, a visual difference can only fail the run.

`CI=true TASK_E2E_UPDATE_BASELINES=1 task --dry project:test:e2e 2>&1 | grep -o "exec -T.* codeceptjs node"; CI=true TASK_E2E_UPDATE_BASELINES=1 codeceptjs run --features --config project/tests/e2e/codecept.conf.js --grep @baseline-probe | grep -E "mismatch|forbidden|passed"; echo "exit code ${PIPESTATUS[0]}"; git status --short project/tests/e2e/screenshots`

</td>
<td width="50%" valign="top">

[![And a deleted reference makes its check fail, and no check writes a new one](../../screenshots/base/02-daily-work/baseline-mode/baseline-mode-missing.webp)](../../screenshots/base/02-daily-work/baseline-mode/baseline-mode-missing.webp)

The reference of the storyboard check is deleted, then the test runs with no flag. The page check still refuses on "Visual mismatch", and the storyboard check stops on "No baseline image found": a missing reference is an error, never a picture taken on the spot.
git status lists the deleted reference and nothing else: no check wrote a reference of its own. The reference is put back before the next card.

`rm project/tests/e2e/screenshots/base/baseline-probe/storyboard.webp; codeceptjs run --features --config project/tests/e2e/codecept.conf.js --grep @baseline-probe | grep -E "No baseline|mismatch|passed"; echo "exit code ${PIPESTATUS[0]}"; git status --short project/tests/e2e/screenshots`

</td>
</tr>
</table>

<table width="100%">
<tr>
<th width="50%">

**5. And a deleted page reference makes the page check fail too, and no check writes a new one**

</th>
<th width="50%">

**6. And a story whose two pictures differ runs to its end and names them both**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![And a deleted page reference makes the page check fail too, and no check writes a new one](../../screenshots/base/02-daily-work/baseline-mode/baseline-mode-missing-page.webp)](../../screenshots/base/02-daily-work/baseline-mode/baseline-mode-missing-page.webp)

The same line, with the reference of the page check deleted this time. The page check stops on "No baseline image found" too, and the storyboard check refuses on "Visual mismatch".
git status lists the deleted page reference and nothing else: the page check no longer saves a screenshot of the window in its place. The reference is put back before the next card.

`rm project/tests/e2e/screenshots/base/baseline-probe/page.webp; codeceptjs run --features --config project/tests/e2e/codecept.conf.js --grep @baseline-probe | grep -E "No baseline|mismatch|passed"; echo "exit code ${PIPESTATUS[0]}"; git status --short project/tests/e2e/screenshots`

</td>
<td width="50%" valign="top">

[![And a story whose two pictures differ runs to its end and names them both](../../screenshots/base/02-daily-work/baseline-mode/baseline-mode-two-pictures.webp)](../../screenshots/base/02-daily-work/baseline-mode/baseline-mode-two-pictures.webp)

Now a story of three sentences on the same page. The first one takes a picture of the whole page, the second one of its right half alone, and the orange box is on both. The third one only reads the title.
One run is enough to know everything: the story goes on after the first picture, reaches its last sentence, then fails with the exit code 1 and names the two pictures, each with the share of its pixels that differ.

`codeceptjs run --features --config project/tests/e2e/codecept.conf.js --grep @two-pictures 2>&1 | grep -E "mismatch|pictures? differ|storyboard frame|passed"; echo "exit code ${PIPESTATUS[0]}"; git status --short project/tests/e2e/screenshots`

</td>
</tr>
</table>

<a name="storyboard-chapter-2"></a>

## A developer rewrites the references, a reviewer accepts them

<table width="100%">
<tr>
<th width="50%">

**7. When the flag is exactly 1 on the developer's machine, both references are rewritten with the captured pixels**

</th>
<th width="50%">

**8. Then the merge request shows each old reference next to its new pixels, for a reviewer to accept**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![When the flag is exactly 1 on the developer's machine, both references are rewritten with the captured pixels](../../screenshots/base/02-daily-work/baseline-mode/baseline-mode-one.webp)](../../screenshots/base/02-daily-work/baseline-mode/baseline-mode-one.webp)

Same line on the developer's machine, with the flag set to 1. The task hands the flag over, and both checks pass: each one wrote the captured page over its reference.
git status now lists the two references as modified. Nothing is accepted yet: someone still has to look at them.

`TASK_E2E_UPDATE_BASELINES=1 task --dry project:test:e2e 2>&1 | grep -o "exec -T.* codeceptjs node"; TASK_E2E_UPDATE_BASELINES=1 codeceptjs run --features --config project/tests/e2e/codecept.conf.js --grep @baseline-probe | grep -E "mismatch|forbidden|passed"; echo "exit code ${PIPESTATUS[0]}"; git status --short project/tests/e2e/screenshots`

</td>
<td width="50%" valign="top">

[![Then the merge request shows each old reference next to its new pixels, for a reviewer to accept](../../screenshots/base/02-daily-work/baseline-mode/baseline-mode-merge-request.webp)](../../screenshots/base/02-daily-work/baseline-mode/baseline-mode-merge-request.webp)

The developer commits the two references on a branch and opens a merge request, a change a reviewer accepts or refuses. For each image, GitLab shows the old reference, all blue, next to the new capture with its orange box.
That is the only road for a new reference: rewritten on a developer's machine, then looked at by a person before it reaches the main branch.

`http://gitlab/<user>/<project>/-/merge_requests/1/diffs`

</td>
</tr>
</table>

<a name="storyboard-replay"></a>

<details>
<summary>Replay this scenario · source and checks</summary>

```shell
task test -- --grep "@baseline-mode"
```

**Source**

```text
project/tests/e2e/features/02-daily-work/tdd-cycle.feature
```

Each screenshot is compared pixel by pixel with a reviewed reference image (tolerance: 0).

</details>
