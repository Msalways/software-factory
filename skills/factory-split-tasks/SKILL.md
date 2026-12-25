---
name: factory-split-tasks
description: Split an agreed feature into the fewest thin tasks, with order, done checks and what may run in parallel. Use in the plan step once the spec is settled, or when a worker returns too_big.
---
# Split into tasks

For the lead. Every split costs a brief, a run, a review and a merge, so split only when it pays.

## First: should it be split at all?
Default to ONE worker for the whole piece. If one worker run can finish it, make one task and stop here. Split only when:
- it is too large for one run to understand, build and check;
- a part needs a different role; or
- parts are truly independent and running them together saves real time.

Never split by file count, or into "backend" and "frontend" halves that prove nothing alone.

## Steps
1. **Cut thin vertical tasks.** Each one delivers something that can be checked by itself, through every layer it needs. Shared groundwork may be its own task when others depend on it; name them.
2. **Give each task:**
   - a short title and the outcome;
   - the spec lines it covers;
   - the files or modules it owns;
   - a **done check**: the test, command or visible behaviour that proves it;
   - **blocked by**: the tasks that must land first, or none;
   - whether it runs alone or must stop for the owner.
3. **Order by "blocked by".** Put the riskiest unknown early. Check that there is no circle.
4. **Mark what can run in parallel.** Only tasks with disjoint files and no shared interface still being changed. Refactors, data migrations and shared configuration run one after another. When in doubt, use sequence.
5. **Respect the cap:** at most 3 writer tasks at once per feature, or the profile's lower limit. If you need many more than 3 writer tasks in total, the feature is probably two features: say so. Readers (review, research, diagnosis) do not count.
6. **Check coverage.** Every "must have" line belongs to exactly one task. Plan how the whole is checked after the last merge.
7. **Post the list** in the overview thread and follow the gate. With `ask`, wait for a yes.
8. **Open the threads.** Use `create_room_thread` with kind `task`, a `title` and a `card` (`brief`, `done_check`, `open_questions`). At most 4 a turn and 12 open in a room, so open only what is ready to start.

## When a task comes back too_big
1. Read its `proposed_split` as advice, not as a decision.
2. Keep the work that is finished and committed.
3. Cut the rest along the line where it got stuck. Give each new task its own done check and brief.
4. If the same task comes back a second time, the spec is unclear. Fix that, or ask the owner.

## Rules
- One writer per task, always.
- Do not do a stuck task yourself. Split it, sharpen the brief, or ask.
