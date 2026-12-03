@e2e
Feature: The CodeceptJS browser container stops when the tests end
  As a team that runs its storyboards through codeceptjs:docker
  I want the browser container the task starts to stop when the task ends
  So that a test run, passed or failed, leaves no container running behind it

  # ONE scenario on a fresh render of the working-branch template, every
  # answer left at its default, in a real terminal. The browser container is a
  # stand-in: an Alpine container whose codeceptjs command reports one failed
  # scenario, so the run fails the same way every time.
  #
  # ONE sentence = ONE card = ONE pixel baseline, asserted inside the step
  # (tolerance: 0). Each card is twinned with the same fact checked by code:
  # the compose file on disk, the task's exit code and Docker's list of
  # running containers.
  @browser-cleanup
  Scenario: codeceptjs:docker stops its browser container after a failed run
    # Note: A new project named acme-browser, generated with every default answer. Its tests start the browser through codeceptjs:docker, with the stand-in compose file shown here: one codeceptjs service, built on Alpine, whose codeceptjs command reports one failed scenario.
    # Copy: cat project/tests/browser/docker-compose.yml
    Given a project whose browser container reports one failed scenario
    # Note: The task starts the container, copies the tests in, runs them and copies the reports back. The stand-in reports its failed scenario, so the task stops with exit code 1.
    # Copy: task -x codeceptjs:docker TASK_CODECEPTJS_COMPOSE_COMMAND="docker compose --progress quiet -p acme-browser -f project/tests/browser/docker-compose.yml" TASK_CODECEPTJS_TESTS_PATH_HOST=project/tests/browser; echo "exit code: $?"
    When the tests run through codeceptjs:docker and fail
    # Note: Docker lists the containers of the acme-browser project that still run. There are none: the task stopped the browser container on its way out, even though the tests failed.
    # Copy: echo "running: $(docker ps -q --filter label=com.docker.compose.project=acme-browser | wc -l)"
    Then no container of the run is left running
