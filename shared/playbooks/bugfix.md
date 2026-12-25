# Playbook: bugfix
When: something that used to work, or should work, does not.
Branch: bugfix/<KEY>-<slug>   Base: default
Anchor: bug note (root cause, fix plan, regression test)
Split: no, unless the same cause is in several places
Room: fixes
Stop at: pr

Steps:
1. understand | role: builder | skills: factory-root-cause
              | gate: tell; ask when the area is auth, money, multi-tenant or flaky
              | rule: one builder does both understand and build and keeps its context; no fix before the cause is backed by evidence
              | escalate: the lead hands this step to the debugger role when the area is auth, money, multi-tenant or flaky, or a first fix failed; if the team has no debugger, the lead asks the owner whether to add one
              | output: cause with evidence, fix plan, regression test, risk
              | next: build; stop when it is not a bug or is a duplicate
2. test-first | role: tester | or: builder | skills: factory-test-first
              | rule: write the regression test that reproduces the symptom through the same path, and watch it fail for the right reason; change test files only; no fix here
              | output: branch, the regression test, its failing result and why it fails
              | next: build; understand when the symptom cannot be reproduced
3. build      | role: builder | skills: factory-build-task
              | rule: make the regression test pass by fixing the cause, not the symptom; do not change or weaken the test
              | output: branch, changed files, regression test result before and after, assumptions
              | next: check; understand when the cause was wrong
4. check      | run_checks: profile
              | next: verify; build when a check fails
5. verify     | role: tester | or: skip | skills: factory-verify
              | rule: a fresh look, without the history of the builder: the regression test passes, it was not weakened, and the symptom is gone through the path in the report
              | output: verified or not, with the evidence for each point
              | next: review; build when it is not verified
6. review     | role: reviewer | skills: factory-review-diff, factory-verify
              | gate: tell
              | output: findings, each blocking or minor, with evidence
              | next: deliver; build when a finding must be fixed; understand when the fix only hides the symptom
7. deliver    | role: lead | skills: factory-deliver
              | gate: ask
              | output: pull request link, result card
              | next: end

Rounds: 3
Done: the regression test fails before the fix and passes after it; the symptom is gone; checks pass.
