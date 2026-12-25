# File formats

Every file the factory reads has one of the formats below. `node tools/factory.cjs check` validates them, so a broken file fails loudly instead of confusing a bot.

Rules for all files a bot reads:
- **No bot names.** Files name roles (`builder`, `reviewer`), never a bot. At setup the owner gives their own names or takes the factory's defaults, and the names live only in the project's `team.md`. The defaults are in `pack/manifest.json` (`defaults.names`), the one place a name may appear.
- **No model, engine or vendor names.** Hattera's router picks the model for each run.
- **No tracker or tool brand names** in the shared library. A project's own copies may name the project's tools.
- Short, plain sentences. A file is read by a mid-tier model on every use.

## Where files live

| Place | Holds | In git? |
|---|---|---|
| `shared/roles/`, `shared/playbooks/`, `shared/templates/`, `skills/` | The shared library | This repository (public) |
| `<projects home>/<project id>/` | One project's `profile.md`, `team.md`, `playbooks/`, `roles/` | Never in this repository. Private |

The projects home is the folder named by `FACTORY_PROJECTS_HOME`, or `factory-projects` next to this repository. `factory.cjs init` copies library files into a project home; from then on the project's copies are the ones in use, and the developer edits them by telling the lead.

## Role file: `roles/<role>.md`

```
---
role: builder
title: Builder
writes: own-workspace
sees: the brief, the task card, the files the brief says it owns
skills:
  - core: factory-build-task
---
# Builder

## Owns
- ...

## Must not
- ...

## How it works
1. ...

## Returns
What it puts in `submit_result`.
```

