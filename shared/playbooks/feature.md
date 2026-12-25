# Playbook: feature
When: a new capability, or a change that needs a new screen, a data change or more than one independent piece.
Branch: feature/<KEY>-<slug>   Base: default
Anchor: spec (goal, users, behaviour, out of scope, decisions, done check)
Split: yes
Room: feature
Stop at: pr

Steps:
1. shape      | role: lead | skills: factory-shape-feature
              | gate: tell
              | rule: scale the spec to the project; with no product manager or designer, half a page and one short batch of questions is enough
              | output: spec, decisions, assumptions, open questions
              | next: split; stop when the owner drops the idea or it is only a small change
2. split      | role: lead | skills: factory-split-tasks, factory-write-brief
              | gate: ask
              | rule: each task is a thin piece that works on its own and fits one worker run; keep one task when one worker can do it all
              | output: task list with order, files owned and a done check per task, one brief per task
              | next: build; shape when the split shows a gap in the spec
3. build      | role: builder | skills: factory-test-first, factory-build-task
              | rule: build, check and review run once per task; one builder keeps the task until it passes; tasks run at the same time only when they own different files
              | output: branch, changed files, tests, assumptions
              | next: check; split when the task is too big or the brief is wrong
4. check      | run_checks: profile
              | next: review; build when a check fails
5. review     | role: reviewer | skills: factory-review-diff, factory-verify
              | gate: tell
              | rule: the reviewer sees the brief and the diff, not the history of the builder
              | output: findings, each blocking or minor, with evidence
              | next: verify; build when a finding must be fixed
6. verify     | role: tester | or: skip | skills: factory-verify
              | rule: once, when every task has passed review: check the whole feature against the spec's done check through the interface real users or callers use; add an end-to-end test where one is missing; change test files only
              | output: each line of the done check as met or not, with the evidence
              | next: deliver; build when a line is not met
7. deliver    | role: lead | skills: factory-deliver
              | gate: ask
              | rule: start when every task has passed review; combine the tasks one at a time with checks after each; never merge into the default branch
              | output: pull request link, result card
              | next: end; build when tasks conflict or the combined checks fail

Rounds: 3
Done: every line of the spec is met or listed as left out; every task passed its checks and review; the checks pass on the combined work; the pull request is open.
