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
2. build      | role: builder | skills: factory-test-first, factory-build-task
              | rule: the regression test fails before the fix and passes after it; fix the cause, not the symptom
              | output: branch, changed files, regression test result before and after, assumptions
              | next: check; understand when the cause was wrong
3. check      | run_checks: profile
              | next: review; build when a check fails
4. review     | role: reviewer | skills: factory-review-diff, factory-verify
              | gate: tell
              | output: findings, each blocking or minor, with evidence
              | next: deliver; build when a finding must be fixed; understand when the fix only hides the symptom
5. deliver    | role: lead | skills: factory-deliver
              | gate: ask
              | output: pull request link, result card
              | next: end

Rounds: 3
Done: the regression test fails before the fix and passes after it; the symptom is gone; checks pass.
