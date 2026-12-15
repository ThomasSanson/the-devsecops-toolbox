# cspell:ignore setsid -- the tool that runs the installer without a terminal
@e2e
Feature: Trusting the installer on a fresh machine
  As a developer trying the DevSecOps Toolbox on a brand-new machine
  I want the installer to refuse cleanly when it cannot work, ask before it
  installs anything, add what else it is missing, and say what to do next
  So that I can trust it from a cold start, even with the one-line install
  piped into bash

  # ONE bare machine, ONE terminal session, ONE arc: each stop gives advice,
  # and the next card follows it. Chapter 1: without curl the installer stops
  # at its first check. Chapter 2: curl installed as told, the README
  # one-liner (curl from GitLab, piped into bash) asks before each tool it adds
  # (the keystrokes reach it through /dev/tty while bash reads the pipe), the
  # setup adds unzip with sudo by itself, and the run stops because the folder
  # has no GitLab remote. Chapter 3: the remote added as told, the setup opens
  # the framework merge request on GitLab. Chapter 4: the same installer with
  # no terminal at all, as in a CI job, asks nothing and finishes on its own.
  #
  # ONE sentence = ONE card = ONE pixel baseline, asserted inside the step
  # (tolerance: 0). Every card is twinned with a check of the same fact: the
  # screen, the session log, the machine itself or the GitLab API.
  @fresh-machine
  Scenario: The installer refuses cleanly, sets up a bare machine through the pipe, and says what to do next
    # Chapter: Without curl, the installer refuses cleanly
    # Note: A brand-new Ubuntu machine, with the installer file copied onto it. One typed line: "type" answers "not found" for curl, git and unzip, then the installer runs.
    # Note: It prints its title and stops at its very first check: "curl is required but not installed." It says to install curl and run it again, and exits with code 1 before changing anything.
    # Copy: type curl git unzip; bash /tmp/install.sh; echo "exit code: $?"
    When the developer runs the installer on a fresh machine without curl, it stops at its first check and says to install curl first
    # Chapter: The one-line install sets up the bare machine
    # Note: The same terminal, cleared. The developer installs curl with sudo, as told, then runs the one-line install from the README: curl downloads the installer from GitLab and bash runs it straight from the pipe. The test GitLab serves it the way gitlab.com does.
    # Note: The installer says Git is required, at least version 2.34.0, and waits on "Install Git now? [Y/n]:". Bash is reading the script from the pipe, so the installer reads the answer from the keyboard instead.
    # Copy: sudo apt-get update && sudo apt-get install -y curl && curl -fsSL https://gitlab.com/digital-commons/devsecops/the-devsecops-toolbox/-/raw/main/.config/devsecops/install.sh | bash
    When the developer installs curl and pipes the installer from GitLab into bash, the installer asks before installing Git
    # Note: The developer pressed Enter on each question, which means yes: Git, then task, then uv. This card starts at the last plain question, "Install gum and glow?", plain because gum is the tool that would make it pretty.
    # Note: Once both are installed, the installer lists its two choices, "Complete framework" and "Choose components", and asks "Install the complete DevSecOps framework?". Version numbers show as v<version>, since they move with each release.
    And the installer asks before adding gum and glow, then asks what to install, all through the pipe
    # Note: The developer keeps the complete framework and presses Enter on every Copier question. The installer builds the project, then runs its setup, task devsecops:init, and the output scrolls on for minutes.
    # Note: This part scrolled by on the way: the setup says "unzip is required before task devsecops:init.", installs it with sudo on its own, and ends on "unzip installed successfully!". Apt's progress lines are left out.
    Then the setup finds unzip missing and installs it with sudo by itself
    # Note: The end of the run. The setup reaches "Configuring GitLab project..." and its GitLab sign-in check, glab:auth:ensure, stops it: "No 'origin' remote configured. Add a GitLab remote, then re-run." The folder is not linked to any GitLab project, so the framework has nowhere to go yet.
    # Note: The developer then types echo "exit code: $?": the run ended with exit code 201, and the prompt is back.
    And the installer stops and says the project needs a GitLab remote
    # Chapter: Following that advice opens the merge request
    # Note: In the same terminal, the developer turns the folder into a git repository, adds an empty GitLab project as its origin remote and runs the setup again. The sign-in to GitLab with glab was done off screen.
    # Note: GitLab's page for the merge request the setup opened: "chore: initialize devsecops framework", Open, from the init-framework-devsecops branch into the main branch. The project's random name shows as "project". The merge box and the tab counters are hidden, as they follow the pipelines GitLab starts on its own.
    # Copy: git init && git remote add origin https://gitlab.com/<namespace>/<project>.git && task devsecops:init
    Then once the developer links the folder to a GitLab project and runs the setup again, GitLab shows the framework merge request into the main branch
    # Chapter: With no terminal at all, nothing is asked
    # Note: A new empty folder on the same machine, and one typed line that runs the installer the way a CI job does: setsid leaves it no terminal, </dev/null leaves it nothing to read, and TASK_GLAB_ENABLED=false skips the GitLab part, as the README advises for a folder with no GitLab project.
    # Note: Nobody answers anything and everything goes to /tmp/ci.log. The run ends with exit code 0, and the log ends on "Installation complete!" and "Run 'task' to see available commands."
    # Copy: TASK_GLAB_ENABLED=false setsid -w bash /tmp/install.sh </dev/null >/tmp/ci.log 2>&1; echo "exit code: $?"; tail -n 3 /tmp/ci.log
    Then on a machine with no terminal at all, as in a CI job, the same installer asks nothing and installs the complete framework

  # .config/task/install.sh is the script Copier and the CI jobs run to get
  # task. Without write access to /usr/local/bin and without passwordless sudo,
  # it used to print "Trying anyway..." and fail on /usr/local/bin (issue #138).
  # The bare machine of the story above, with its sudo rights taken away: one
  # terminal, the setup on the first card and the install on the second.
  @task-install-without-sudo
  Scenario: Without sudo rights, the task installer puts task in the developer's own folder
    # Note: A brand-new Ubuntu machine where the developer has no sudo rights, with the toolbox's task installer in .config/task. One typed line: sudo asks for a password, /usr/local/bin belongs to root, and task is not installed.
    # Copy: sudo -n true; stat -c '%A %U %n' /usr/local/bin; type task
    Given a fresh machine where the developer has no sudo rights and task is not installed
    # Note: The developer runs the task installer. It cannot write to /usr/local/bin and has no sudo, so it says it installs into /home/bootstrap/.local/bin instead, the developer's own folder. The lines after it come from task's official install script, which ends on "installed /home/bootstrap/.local/bin/task".
    # Note: The installer then says where task is and that this folder must be on the PATH. The run ends with exit code 0, and the shell finds task in /home/bootstrap/.local/bin. Versions show as <version>, the download progress and the temporary folder as placeholders: they change with each run or update.
    # Copy: sh .config/task/install.sh; echo "exit code: $?"; command -v task; task --version
    Then the task installer puts task in ~/.local/bin, says that folder must be on the PATH, and task runs from there

  # Some networks cannot reach GitHub, such as the CI runners of a forge that
  # relays GitHub through a Nexus. The toolbox installers that download from
  # GitHub read two settings of the project in .env.dist, TASK_GITHUB_URL and
  # TASK_GITHUB_RAW_URL, and go to the mirror they name (issue #364). One
  # terminal, four cards: the installers with GitHub out of reach, the same
  # installers once .env.dist names a mirror, then the two ways a stranger's
  # code could reach the node installer: a file left in /tmp by another
  # account, and a changed download.
  @github-mirror
  Scenario: On a network without GitHub, two lines in .env.dist bring the toolbox tools from a mirror
    # Note: A machine that cannot reach GitHub, in a project with the six toolbox installers that download from it. curl cannot connect to github.com, and the two GitHub settings of .env.dist are empty, which means GitHub itself.
    # Note: The developer runs the six installers one after the other. Each one fails, since GitHub is out of reach.
    # Copy: curl -sS https://github.com; grep '^TASK_GITHUB' .env.dist; for t in task betterleaks gum glow jq node; do .config/$t/install.sh >/tmp/$t.log 2>&1 && echo "$t installed" || echo "$t failed"; done
    Given a machine that cannot reach GitHub, where the six toolbox installers that download from it all fail
    # Note: The developer writes the address of the network's GitHub mirror in .env.dist, one for github.com and one for raw.githubusercontent.com. Here the mirror is the test's own, standing in for the Nexus of a forge.
    # Note: The same six installers run again, and each one says installed. Every download went through the mirror, and none reached GitHub.
    # Copy: sed -i -e 's#^TASK_GITHUB_URL=#&http://codeceptjs:8088/github/#' -e 's#^TASK_GITHUB_RAW_URL=#&http://codeceptjs:8088/raw/#' .env.dist; grep '^TASK_GITHUB' .env.dist; for t in task betterleaks gum glow jq node; do .config/$t/install.sh >/tmp/$t.log 2>&1 && echo "$t installed" || echo "$t failed"; done
    Then once .env.dist names a GitHub mirror, the same six installers all get their tool from it
    # Note: Another account of the same machine, nobody, has left its own file at /tmp/nvm-install.sh. The developer takes nvm off and runs the node installer again.
    # Note: The installer downloads into a private folder of its own, so it never opens that file. It ends with exit code 0, and node and npm are installed. Version numbers show as <version>.
    # Copy: stat -c '%U owns %n' /tmp/nvm-install.sh; rm -rf ~/.nvm; .config/node/install.sh >/tmp/node.log 2>&1; echo "exit code: $?"; tail -n 3 /tmp/node.log
    And when another account has left its own file at /tmp/nvm-install.sh, the node installer leaves it alone and still installs node
    # Note: The mirror now serves nvm's installer with one more line at the end, as a mirror someone tampered with would. The developer takes nvm off and runs the node installer again.
    # Note: The installer compares the file with the SHA-256 written in the toolbox, says they differ and stops with exit code 1. Nothing of the changed file ran, and nvm is not installed.
    # Copy: rm -rf ~/.nvm; .config/node/install.sh >/tmp/node.log 2>&1; echo "exit code: $?"; tail -n 3 /tmp/node.log
    And when the mirror serves a changed nvm installer, the node installer refuses it and runs none of it

  # The init runs the glab installer, which prints the installed glab's version.
  # Run inside a project, glab first looks the project up on the GitLab of its
  # remote, even for its version, and waits as long as that GitLab makes it
  # wait: on CI runners that gitlab.com throttled, the init hung for 15 minutes
  # (issue #375). The installer now asks for the version from /, outside any
  # project. One terminal, two cards: the stalled GitLab, then the installer.
  @glab-version-busy-gitlab
  Scenario: On a GitLab that makes every client wait, the glab installer still prints glab's version at once
    # Note: A copy of the toolbox whose remote is the company's GitLab, at localhost:7721, with glab already installed and signed in to it. Here that GitLab is the test's own, and it holds every request without ever answering.
    # Note: Inside the project, the developer asks glab for its version. glab first looks the project up on that GitLab, so after 5 seconds it has still printed nothing and the prompt has not come back. This is the call the installer made before issue #375.
    # Copy: glab --version
    Given a project whose GitLab holds every request, where glab gets no answer within 5 seconds
    # Note: In the same project, the developer runs the glab installer. It finds glab already there, prints its version, glab X.Y.Z, and the prompt comes back. Behind the card, the same run ends with the exit code 0 well inside 15 seconds, and the stalled GitLab received no request from it.
    # Note: Before issue #375, the installer read the version from inside the project and waited on the stalled GitLab like the card above. Versions and glab's build commit show as X.Y.Z and <commit>.
    # Copy: task glab:install
    Then the glab installer prints glab's version within 15 seconds, without asking the stalled GitLab

  # Every CI job starts with task dev:init:ci, whose last step fetches the
  # branches and tags. On 14/12/2026 the network between the runners and
  # gitlab.com dropped some connections: each dropped fetch waited about
  # 132 s, then failed its job (issue #400). A new connection takes another
  # port, so often another path: the fetch now tries again, 3 times at most,
  # each try bounded at 20 s. One terminal, one card.
  @git-fetch-retry
  Scenario: When gitlab.com leaves a fetch unanswered, the fetch tries again and gets the branches and tags
    # Note: A copy of the toolbox whose remote stands in for gitlab.com, at localhost:7724. It accepts the first connection and never answers it, then serves the repository, with its main branch and the tag 1.0.0.
    Given a project whose gitlab.com leaves the first connection unanswered
    # Note: The developer runs the fetch of the CI init. The first try gets no answer and stops after 2 seconds here, 20 in CI, with the exit code 124 and one line that says so. The second try fetches main and 1.0.0, and the task ends on its success line.
    # Note: Before issue #400, the fetch waited on that first connection until the system gave up, about 2 minutes on the CI runners, then failed the job.
    # Copy: task dev:fetch-git-data
    Then task dev:fetch-git-data says the first try got no answer, and the second fetches the branches and tags

  # The two test images run apt-get update when they are built. On 15/12/2026,
  # one of Ubuntu's package servers was in the middle of an update and sent
  # lists of the wrong size: three test jobs failed before their first test
  # (issue #405). apt does not try again on that error, so the images now run
  # .config/apt/update.sh: 5 tries at most, 10 s apart. One terminal, one card.
  @apt-update-retry
  Scenario: When Ubuntu's package server sends a list of the wrong size, the image build tries again
    # Note: A stand-in for Ubuntu's package server, at 127.0.0.1:7726. Its first package list is one byte short, the next ones are right. It has one package, hello 1.0.
    Given a package server in the middle of an update, which sends a list of the wrong size once
    # Note: The developer runs the script that both test images run when they are built. apt refuses the first list, and one line says that try 1 of 5 failed. The second try comes 2 seconds later here, 10 in a build, and passes: apt now knows hello 1.0.
    # Note: Before issue #405, the build stopped on that first error, and the job failed before its first test.
    # Copy: sh .config/apt/update.sh && apt-cache policy hello
    Then the script says the first try failed, and the second gets the package list
