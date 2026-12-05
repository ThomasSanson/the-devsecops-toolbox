# task test hands the tag to each test runner in its own words

**Scenario:** A tag that names one Python test runs that test alone, and proves its red

<a name="storyboard-result"></a>

> [!tip] PASSED
> 3 steps · 3 frames

**On this page**

[Result](#storyboard-result) · [Replay and source](#storyboard-replay)

<table width="100%">
<tr>
<th width="50%">

**1. Given a project tests with CodeceptJS and pytest, and its Python test for the tag @date-figee cannot pass yet**

</th>
<th width="50%">

**2. When the developer runs the tests of the tag @date-figee**

</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Given a project tests with CodeceptJS and pytest, and its Python test for the tag @date-figee cannot pass yet](../../screenshots/base/02-daily-work/tag-per-runner/two-runners-one-python-test.webp)](../../screenshots/base/02-daily-work/tag-per-runner/two-runners-one-python-test.webp)

A new project named acme-tags, generated with every default answer. Its project:test task runs the toolbox's two runners: codeceptjs:docker for its Gherkin scenarios, pytest:run for its Python tests.
The developer writes a Python test that cannot pass yet. A Python test carries a tag by its name: @date-figee becomes test\_date\_figee.

<details>
<summary>Command</summary>

```shell
git diff project/Taskfile.yml; cat project/tests/pytest/test_dates.py
```

</details>

</td>
<td width="50%" valign="top">

[![When the developer runs the tests of the tag @date-figee](../../screenshots/base/02-daily-work/tag-per-runner/one-tag-one-test.webp)](../../screenshots/base/02-daily-work/tag-per-runner/one-tag-one-test.webp)

One command, the one of the TDD cycle, shown from its last lines. No Gherkin scenario carries @date-figee, so CodeceptJS says so and starts nothing. pytest runs that one test, and it fails on its check: exit code 201, Task's code for a failed task.

<details>
<summary>Command</summary>

```shell
task test -- --grep "@date-figee"; echo "exit code $?"
```

</details>

</td>
</tr>
</table>

<table width="100%">
<tr>
<th width="50%">

**3. Then only that Python test ran, and the toolbox proves its failure is real**

</th>
<th width="50%">



</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Then only that Python test ran, and the toolbox proves its failure is real](../../screenshots/base/02-daily-work/tag-per-runner/python-red-is-real.webp)](../../screenshots/base/02-daily-work/tag-per-runner/python-red-is-real.webp)

pytest:run wrote a JUnit report of that run. The toolbox's check reads it and accepts the failure as real: the test ran and failed on its own check.

<details>
<summary>Command</summary>

```shell
task devsecops:test:check:red-is-real REPORT_DIR=project/tests/pytest/_output/junit -- @date-figee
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
task test -- --grep "@tag-per-runner"
```

**Source**

```text
project/tests/e2e/features/02-daily-work/tag-per-runner.feature
```

Every frame is its own pixel baseline (tolerance: 0).

</details>
