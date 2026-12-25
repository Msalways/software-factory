# Changelog

Factory releases. The release number is `pack/manifest.json` `release`.

## 3.1.0 (2026-12-25)
- **One lead per project, inside the project's own Hattera team as its Chief** (plan section 2). This replaces the 3.0.1 approach of one shared lead that manages project teams from a team of its own, which the owner rejected.
- **Import one package per project.** Build it with `--team-name "<Project team>"` (or the new `--project <project id>`, which names the team after the id); importing creates that team with the lead in it. A second project is a second import with its own team name.
- **`factory.cjs setup` only adds workers.** The project's lead is the one Chief in the team named on the `Hattera team:` line; no lead there, or two, is refused. `setup` no longer creates teams, and no longer moves bots out of a lead's team by itself: a recorded worker outside the team is moved only with `--move-in`, after the owner's yes. New workers get the default model of the project lead's engine.
- **The lead's id is recorded in `team.md`**, in the lead row's `Bot id`. A different Chief later is reported, and two projects cannot share a lead.
- The provisional `ready` command reads the project's own lead.
- Changed: the lead's instructions and the skill `factory-onboard-project`. Update an installed lead as INTEGRATE.md, Updating, says.

## 3.0.2 (2026-12-25)
- The provisional `ready` command is no longer named in the lead's instructions or in any skill. An installed lead reads its skills from this folder each time, so leaving the gate's steps in `factory-write-brief` would have put a rejected gate into use. The command stays in the tool, unused, until it is cut down to read Hattera's readiness answer.
- **Default bot names say the role** (owner's request): each role's own title (Builder, Reviewer, Debugger, QA, Researcher, Designer and so on), and Lead for the lead. The owner can still give their own names at setup. A default another bot already has gets the project's name in front.
- **QA is used.** The tester role is titled QA. The bug fix playbook gains `test-first` (QA writes the failing regression test before the builder fixes) and `verify` (QA checks the fix with a fresh context); the feature playbook gains `verify` (QA checks the whole feature against the spec's done check before delivery). Plan section 8a said this from the start; no playbook used the role and the onboarding interview never offered it. New step field `or: <role> | skip` says who takes a step when a team has no bot for its role, so a team without QA still works. The onboarding skill now names every role with what it adds.

## 3.0.1 (2026-12-24)
- **One Hattera team per project.** `team.md` has a required `Hattera team:` line; `factory.cjs init` writes it (`--team "Name"`, or the project id as a title), and the project check fails without it or when it names the lead's own team. No two projects share a team. New `factory.cjs setup <project id> --catalog <file>` prints the one `propose_team_setup` plan from Hattera's own `list_team_setup` result: it refuses a team that holds a lead bot, declares the team new only when Hattera lacks it, creates the missing bots with their name, title, instructions, default model and that team as `section`, and skips bots already in place. The lead sends it unchanged and no longer writes a plan by hand.
- **A project's bot is known by its Hattera id**, recorded in a new `Bot id` column of `team.md`. `setup` records the id of a bot it finds in the project's own team; a bot elsewhere is never claimed by its name. `factory.cjs adopt <project id> <role>=<bot id> --catalog <file>` records a bot the owner confirms, and `setup` then moves it in. A bot id belongs to one project. Renaming a bot in Hattera no longer makes a second one, and a renamed team is reported instead of rebuilt. `factory.cjs soul <role> --project` now points to `setup`. A `team.md` written by 3.0.0 needs the `Hattera team:` line added.
- **Ready gate: provisional, not accepted, do not install.** The second independent review rejected it (see `rnd/factory-v2-plan.md`, section 16): the per-delegate comparison cannot be made from what `--status` prints, a plain preview asked at low complexity is accepted and shows the wrong price, `risk: high` needs a `risk_reason` the skill does not give, and tier labels with a dot or brackets are refused. It also holds rules that belong in Hattera. It will be cut down to reading Hattera's own readiness answer once that exists; until then nothing is started through the factory. What it does today: new `factory.cjs ready <project id> --catalog <file> --routes <folder>`. No work starts until the owner has seen and said yes to the models and prices the lead and every role would run on, taken from Hattera's own `list_team_setup` and `route_preview` answers: every model offered with the engine's name for it and its price, the lead's default model, and per role the first choice with tier and price for a usual and a high-risk task. That yes is needed for every project's first run and again after any change, whatever the pool looks like; `--accept <code>` takes the code of the report that was shown and keeps the state in `ready.json`. It blocks when the team is not set up, no model is offered, a role cannot be routed, or an answer is over an hour old. One candidate for a role, a checker on the same model as what it checks, an unknown price and a profile without checks are listed as warnings. It names what the factory cannot read (project registration, approval levels, a thread's own model). `ready --status` prints the accepted state so the lead can compare each delegate's route preview against it. The lead delegates nothing until the gate says READY. The onboarding skill no longer tells the lead how to choose a model.
- **Changed skills: `factory-write-brief`** (the gate), and **`factory-onboard-project`.** Changed lead instructions: they carry the pack release (`factory.cjs release`), tell the lead to read skills from the factory folder each time, to delegate by the project bot's id, and never to use `create_bot` for a project's bot. Update an installed lead as INTEGRATE.md, Updating, says.
- Onboarding skill: names the library paths, how to find the project's git command, delivery without a remote, and the default model of a ready engine.

## 3.0.0 (2026-12-24)
- Reworked as a configurable team (factory v2 plan, milestone M1). The package holds one bot, the lead. Every other bot is created per project by the lead after an interview.
- **Names are the owner's.** No instruction file fixes a bot name. Choose the lead's name with `--lead-name` when building the package (or rename it in Hattera). At project setup the lead asks once whether you want your own names or the factory's defaults (`pack/manifest.json`, `factory.cjs names`); `factory.cjs init --names role=Name,...` records them in `team.md`.
- Playbooks per kind of work replace the fixed gates: feature, small change, bug fix, upgrade and hotfix in `shared/playbooks/`. Each step names its role, gate, output and next step, including the way back.
- Eight starter roles in `shared/roles/` and eleven core skills in `skills/`.
- Per-project files (profile, team map, playbooks, roles) live in a private projects home outside this repository.
- One tool, `tools/factory.cjs` (`check`, `init`, `soul`, `home`), validates every format in `docs/formats.md`.
- The 2.x pack, standards, templates and tools moved to `archive/v2/`. Not compatible with 2.x: import the new package as a new team.

## 2.1.1 (2026-12-14)
- Git method per project (readiness blocker 3, item M3). Each project record states `git: {command, checkout}`: `command` is `git` or `pgit`, `checkout` is `worktree` or `clone`. The default is git with a worktree; pgit always means clone, because git worktrees are not used in pgit repos. `factory-memory.cjs register PROJECT PATH [git|pgit] [worktree|clone]` validates and stores it (a `.pgit` folder is detected when no method is given, and a contradicting one is refused); `set-git` records or corrects it, for example for projects registered before 2.1.1. Older stores gain the column on open, and their projects show the detected method until it is recorded.
- New `tools/factory-git.cjs`: validates a method, detects `.pgit`, runs the git command with `cwd` set (never `-C`, `--git-dir` or `--work-tree`, and without an inherited `GIT_DIR`), and prints a slice brief's "Slice checkout" section with the exact commands: `git worktree add`, or `pgit clone <repo>/.pgit <name>` from the slices folder, then `pgit checkout -b <branch> <base>`.
- The slice brief has a required "Slice checkout" section, and the brief gate checks it: both values, valid together, and commands that match them. A brief written for 2.1.0 needs this section added before it passes.
- `factory-gates.cjs check` runs the project's git command (declared with `--git` or `evidence.git`, else detected), so it works on a `.pgit` repo and on a clone checkout. A declared method that contradicts the folder fails `artifacts_exist`. It also no longer cuts the first character off the first dirty file name in its "not clean" finding.
- `factory-worktrees.cjs` (the janitor) handles clone checkouts: with `--slices <folder>` it lists the repo's clones in that folder and classifies them like worktrees (remove, stale, keep), deciding "merged" in the repo. For a clone, unpushed commits on any local branch and a stash keep it, and it is checked again right before its folder is deleted. Dry run by default, no force, safe branch delete only. A pgit or clone project needs `--slices`. Plain git worktree behaviour is unchanged.
- `gates-and-handoffs.md` describes the git method and says "slice checkout (worktree or clone, per the project's git method)" with the pgit commands; the builder and verifier prompts follow the brief's git command and never pass a git-dir flag; the leads put the slice checkout in every brief. `evidence.json` gains a `git` field.
- Tests use a fake `pgit` on PATH (`tools/test-support-pgit.cjs`) that behaves like the wrapper, so they run where pgit is not installed (POSIX shell needed).

## 2.1.0 (2026-12-08)
- The builder and verifier prompts load standards on trigger, like the lead since 2.0.0 (Hattera v2 status item B6). They no longer read `gates-and-handoffs.md`, `design-and-e2e.md` or `project-understanding.md` at session start. Each prompt ends with a "Read on trigger" list that names the action: before writing evidence.json, handing off, classifying a failed check, asking the mentor or leaving a worktree (builder); before running the gate checks or re-checking after a merge (verifier); before a UI slice or a journey; on first contact with a repository.
- No gate changes. The verifier still names artifacts_exist, diff_matches_claims and tests_pass in its role text, and `gates-and-handoffs.md` stays one trigger away for every builder and verifier.
- Always-loaded bytes (prompt plus the standards it read up front): factory builder 18,025 to 2,059; factory verifier 23,812 to 1,639; project builder 11,753 to 2,404; project verifier 17,336 to 1,750. The prompt files alone grow by 185 to 291 bytes for the trigger lists.
- The `factory-design-to-delivery` skill no longer says to read `gates-and-handoffs.md` first; it points at the trigger list in the bot's own instructions.
- The boundary test checks the four worker prompts: a trigger index whose files exist, no standard named before it, and `gates-and-handoffs.md` named once.
- Compatible with 2.0.0. Re-import the pack or re-render the builder and verifier instructions (project bots too) to pick it up.

## 2.0.0 (2026-12-07)
- The lead's prompt is rewritten to its role (Hattera v2 phase 1, slice P1-24): purpose, never implements, plan and slice, delegate with tiers, re-split before escalating, write reasons. `hattera/agents/lead.md` goes from 5,298 to under 3 KB and ends with a trigger index, one line per standard, saying when to read which file. No standard is required reading at session start.
- The lead orchestrates on a strong model and workers run mid-tier; the brief carries the files and interfaces, the done check and what is out of scope. A failed run comes back to the lead to rewrite or split the brief before any move up a tier.
- `delegate` and `route_preview` are written with their exact argument shapes in both leads and in `dynamic-execution.md`, which also gains the tier defaults and the brief rule.
- The project lead template (`hattera/project/lead.md`) follows the same structure and trigger index. Project team setup and re-rendering moved from the lead's prompt to `project-isolation.md`; worktree cleanup and the merge queue stay in `gates-and-handoffs.md`.
- The team brief is shorter. The boundary test checks the lead's size, the trigger index and the tool shapes.
- Breaking for bots set up from 1.x: re-import the pack or re-render the lead's instructions. Needs a Hattera build with the `delegate` and `route_preview` tools.

## 1.5.0 (2026-12-07)
- Routing is native to Hattera (Hattera v2 phase 1, slice P1-23). The lead calls `route_preview`, then `delegate`, and writes a reason for any choice other than the top candidate (always for premium). Hattera ranks, records the route and the model that actually ran, and returns the worker's `submit_result`.
- Removed the routing protocol from every bot instruction and standard: capability and provider snapshots, route-identities attestation, `snapshot`, `audit`, `route`, `check`, `model-record`, allowlists and routing receipts. `dynamic-execution.md` is now a short note on native routing, failure classes and re-splitting.
- Removed from the pack every tool that read Hattera's data folder directly: the router, project sync, provider snapshots, OpenCode discovery and slice receipts, plus `route-defaults.json` and the route policy example. They and their tests are kept as specs under `archive/tools/` and `archive/templates/`, and are not run.
- Project sync is gone: the lead creates and updates project bots from `hattera/project/<role>.md` through native setup approval.
- The historical feature records (`provider-snapshot`, `gstack-adoptions`) and the 2026-11-10 trial review moved to `archive/`, because they point at Hattera data paths.
- `npm test` runs every `tools/*.test.cjs`, including a new boundary test: no tool reads a Hattera data folder, no bot content names the routing protocol, and the package builds.
- Needs a Hattera build with the `delegate` and `route_preview` tools. Import it only after that build is live.

## 1.4.0 (preparation)
- Schema-2 snapshots separate owner authorization, provider evidence, project decisions and dispatch permission.
- Worker-first for every work kind; premium needs documented task need and exact owner approval. Unknowns stay held, without timeout or cost fallback permission.
- Project route/check/audit preserve source freshness, historical proof and planned versus acknowledged actual identity.
- Local captures and source references are attestations, not authenticated account entitlement; unknown cost/effort stays unknown.
- Role/render preparation only: combined S6 integration and independent checks remain required. No publishing or live bot sync applied.

## 1.3.0 (2026-11-12)
- Policy-only work-kind tiers intersect owner-authorized catalog supply, with explicit empty-tier fallback and configurable observed scoring.
- Dated OpenCode discovery, explicit free-only response probes and user preference gate.
- Ask initially and when chosen models retire or new options appear; never auto-select.
- Role renders describe the choice protocol; no live bot settings applied.
- Per-slice receipts separate planned and reported execution, nullable usage, handoff/mentor counters, classified escalation and terminal outcomes. Automatic provider/usage correlation remains unwired.

## 1.2.0 (2026-11-11)
- Mentor/worker slice briefs, bounded mentor questions and evidence-based escalation.
- Owner-editable work-kind tier policy example; no fixed model identities.
- Sync role renders keep rooms concise. This release does not apply changes to live bots.

## 1.1.0 (2026-11-10)
- Project sync (`tools/factory-sync.cjs`) updates a project's Lead, Builder and Verifier instructions, its room bulletins and its `factory-*` skills to the current factory. It does not touch project memory, project notes or the project's other skills.
- Project bot templates in `hattera/project/` (lead, builder, verifier), each with a marked factory block.
- Backward compatible: projects set up before sync (no markers, no `application/factory` record) are adopted. Their whole old instructions are kept, word for word, as project notes below the new block.
- Worktree janitor (`tools/factory-worktrees.cjs`) and the cleanup rules in gates-and-handoffs.md.

## 1.0.0 (2026-11-09)
- First packaged release: Atlas, Muse, Forge and Verity; the gates-and-handoffs standard; live routing (`factory-route`); gate checks (`factory-gates`); factory memory; and the Hattera package builder.
