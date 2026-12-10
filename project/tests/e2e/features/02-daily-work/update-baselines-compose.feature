@e2e
Feature: The sample CodeceptJS compose forwards the baseline update mode
  As a team that regenerates its storyboards through task project:test:e2e
  I want TASK_E2E_UPDATE_BASELINES to reach the codeceptjs container
  So that the command the README gives writes the baselines and the Markdown pages

  # ONE scenario on a fresh render of the working-branch template, every
  # answer left at its default, in a real terminal. Docker Compose prints the
  # environment the codeceptjs service of the sample file would receive.
  #
  # ONE sentence = ONE card = ONE pixel baseline, asserted inside the step
  # (tolerance: 0). Each card is twinned with the same fact checked by code.
  @update-baselines-compose
  Scenario: the sample compose passes the update mode to the test container
    # Note: A new project named acme-baselines, generated with every default answer. Its sample compose file for CodeceptJS sits in .config/codeceptjs/ and declares the environment of the codeceptjs service.
    # Copy: grep -n "TASK_E2E_UPDATE_BASELINES\|CI=" .config/codeceptjs/docker-compose.sample.yml
    Given a project with the sample CodeceptJS compose
    # Note: With TASK_E2E_UPDATE_BASELINES=1 and no CI variable, Docker Compose resolves the service environment. The update mode is 1 and CI is empty, so the engine writes the baselines and the Markdown pages.
    # Copy: TASK_E2E_UPDATE_BASELINES=1 docker compose -f .config/codeceptjs/docker-compose.sample.yml --profile test config | grep -E "TASK_E2E_UPDATE_BASELINES|CI:"
    When the update mode is set outside CI
    # Note: Without the variable, both stay empty and the mode is off.
    # Copy: docker compose -f .config/codeceptjs/docker-compose.sample.yml --profile test config | grep -E "TASK_E2E_UPDATE_BASELINES|CI:"
    Then the test container receives no update mode by default