- `role`: lower-case id, letters, digits, `-` or `_`, starting with a letter. It is the role id used in Hattera and in playbooks.
- `title`: the job title shown on the bot.
- `writes`: one of `none`, `own-workspace`, `tests`, `docs`, `design-notes`, `ci`, `project-home`.
- `sees`: one line saying what context the role gets.
- `skills`: a list. Each item is `core: <name>` (from `skills/`), `mine: <name>` (added by the developer in Hattera) or `project: <name>` (from the repository's own skills folder). An item may end with `, replaces: <core skill>` (for example `- mine: house-review, replaces: factory-review-diff`); without it a developer skill adds to the core skill. A role with no skills writes `skills: []`.
- The body has the four headings above, in that order. The whole body is the bot's standing instructions, so it stays under 2,500 characters.

## Playbook: `playbooks/<name>.md`

```
# Playbook: bugfix
When: something that used to work, or should work, does not.
Branch: bugfix/<KEY>-<slug>   Base: default
Anchor: bug note (root cause, fix plan, regression test)
Split: no, unless the same cause is in several places
Room: fixes
Stop at: pr

Steps:
1. understand | role: debugger | skills: factory-root-cause
              | gate: tell
              | output: cause, fix plan, regression test, risk
              | next: build; stop when it is not a bug or is a duplicate
2. build      | role: builder | skills: factory-test-first, factory-build-task
              | rule: the regression test fails before the fix
              | output: branch, changed files, assumptions
              | next: check; understand when the cause was wrong
3. check      | run_checks: profile
              | next: review; build when a check fails
4. review     | role: reviewer | skills: factory-review-diff
              | gate: tell
              | output: findings
              | next: deliver; build when a finding must be fixed
5. deliver    | role: lead | skills: factory-deliver
              | gate: ask
              | output: pull request link, result card
              | next: end

Rounds: 3
Done: the regression test fails before the fix and passes after it; the symptom is gone; checks pass.
```

Header lines (all required, one per line, `Key: value`):
- `When`: one sentence the lead uses to classify a request.
- `Branch` and `Base`: the branch name pattern, and `default` or a named base.
- `Anchor`: the document the work hangs on.
- `Split`: `yes`, `no`, or `no, unless ...`.
- `Room`: `feature` (its own room), `fixes` (a thread in the standing Fixes room) or `own` (a short-lived room).
- `Stop at`: how far the playbook may run without the owner: `root-cause`, `plan`, `code` or `pr`.

Steps:
- A step starts with `N. <step name>` and continues on lines that start with `|`.
- `<step name>` is one word, unique in the playbook.
- A step has `role: <role>` or `run_checks: profile`. A `run_checks` step is run by Hattera with the profile's commands and needs no bot.
- `or: <role>` or `or: skip`, on a step with a role: who takes the step when the project's team has no bot for that role. `or: builder` hands it to the builder; `or: skip` leaves the step out and the lead goes to its `next`. A step left out is never silent: the result card's `Steps left out` line names it and why, so the owner sees which check did not happen. The lead uses the step's own role whenever the team has it. Used for the QA steps (`role: tester`), so a team without QA still has a valid playbook.
- `gate` is `ask` (stop for the owner), `tell` (post and carry on) or `skip`. Default `skip`. A gate may add when it turns into an ask: `gate: tell; ask when the area is auth or money`.
- `output` lists what the step hands to the next one. Required for every step with a role.
- `next` is required. It is a list separated by `;`. Each item is `<step name>`, `end` or `stop`, with an optional `when <condition>`. The first item is the normal path; the rest are the ways back or out. Every named step exists.
- `rule` and `escalate` are optional free text.

Footer:
- `Rounds`: the most times one task may loop back before it returns to the lead. Default 3.

In a playbook that splits (`Split: yes`), the steps between the split step and the deliver step run once per task, and deliver waits for every task.

`Base: release` means the branch on the profile's `Release branch:` line.

A Hattera fact playbooks rely on: a worker cannot report `done` while a test fails. A step that hands over a test that fails on purpose reports `partial` and says so; that is a normal result, not a failure.
- `Done`: the proof that the work is finished.

## Pipeline profile: `profile.md`

```
# Pipeline: <project id>
Repo: <absolute path or URL>   Default branch: main   Confidential: no

## Playbooks
feature, small-change, bugfix
Classification: tracker type Bug -> bugfix; label chore -> small-change

## Checks
- typecheck: npm run typecheck
- tests: npm test
Never locally: e2e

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
- Conventional commits.

## Team
lead, builder, reviewer
```

- Required sections: `Playbooks`, `Checks`, `Deliver`, `Team`. The others are optional.
- An optional line `Release branch: <name>` under the `Repo` line names the branch hotfixes start from.
- A real project's profile has no `<placeholder>` left in it.
- `Playbooks`: first line is a comma list; each has a file in the project's `playbooks/`. `Classification` is optional.
- `Checks`: `- <name>: <command>` lines. Hattera holds the real check commands: the owner enters and tries them on the project page. This list is what the lead found, so the owner can copy it.
- `Team`: a comma list of roles; each has a file in the project's `roles/`. Every role a playbook step names is in the team.
- `Automation`: each rule is `- <id>: <trigger> -> playbook <name> | level: suggest|start|full | on: yes|no`, or `-> classify` in place of a playbook. Rules are off unless `on: yes`, and only the owner turns one on. A rule that is on names a playbook the project has.

## Team map: `team.md`

```
# Team: <project id>
Hattera team: <team name>

| Role | Bot | Works with | Bot id |
|---|---|---|---|
| lead | <the owner's name, or the default> | | <id in Hattera, written by the tool> |
| builder | <the owner's name, or the default> | reviewer | <id in Hattera, written by the tool> |
| reviewer | <the owner's name, or the default> | | <id in Hattera, written by the tool> |

Pairs:
- reviewer checks builder
```

- `Hattera team` is required: the team in Hattera that the project's lead is in, as its Chief. There is one lead per project, and the project's workers are in that same team. The owner creates the team by importing a package built with `--team-name "<team>"` (or `--project <project id>`), one import per project. The name is at most 60 characters, is not `General`, and no two projects share one. `factory.cjs init` writes it (`--team "Name"`, or the project id as a title). `factory.cjs setup <project id> --catalog <file>` builds the one `propose_team_setup` plan from it and from Hattera's `list_team_setup` result (the catalog). It refuses a team that does not have exactly one lead, creates the workers that are missing with the team as their `section`, and leaves a bot alone that is already in place. It never creates a team. It moves a recorded worker into the team only with `--move-in`, after the owner's yes. The lead sends the plan unchanged.
- `Bot id` is how a project's bot is known. The lead's row carries one too: `setup` records the id of the team's Chief, and refuses when a different bot is Chief later. Names are the owner's to change, so a name never claims a bot outside the project's team. `setup` records the id of a worker it finds in the team under its `team.md` name. A bot that sits anywhere else becomes the project's only when the owner confirms its id and `factory.cjs adopt <project id> <role>=<bot id> --catalog <file>` records it; `setup --move-in` then moves it in. A bot id belongs to one role of one project.
- One row per role in the profile's team. `Bot` is the owner's name for that bot, or the factory's default when the owner gave none (`factory.cjs init --names role=Name,...` fills both in). No two bots share a name.
- `ready.json`, next to `team.md`, is written by `factory.cjs ready --accept <code>`: the owner's yes to one exact state (team, bot ids, every model Hattera offers with the engine's name for it and its price, the lead's default model, each role's first choice with tier and price for a usual and a high-risk task, the profile's checks, and the warnings shown). When any of that changes, the yes no longer holds and the lead asks again. The code is printed by the report the owner was shown. Never edit it by hand.
- `Pairs` is optional. Each line is `<role> checks <role>` or `<role> + <role>`.

## Result card (what the lead posts when a task ends)

```
Result: delivered | partial | blocked | failed
Assumptions: none | 1. ... (each one easy to undo and inside the brief)
What changed: ...
Checks: <Hattera's check state, quoted>
Steps left out: none | <step>: <why>, for example "verify: not verified, no QA in this team"
Open questions: none | ...
Pull request: <link or none>
```
