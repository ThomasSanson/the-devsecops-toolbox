@e2e
Feature: The toolbox scripts run on a Mac's own tools
  As a developer setting up the toolbox on a Mac
  I want its scripts to use what macOS ships, or say what to install
  So that task devsecops:init gets through and the agent runner works

  # Three scripts assumed Linux (issue #379). The Docker installer unpacked the
  # Linux x86-64 docker into ~/.local/bin, which a Mac cannot run and which hid
  # any Docker installed later. The Node installer locked with flock, and the
  # agent runner stopped its task with GNU timeout: macOS ships neither, so
  # devsecops:init stopped at Node and every agent run came back 127.
  #
  # ONE throwaway Ubuntu machine that stands in for a Mac: uname answers Darwin,
  # flock and timeout are taken away, Node is installed beforehand, and the
  # docker the old installer left behind sits in ~/.local/bin. ONE live terminal
  # in a project folder holding the toolbox's .config. ONE Gherkin sentence =
  # ONE card = ONE pixel baseline (tolerance: 0), each twinned in its step with
  # a check of the same fact.
  @macos-tools
  Scenario: On a Mac, the Docker and Node installers and the agent runner get through without Linux's tools
    # Note: The machine answers Darwin, like a Mac. It has no flock and no timeout, two Linux tools macOS does not ship. An earlier setup left the Linux docker in ~/.local/bin: the Mac cannot run it.
    # Copy: uname -s; type flock timeout; docker --version
    Given a Mac without flock or GNU timeout, where an earlier setup left a docker it cannot run
    # Note: The Docker installer removes the docker that cannot run. It downloads nothing: it names the three applications that run containers on a Mac, and ends with the exit code 0 so the setup goes on.
    # Copy: sh .config/docker/install.sh; echo "exit code $?"; ls ~/.local/bin/docker
    When the developer runs the Docker installer, it removes that docker, names Docker Desktop, OrbStack and Colima, and lets the setup go on
    # Note: Two Node installers start at the same time, as parallel tasks do. Without flock they take turns on a lock folder, and both finish.
    # Copy: (bash .config/node/install.sh >/tmp/node-1.log 2>&1 & bash .config/node/install.sh >/tmp/node-2.log 2>&1; wait); tail -n 2 /tmp/node-1.log /tmp/node-2.log
    Then two Node installers started at once both finish without flock
    # Note: The project's slow task sleeps for ten minutes. Without GNU timeout, the agent runner stops it itself at the 3-second limit and comes back with the exit code 124.
    # Copy: TASK_DEVSECOPS_AGENT_RUN_TIMEOUT=3 bash .config/devsecops/scripts/agent-run.sh slow; echo "exit code $?"
    And the agent runner stops a task that runs past its time limit and comes back 124, without GNU timeout
