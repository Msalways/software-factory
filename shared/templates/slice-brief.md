# Slice brief

## Goal
<One concrete outcome and the behavior that changes.>

## Project and revision
<Exact authorized repository path, slice checkout path, baseline SHA, branch, and worker thread.>

## Slice checkout
<The project's git method from its project record, and the exact commands that create this
slice's checkout (a worktree or a clone, per that method). Paste the output of:
node <factory>/tools/factory-git.cjs checkout <repo> <slice checkout path> <branch> <baseline SHA>
It reads, for example:
Git command: pgit
Checkout: clone
Commands:
cd <slices folder> && pgit clone <repo>/.pgit <slice name>
cd <slices folder>/<slice name> && pgit checkout -b <branch> <baseline SHA>
For a plain git project it is "Git command: git", "Checkout: worktree" and one
"cd <repo> && git worktree add -b <branch> <slice checkout path> <baseline SHA>" line.
Run every git step with this command, from the folder named; never pass -C, --git-dir or --work-tree.>

## Mentor and worker route
<Mentor thread/bot identity; the slice profile (complexity, needs, budget class) given to `route_preview`; the bot or role, tier or selection passed to `delegate`, and the reason when it is not the top candidate (always for premium).
Hattera records the route, the requested model and the model that actually ran on the run; cite the run id, never a bot default.
List held questions. Two failures justify asking for guidance only; timeout grants nothing. No fixed model identities.>

## Expected change surface
<Exact files/directories expected to change and why each is needed.>

## Files and interfaces
<Exact paths and existing/new interfaces, including function signatures, types,
inputs/outputs, callers and invariants. Enough detail to implement without room history.>

## Files not to touch
<Explicit exclusions: other active slice checkouts, project memory, owner configuration,
unrelated source and live data. Add project-specific excluded files.>

## Constraints
<Compatibility, permissions, dependencies, concurrency/recovery, performance and
visual constraints. State missing facts rather than guessing.>

## Example patterns
<Copy 1-2 short concrete patterns from this codebase, each with its exact path:line
and an explanation of how to reuse it. Include the copied code in fenced blocks.>

## Acceptance commands
<Exact commands, execution directory and expected result for each. State expected
pass counts or concrete assertions and evidence paths. Include failure/recovery checks.>

## Stuck protocol
Ask the mentor in this worker thread with what was tried, the exact failing output,
and one specific question. The mentor returns guidance, not an implementation takeover.
Escalate after the same check fails twice; record both attempts and the escalation
reason. If the brief is proven wrong, show that evidence and request a corrected brief.
Never change permissions, owner configuration or model authorization to get unstuck.

## Context and reporting
The Lead writes this filled brief into the project before dispatch. The worker owns
its thread and slice checkout and sends deltas on resume. Rooms carry status, decisions and
blockers only. Detailed work and mentor questions stay in the owning threads.
Run the brief gate before dispatch: node <factory>/tools/factory-gates.cjs brief <file>.
