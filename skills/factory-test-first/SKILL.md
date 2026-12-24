---
name: factory-test-first
description: Write a failing test before the code that makes it pass. Use when the playbook or brief asks for tests first, and for every bug fix, where the regression test must fail for the right reason before the fix.
---
# Test first

For the tester or the builder.

## Steps
1. **Take the behaviour from the brief.** Turn each line of the `done_check` into one sentence: "given this, when that, then this result".
2. **Find the right place.** Use the project's test tools, folders and style. Test through the interface real callers use.
3. **Write one test.** Start with the case that proves the main outcome.
4. **Run it and watch it fail.** Use `run_checks` with `kinds: ["test"]` and a `filter` for the test's name or path.
5. **Read the failure.** It must fail because the behaviour is missing or wrong. A typo, a bad import, a missing fixture or a broken setup is not a valid failure. Fix the test and run it again.
6. **Make it pass** with the smallest change, if you are the builder. A tester stops here and hands over.
7. **Repeat** for the edges that matter: empty, limit, wrong input, no permission, failure of something it depends on. Then tidy the code while the tests stay green.
8. **Run the full checks** once at the end.

## For a bug
- The test reproduces the reported symptom through the same path, not a nearby one.
- Its failure must match the root cause in the bug note. If it passes before the fix, or fails for another reason, the cause or the test is wrong. Stop and report that.
- Keep the failure message. Report it as "failed before", next to "passes after".
- If the bug cannot be reproduced in a test, say why and what was checked instead. Never pretend.

## What a good test looks like
- It asserts what a user or caller can see: results, stored state, messages, errors.
- It does not assert private functions, call order or copied internals. A rewrite that keeps the behaviour should keep the test green.
- Expected values come from the brief or are worked out by hand, not copied from the output.
- It replaces only what is slow or outside the project. It never replaces the thing under test.
- It gives the same result every time: no real clock, network, random data or fixed waits.
- Its name says the behaviour.

## Handing over
- **Tester:** change test files only and commit them. Hattera refuses `done` while tests fail, so report a deliberately failing test as `partial`, and start the summary with "Failing test ready, fix not started". Give the test's name, its path and the failure line. The builder goes on in the same workspace.
- **Builder:** report the failure before and the pass after in `summary`.
- Never weaken a test to make it pass. If a test from the brief looks wrong, ask.
