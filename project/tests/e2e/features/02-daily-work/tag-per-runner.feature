@e2e
Feature: task test hands the tag to each test runner in its own words
  As a team whose project tests with CodeceptJS and with pytest
  I want `task test -- --grep "@tag"` to run only the test that carries the tag, whichever runner owns it
  So that each step of the TDD cycle runs one test in seconds, and its red can be proven

  # ONE scenario on a fresh render of the working-branch template, every
  # answer left at its default, in a real terminal. The project runs its tests
  # through the toolbox's two runners: codeceptjs:docker and pytest:run.
  #
  # ONE sentence = ONE card = ONE pixel baseline, asserted inside the step
  # (tolerance: 0). Each card is twinned with the same fact checked by code:
  # the files on disk, the run's exit code and its JUnit report, and the
  # check's own exit code. The last three cards run codeceptjs:docker against
  # an Alpine stand-in for the browser container, whose codeceptjs prints the
  # words it receives.
  @tag-per-runner
  Scenario: A tag that names one Python test runs that test alone, and proves its red
    # Note: A new project named acme-tags, generated with every default answer. Its project:test task runs the toolbox's two runners: codeceptjs:docker for its Gherkin scenarios, pytest:run for its Python tests.
    # Note: The developer writes a Python test that cannot pass yet. A Python test carries a tag by its name: @date-figee becomes test_date_figee.
    # Copy: git diff project/Taskfile.yml; cat project/tests/pytest/test_dates.py
    Given a project tests with CodeceptJS and pytest, and its Python test for the tag @date-figee cannot pass yet
    # Note: One command, the one of the TDD cycle, shown from its last lines. No Gherkin scenario carries @date-figee, so CodeceptJS says so and starts nothing. pytest runs that one test, and it fails on its check: exit code 201, Task's code for a failed task.
    # Copy: task test -- --grep "@date-figee"; echo "exit code $?"
    When the developer runs the tests of the tag @date-figee
    # Note: pytest:run wrote a JUnit report of that run. The toolbox's check reads it and accepts the failure as real: the test ran and failed on its own check.
    # Copy: task devsecops:test:check:red-is-real REPORT_DIR=project/tests/pytest/_output/junit -- @date-figee
    Then only that Python test ran, and the toolbox proves its failure is real
    # Note: Some teams split their suite with a regular expression instead of a tag: here every scenario but those tagged @slow, in the second of three lots. A stand-in for the browser container prints each word its codeceptjs receives, one per line. The expression and --shard 2/3 arrive unchanged.
    # Copy: task codeceptjs:docker TASK_CODECEPTJS_COMPOSE_COMMAND="docker compose -p acme-tags -f project/tests/browser/docker-compose.yml" TASK_CODECEPTJS_TESTS_PATH_HOST=project/tests/e2e -- --shard 2/3 --grep '^(?![\s\S]*\s@slow(?=\s|$))' 2>&1 | grep -o 'codeceptjs got: .*'; echo "exit code ${PIPESTATUS[0]}"
    And a regular expression after --grep reaches CodeceptJS unchanged, with every other word
    # Note: Some projects move to their project folder before they call Docker Compose, so they give the tests folder from there: tests/e2e is project/tests/e2e. The toolbox looks for @home in that folder and finds the scenario, so CodeceptJS starts and receives the tag.
    # Copy: task codeceptjs:docker TASK_CODECEPTJS_COMPOSE_COMMAND="cd project && docker compose -p acme-tags -f tests/browser/docker-compose.yml" TASK_CODECEPTJS_TESTS_PATH_HOST=tests/e2e -- --grep "@home" 2>&1 | grep -o 'codeceptjs got: .*'; echo "exit code ${PIPESTATUS[0]}"
    And a compose command that starts with cd project runs the scenario its tag names
    # Note: The same command, with the tests folder misspelled: tests/e2 instead of tests/e2e. The task stops before it starts anything, names the folder it looked for and ends with exit code 1, so nobody takes it for a test that passed.
    # Copy: task codeceptjs:docker TASK_CODECEPTJS_COMPOSE_COMMAND="cd project && docker compose -p acme-tags -f tests/browser/docker-compose.yml" TASK_CODECEPTJS_TESTS_PATH_HOST=tests/e2 -- --grep "@home"; echo "exit code $?"
    And a tests folder that does not exist stops the task with an error
