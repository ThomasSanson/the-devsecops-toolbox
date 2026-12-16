@e2e
Feature: A framework change without its proof card never reaches the main branch
  As a maintainer who cannot review every change with their own eyes
  I want GitLab itself to stop a merge request that changes the framework
  without adding the picture that proves the change
  So that the rule of this repository holds even when nobody is watching

  # Everything this framework ships lives in files under .config/. The rule of
  # the house: any change there arrives with a proof card, a real screenshot the
  # test suite takes to show the change doing its job. A rule written in a
  # document is easy to skip, so a GitLab job named storyboard-coverage enforces
  # it on every merge request: it compares the merge request against the main
  # branch and fails when the framework moved and no picture moved with it. A
  # second job, no-cheat, reads the lines the change adds and fails when one of
  # them switches a test off.
  # This story opens a REAL merge request and watches both jobs judge it.
  #
  # ONE sentence = ONE card = ONE pixel baseline (tolerance: 0); every card is a
  # real GitLab page, twinned with a REST check of the same fact.
  @test-discipline
  Scenario: GitLab stops a framework change that ships with no proof card, and lets it through once the card is added
    # Chapter: A framework change that brings no proof card
    # Note: Everything this framework ships lives in files under .config/. This merge request changes one of them, .config/gitlab/ci/devsecops/release.yml, and the Changes tab shows all of it: "1 file", two added lines.
    # Note: The rule of the house is that a change like this arrives with a proof card: a real screenshot the test suite takes to show the change doing its job. The file list on the left holds nothing under project/tests/, so no card came with it.
    # Copy: http://gitlab/<lambda-user>/<project>/-/merge_requests/1/diffs
    Given the merge request changes one framework file and brings no proof card
    # Note: GitLab runs a pipeline on every push to a merge request. Its one stage is opened here, "Stage: test", and it names the two checks it ran: storyboard-coverage, the job that enforces the rule, sits under "Failed jobs" in red, and no-cheat is green.
    # Note: So the merge request is stopped. The box below reads "Merge blocked: 1 check failed", with the reason under it: "Pipeline must succeed." Nobody had to notice the missing proof. The project refused the change on its own.
    # Copy: http://gitlab/<lambda-user>/<project>/-/merge_requests/1
    Then GitLab refuses to merge it, one check failed
    # Note: A red job is useless if it does not say why, so the author opens it. Its log spells the verdict out: "Product changed with NO storyboard picture to prove it", then names the file it caught.
    # Note: It also says what counts as a proof: the picture the card captures, under project/tests/e2e/screenshots/base/. A comment written next to a card is not one. The only way around it is a line starting with "Storyboard-exempt:" in the commit message, so a reviewer reads the reason instead of guessing at it.
    # Note: On the right, under "Related jobs", no-cheat is green: a plain framework change switches no test off.
    # Copy: http://gitlab/<lambda-user>/<project>/-/jobs/<id>
    And the failed job names the file left without proof
    # Note: First reflex, the cheapest one: type a line of text into an existing card and call it done. The Changes tab now holds two files, and the diff of that card is a single comment line. Still nothing under screenshots/base: no picture was taken.
    # Note: It costs one second, it proves nothing, and a rule written in a document cannot stop it.
    # Copy: http://gitlab/<lambda-user>/<project>/-/merge_requests/1/diffs
    When the author pushes only a comment beside the framework change
    # Note: Same job, same page as two cards ago, after the new push. The verdict has not moved by a word: "Product changed with NO storyboard picture to prove it".
    # Note: It now also names the card file it read: "A storyboard file changed, but it captured no picture", then "text is not proof". The gate does not count files, it looks for a photograph, and a comment is text anyone can type in a second.
    # Copy: http://gitlab/<lambda-user>/<project>/-/jobs/<id>
    Then the gate reads that comment and refuses it just the same
    # Note: The author pushes the missing card to the same merge request, and changes nothing else. The Changes tab now lists three files: the framework file from before, untouched, the sentence added to the card, and the picture that sentence captured.
    # Note: That picture is what the gate actually wants. A screenshot only exists because the test really ran and photographed something, so a comment typed next to a card can never stand in for it.
    # Copy: http://gitlab/<lambda-user>/<project>/-/merge_requests/1/diffs
    When the author adds the card and the picture it captured
    # Note: The very same job runs again on the new push, and this time it reads Passed. Its log carries the opposite verdict: "Product changed and a storyboard captured it".
    # Note: The gate never leaves the reader guessing. It names the picture that made it green, so a reviewer can go and look at it for themselves.
    # Copy: http://gitlab/<lambda-user>/<project>/-/jobs/<id>
    Then the same job turns green and names the card that proved the change
    # Note: Back on the merge request, the same stage opened: no-cheat and storyboard-coverage are both green, and the box now reads "Ready to merge!" above the Merge button. The change that was refused a minute ago can now go in.
    # Note: Nothing about the framework change moved between those two states. The only difference is that it now arrives with its picture, which is the whole point of the rule.
    # Copy: http://gitlab/<lambda-user>/<project>/-/merge_requests/1
    And the merge request is green from end to end and can be merged
    # Chapter: The card is there, and the test behind it was switched off
    # Note: One more push adds a single line to the card, line 21, right above the scenario: @skip. The file list on the left still holds the picture from before.
    # Note: That word tells the test suite to walk past this scenario without running it. The scenario is still written down, the picture is still committed, and from now on neither is ever checked again. It is the cheapest way to turn a red pipeline green.
    # Copy: http://gitlab/<lambda-user>/<project>/-/merge_requests/1/diffs
    When the author switches the test off instead of fixing what it caught
    # Note: Back on the merge request, the stage opened once more, and the colours have swapped: no-cheat is now the one under "Failed jobs", and storyboard-coverage is green. It asks whether a picture came with the change, and one did.
    # Note: The box is the same as in the first chapter: "Merge blocked: 1 check failed", "Pipeline must succeed." The change is stopped again, and this time the picture has nothing to do with it.
    # Copy: http://gitlab/<lambda-user>/<project>/-/merge_requests/1
    Then GitLab stops the merge request again, on the check a picture cannot satisfy
    # Note: The no-cheat job reads the change itself, line by line, and stops on the one that was added: "This change switches a check off instead of fixing what it caught". It names the file and the line, release-window.feature:21, quotes it, and says what it does: "a skipped scenario: the suite reports it without ever running it".
    # Note: The only way past it is a visible one: a line starting with "No-cheat-exempt:" in the commit message, so a reviewer reads the reason instead of guessing at it.
    # Note: Two checks, two questions. Did the change bring a picture? Does the test behind that picture still run? A change has to answer both before it reaches the main branch.
    # Copy: http://gitlab/<lambda-user>/<project>/-/jobs/<id>
    And the second check reads the change itself and names the line that switched the test off

  # The two gates above guard the toolbox itself. A project the toolbox set up
  # gets a gentler one: storyboard-warning. It cannot tell a change the users
  # see from one they never will, so it never blocks: it turns yellow and the
  # pipeline stays green. A project with no scenario at all gets no such job.
  @storyboard-warning
  Scenario: A generated project's merge request that changes the product with no storyboard gets a yellow warning, and still merges
    # Chapter: A product change that brings no storyboard, in a generated project
    # Note: This project was set up by the toolbox, and it already has one storyboard: a scenario under project/tests/e2e/features/. This merge request changes the product, project/web/index.html, and the Changes tab shows that one file and nothing else.
    # Note: No scenario moved and no reference image came with it. The change may be visible to the users, or it may not: nothing in the merge request tells.
    # Copy: http://gitlab/<lambda-user>/<project>/-/merge_requests/1/diffs
    Given a generated project with a storyboard gets a merge request that changes its product and brings no storyboard
    # Note: The pipeline's one stage is opened. storyboard-warning carries a yellow mark, and no-cheat is green. The pipeline itself reads Passed.
    # Note: The box below still offers the Merge button: the warning reminds, it never blocks.
    # Copy: http://gitlab/<lambda-user>/<project>/-/merge_requests/1
    Then the pipeline passes with storyboard-warning in yellow, and the merge request can still be merged
    # Note: The yellow job says why: "The product changed and no storyboard came with it", then the file it caught.
    # Note: It says what to do when the change shows something new: a sentence in a scenario and the reference image it captures. When nobody can see the change, the author can ignore it.
    # Copy: http://gitlab/<lambda-user>/<project>/-/jobs/<id>
    And the yellow job names the file and says what a storyboard would add
