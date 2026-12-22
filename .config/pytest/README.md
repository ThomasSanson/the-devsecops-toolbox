# pytest runner (`.config/pytest/Taskfile.yml`)

`task pytest:run` runs the project's pytest tests the way the project starts pytest, and writes a JUnit report that `task devsecops:test:check:red-is-real` reads.

## The tag of the TDD cycle

The TDD cycle runs `task test -- --grep "@tag"` at every step, and Task hands those words to every runner of the run.
`pytest:run` translates them: a Python test carries a tag by its name, so `@date-figee` is the test `test_date_figee`, and pytest runs it alone.
When no Python test has that name, pytest has nothing to run: the task says so in one line and starts nothing.
When the tests folder does not exist, the task stops with an error that names it.
`codeceptjs:docker` does the same for the Gherkin scenarios, so a project with both runners runs only the test the tag names.

## Wiring it in a project

Call it from the project's test task, with the command that starts pytest in this project:

```yaml
project:test:
  cmds:
    - task: codeceptjs:docker
      vars:
        TASK_CODECEPTJS_TESTS_PATH_HOST: project/tests/e2e
    - task: pytest:run
      vars:
        TASK_PYTEST_COMMAND: cd project/legacy && uv run --with-editable . python -m pytest -q
        TASK_PYTEST_TESTS_PATH: project/legacy/tests
```

| Variable                 | Default                              | What it is                                                    |
|--------------------------|--------------------------------------|---------------------------------------------------------------|
| `TASK_PYTEST_COMMAND`    | `python3 -m pytest`                  | How the project starts pytest. It may change directory first. |
| `TASK_PYTEST_TESTS_PATH` | `project/tests/pytest`               | The folder of the tests, from the repository root.            |
| `TASK_PYTEST_REPORT_DIR` | `project/tests/pytest/_output/junit` | Where the JUnit report goes, as `results-1.xml`.              |

The folder of the tests and the report reach pytest as absolute paths, so the command may `cd` first.
Then prove a red with `task devsecops:test:check:red-is-real REPORT_DIR=project/tests/pytest/_output/junit -- @date-figee`.
