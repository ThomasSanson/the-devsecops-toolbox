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
  # check's own exit code.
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
