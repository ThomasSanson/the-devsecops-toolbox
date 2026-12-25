@e2e
Feature: Dependency updates flow through the framework, not around it
  As a maintainer of the DevSecOps Toolbox and of every project it generates
  I want a generated project to receive its tool updates inside the toolbox
  update only and its own minor and patch updates in one merge request, and
  the toolbox to bring its own small updates in one merge request too, apart
  from the tools that change what its tests see
  So that a project never fights the framework over a tool version, and
  neither pays one pipeline nor one night per small update

  # Renovate is the bot that opens dependency-update merge requests. The story
  # runs the real bot three times against the test GitLab, the way the
  # scheduled job runs it: twice on a generated project, then on the toolbox
  # itself. Every card is the GitLab page a maintainer opens, and every card
  # is twinned with the bot's own log and the GitLab API, so a regression
  # fails loud even without eyes. Both projects run no CI and their main
  # branch accepts no merge, so what Renovate opened stays open for the cards.
  @renovate-flow
  Scenario: A generated project gets its tool updates inside the toolbox update, and the toolbox groups its own small updates
    # Chapter: A generated project only receives the toolbox update
    # Note: Off camera, the test GitLab holds a copy of the toolbox with two releases. Release 1.0.0 pins node 22.0.0 and glab 1.40.0, and release 1.0.1 moves them to 22.1.0 and 1.41.0. Next to it sits a project generated from release 1.0.0, whose developer added one dependency of their own: toml 0.10.0 in project/requirements.txt.
    # Note: The project also deploys its own image. GitLab shows project/kustomize/overlays/staging/kustomization.yaml, the file that says which version runs in staging: it pins that image at 0.2.0. The project's registry already holds 0.2.1. For the test, that registry is a small stand-in at localhost:5050 that knows these two versions.
    # Copy: http://gitlab/<lambda-user>/<project>/-/blob/main/project/kustomize/overlays/staging/kustomization.yaml
    Given the project deploys its own image, pinned at 0.2.0 in its staging manifest
    # Note: Renovate runs on that project. GitLab's list of open merge requests shows two of them, "update dependency toml to v0.10.2" and "update devsecops toolbox to v1.0.1", and neither carries a red failed check. There is none for node or glab, although the project still pins them old: those tools belong to the toolbox.
    # Note: There is none for the project's own image either, and Renovate never asks the registry about it. A Renovate bump of that image was a fix commit, so it made a release, the release published a new image, and Renovate bumped it again, in a loop. A version reaches staging through a merge request a person opens.
    # Note: Renovate opened the toolbox update first, as !1, and the toml update second, as !2. The toolbox rule raises prPriority: when a project has fewer free branches than waiting updates, ten by default, the toolbox update gets the next one. Only security fixes come before it.
    # Copy: task renovate TASK_RENOVATE_PLATFORM=gitlab
    When Renovate runs on a project generated from an older toolbox release, it opens only the toolbox update and the toml update
    # Note: The Changes tab of the toolbox update. Renovate ran the toolbox's own update command for it, from the project root and without a shell. The merge request holds what that command changed: the answers file now names release 1.0.1, and node and glab move to the pins release 1.0.1 carries.
    # Note: No .config/devsecops/VERSION is among the files. That stray file is what Renovate's own Copier run used to leave, working from the folder of the answers file.
    # Copy: http://gitlab/<lambda-user>/<project>/-/merge_requests/<iid>/diffs
    Then the toolbox update brings the newer tool pins with it, and no stray VERSION file
    # Chapter: A generated project's own minor and patch updates share one merge request
    # Note: Off camera, the developer pushes one more commit to the main branch of the same project. GitLab shows project/requirements.txt: toml is still pinned at 0.10.0, and two dependencies joined it.
    # Note: nose 1.2.1 has a minor update waiting, to 1.3.7. oauth2client 3.0.0 has a major update waiting, to 4.1.3. A major update is the kind that can break the code.
    # Note: A second commit adds the project's own Renovate rules, in .config/renovate/config.project.json. Their one rule puts the label "major" on every major update. The toolbox never ships that file, so its updates leave it alone, like the project's own words in .config/cspell/config.project.json.
    # Copy: http://gitlab/<lambda-user>/<project>/-/blob/main/project/requirements.txt
    Given the developer adds nose 1.2.1 and oauth2client 3.0.0 to the project's own dependencies, and a rule of the project's own that labels major updates
    # Note: Renovate runs on the project a second time. GitLab's list of open merge requests shows three: "update dependency oauth2client to v4", with the label "major", "update project dependencies", which holds toml and nose, and "update devsecops toolbox to v1.0.1". The toml merge request of the first run, !2, became the project dependencies one.
    # Note: Left alone, Renovate only looks for a project's rules at its root, in .github/ and in .gitlab/. The toolbox's config names .config/renovate/config.project.json first, and Renovate's log says it found that file.
    # Note: The main branch only takes a merge request that sits right on top of it, so each merge makes Renovate rebase every other open one, and each rebase runs a full pipeline again. On a real project, ten merge requests cost ten pipelines of twenty jobs for a single merge. Minor and patch updates rarely break anything, so they ride together. A major update can, so it still comes alone, like the toolbox update.
    # Copy: task renovate TASK_RENOVATE_PLATFORM=gitlab
    When Renovate runs on the project again, the minor and patch updates of toml and nose share one merge request, and the major update of oauth2client gets its own
    # Note: The Changes tab of the project dependencies merge request, opened from the branch renovate/project-dependencies. In project/requirements.txt, toml moves from 0.10.0 to 0.10.2 and nose from 1.2.1 to 1.3.7, in one change.
    # Note: The oauth2client line does not move here. Its own merge request takes it to 4.1.3.
    # Copy: http://gitlab/<lambda-user>/<project>/-/merge_requests/<iid>/diffs
    Then the project dependencies merge request moves toml and nose together, and leaves oauth2client to its own merge request
    # Chapter: A PHP update brings its composer.lock
    # Note: Off camera, the developer adds project/php: composer.json accepts PHP 8.0 and newer ("php": "^8.0") and pins ramsey/uuid 3.9.7, and composer.lock lists the exact packages to install. Then Renovate runs again. For the test, a setting holds ramsey/uuid to release 4.7.6, so the picture never moves.
    # Note: The Changes tab of the merge request "update dependency ramsey/uuid to v4". The Files panel lists composer.json and composer.lock. When composer.json moves alone, the next build stops, because Composer refuses a lock file that does not match it.
    # Note: Composer writes composer.lock, and the machine that runs Renovate has neither PHP nor Composer. task renovate installs both first, only in a project that has a composer.lock.
    # Copy: task renovate TASK_RENOVATE_PLATFORM=gitlab
    When the developer adds a PHP part and Renovate runs, the ramsey/uuid update moves composer.json and composer.lock together
    # Note: The new composer.lock on GitLab, at the lines of brick/math, a package ramsey/uuid 4.7.6 needs. Its version is 0.11.0, and its last highlighted line says "php": "^8.0".
    # Note: Composer picks packages for the PHP it runs on, and the machine's PHP is newer than 8.0. Left alone, it takes brick/math 0.12.3, which needs PHP 8.1, and the application no longer installs on PHP 8.0. The toolbox tells Composer the oldest PHP that composer.json and the current composer.lock both accept.
    # Note: A project that runs on a newer PHP says so with config.platform.php in composer.json, and the toolbox leaves that choice alone.
    # Copy: http://gitlab/<lambda-user>/<project>/-/blob/renovate/ramsey-uuid-4.x/project/php/composer.lock
    Then composer.lock holds packages that run on PHP 8.0, the oldest version the project accepts
    # Chapter: The toolbox groups its own small updates, and keeps the tools its tests see apart
    # Note: Off camera, the toolbox's main branch gets one more commit after both releases. It pins five dependencies back to old versions: copier and ansible-core from Python, playwright from npm, the Playwright test image from the Microsoft registry, and MegaLinter, whose number is a Docker tag.
    # Note: Renovate runs on the toolbox itself. For the test, a setting limits it to these five and holds each one to a single newer release, so the picture never moves. GitLab lists three merge requests. copier, ansible-core and MegaLinter share one, "update toolbox dependencies": Renovate runs once a night and the main branch takes one merge at a time, so five merge requests would take five nights.
    # Note: playwright and its test image keep a merge request each, like gitlab-ce, gitlab-runner, codeceptjs-visual-helper, python and lizard, because they change what the tests see. They come apart because npm publishes first and the image follows days later. That is why the test image installs the browser its own playwright asks for.
    # Copy: task renovate TASK_RENOVATE_PLATFORM=gitlab
    When the toolbox's own Renovate runs, it groups its small updates and keeps playwright apart
    # Note: The Changes tab of the grouped merge request, on install.sh. copier is pinned in two places: .config/copier/requirements.txt, and install.sh, which installs copier before the toolbox is on the machine. Both move from 9.0.1 to 9.1.0 in this merge request.
    # Note: Before the pin-back, the test checks that every install.sh pin equals its .config source, for task, copier, gum and glow.
    # Copy: http://gitlab/<lambda-user>/<toolbox>/-/merge_requests/<iid>/diffs
    Then the copier update moves its config pin and its installer pin together
    # Note: Further down the same merge request, the MegaLinter image of the CI template moves from 9.1.0 to 9.5.0. The Files panel shows the two other places it is pinned changing with it, code.yml.jinja and the local runner in .config/megalinter/package.json, so a local run and the pipeline never lint with two versions.
    # Note: 9.5.0 only exists on ghcr.io, because Docker Hub stopped at 9.4.0. Renovate reads the registry that still publishes.
    # Copy: http://gitlab/<lambda-user>/<toolbox>/-/merge_requests/<iid>/diffs
    And the MegaLinter update moves the local pin and both CI pins together

  @renovate-runtime
  Scenario: Renovate validates through its pinned download without a global installation
    # Note: One terminal session in a freshly generated project, on a machine with no Renovate installed. The developer writes an option Renovate does not know into the configuration.
    # Note: task renovate:validate installs the Renovate release the project pins into a fresh folder, and its first line names that release. It answers "Invalid configuration option: unknownOptionForTest" and fails with exit status 1. Once git puts the generated configuration back, the same task answers "Config validated successfully against 1 file(s)".
    # Copy: task renovate:validate
    Then a project without Renovate installed gets the pinned validator, which refuses an unknown option and accepts the generated configuration
    # Note: Same project, now with npm pointed at a registry that does not exist, http://registry.invalid/, and an empty npm cache. Renovate cannot be downloaded. The task says "could not be downloaded, so the configuration was NOT checked" and fails with exit status 2, where a refused configuration fails with exit status 1.
    # Note: The second run is the retry that message asks for. The registry answers again, and the same task answers "Config validated successfully against 1 file(s)".
    # Copy: task renovate:validate
    And when the npm registry cannot be reached, the task says the configuration was not checked, and the retry validates it once the registry answers
    # Note: This card gets its own home folder, so the damage stays in it. npx runs the pinned Renovate once, and npm keeps the unpacked files in its cache, under ~/.npm/_npx. Then truncate cuts the validator's main file down to 200 bytes, as wc shows.
    # Note: npx would run that broken file the next time, and its crash would read like a refused configuration. task renovate:validate does not touch it. npm unpacks Renovate into a fresh folder and checks every package against the checksum the registry publishes, then the task checks the version. It answers "Config validated successfully against 1 file(s)".
    # Copy: task renovate:validate
    And the task ignores a damaged copy that npx left in npm's cache and validates with a freshly checked copy

  @renovate-nightly
  Scenario: On the main branch, a push pipeline leaves Renovate to the project's nightly schedule
    # Note: Every Renovate run on the main branch rebases every open Renovate merge request, and every rebase starts a full pipeline. With fast-forward merges, each merge on main used to restart them all.
    # Note: On screen, the project's pipeline schedules on GitLab. One schedule, "Renovate", runs the main branch every night at 1 am, Paris time, like the toolbox's own.
    Given a project on GitLab with a nightly pipeline schedule
    # Note: The terminal plays the feedback job of a push pipeline on that project's main branch. The job finds the schedule and leaves Renovate to it, without starting Renovate.
    # Note: Off camera, the same job in the scheduled pipeline runs Renovate. Once the schedule is deleted, a push pipeline runs Renovate again, so a project without a schedule keeps getting its updates.
    # Copy: CI_PIPELINE_SOURCE=push task devsecops:feedback:renovate
    Then a push pipeline leaves Renovate to the schedule, and only the scheduled pipeline runs it
