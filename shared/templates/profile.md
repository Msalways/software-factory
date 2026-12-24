# Pipeline: <project id>
Repo: <absolute path or URL>   Default branch: <default branch>   Confidential: <yes or no>

## Playbooks
feature, small-change, bugfix
Classification: <tracker type or label> -> bugfix; <tracker type or label> -> small-change

## Checks
- typecheck: <typecheck command>
- lint: <lint command>
- tests: <test command>
Never locally: <checks that only run in CI, or none>

## Review
The reviewer reads the diff; the developer approves the pull request.

## Deliver
Feature: one pull request per task into the feature branch, then one feature pull request. Small work: one pull request. Never merge.

## Limits
Parallel writer tasks per feature: 3   Open pull requests per feature: 3

## Automation
Paused: no
Limits: 3 starts a day, 1 running at a time, $5 per item, keep 40% of the quota for the owner
- weekly-deps: schedule Mon 07:00 -> playbook upgrade | level: suggest | on: no

## Rules
- Never touch files that hold secrets.
- <project rule, such as the commit message style>

## Team
lead, builder, reviewer
