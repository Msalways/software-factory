# Playbook: small-change
When: one small, clear change with no data change, no new screen and only one piece of work.
Branch: change/<KEY>-<slug>   Base: default
Anchor: task card (goal, what is out of scope, done check)
Split: no
Room: fixes
Stop at: pr

Steps:
1. build      | role: builder | skills: factory-build-task
              | rule: one builder does the whole change; it returns too_big when the work needs a data change, a new screen or a second independent piece
              | output: branch, changed files, tests, assumptions
              | next: check; stop when it is really a feature and the lead must offer that playbook
2. check      | run_checks: profile
              | next: review; build when a check fails
3. review     | role: reviewer | skills: factory-review-diff
              | gate: tell
              | output: findings, each blocking or minor, with evidence
              | next: deliver; build when a finding must be fixed
4. deliver    | role: lead | skills: factory-deliver
              | gate: ask
              | output: pull request link, result card
              | next: end

Rounds: 3
Done: the change does what the card says and nothing more; checks pass; one pull request is open.
