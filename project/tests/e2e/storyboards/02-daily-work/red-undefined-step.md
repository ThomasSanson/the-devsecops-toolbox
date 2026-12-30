# A missing step definition cannot prove that the application is wrong

**Feature:** The toolbox checks the test really failed first, instead of taking anyone's word for it

<a name="storyboard-result"></a>

> [!tip] PASSED
> 4 steps · 4 frames

**On this page**

[Result](#storyboard-result) · [The test has no code to run](#storyboard-chapter-1) · [The test now reaches its check](#storyboard-chapter-2) · [Replay and source](#storyboard-replay)

<a name="storyboard-chapter-1"></a>

## The test has no code to run

<table width="100%">
<tr>
<th width="50%">

**1. Given a greeting scenario has no matching step definition**

</th>
<th width="50%">

**2. Then the toolbox refuses the missing step as proof of a failing application**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Given a greeting scenario has no matching step definition](../../screenshots/base/02-daily-work/red-undefined-step/undefined-step-setup.webp)](../../screenshots/base/02-daily-work/red-undefined-step/undefined-step-setup.webp)

The feature asks for a greeting, but the step file has no definition for that sentence.

`cat project/tests/e2e/features/greeting.feature project/tests/e2e/support/steps/greeting.js`

</td>
<td width="50%" valign="top">

[![Then the toolbox refuses the missing step as proof of a failing application](../../screenshots/base/02-daily-work/red-undefined-step/undefined-step-refused.webp)](../../screenshots/base/02-daily-work/red-undefined-step/undefined-step-refused.webp)

CodeceptJS writes a failed test with "No steps matching" in its report. The toolbox refuses it because the greeting was never checked.

`task devsecops:test:check:red-is-real -- @greeting-missing`

</td>
</tr>
</table>

<a name="storyboard-chapter-2"></a>

## The test now reaches its check

<table width="100%">
<tr>
<th width="50%">

**3. When the developer defines the step that checks the greeting**

</th>
<th width="50%">

**4. Then the toolbox accepts the greeting assertion as a real failure**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![When the developer defines the step that checks the greeting](../../screenshots/base/02-daily-work/red-undefined-step/undefined-step-registered.webp)](../../screenshots/base/02-daily-work/red-undefined-step/undefined-step-registered.webp)

The developer registers the sentence and checks the greeting. The greeting still returns an empty string.

`cat project/tests/e2e/support/steps/greeting.js`

</td>
<td width="50%" valign="top">

[![Then the toolbox accepts the greeting assertion as a real failure](../../screenshots/base/02-daily-work/red-undefined-step/undefined-step-real-failure.webp)](../../screenshots/base/02-daily-work/red-undefined-step/undefined-step-real-failure.webp)

The same scenario now fails on the expected greeting. The toolbox accepts this failure as the starting point for fixing the application.

`task devsecops:test:check:red-is-real -- @greeting-missing`

</td>
</tr>
</table>

<a name="storyboard-replay"></a>

<details>
<summary>Replay this scenario · source and checks</summary>

```shell
task test -- --grep "@red-undefined-step"
```

**Source**

```text
project/tests/e2e/features/02-daily-work/tdd-cycle.feature
```

Each screenshot is compared pixel by pixel with a reviewed reference image (tolerance: 0).

</details>
