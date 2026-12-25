# What the harness must provide

A design. It describes the target and says nothing about what any harness does today.

Needs stated as outcomes, for the forward path: work going from a request to a pull request that is ready, including the ordinary return of review findings to the maker. Each is a general mechanism an organization configures. How each is built is the harness's to decide.

## The team and its roles

1. A role an organization defines once, that carries what [role.md](role.md) lists; every bot serving it takes it on whole.
2. Roles an organization adds, each marked as a maker or a checker.
3. One role per bot; a checker is never the bot that did the work, and is on another model.
4. A whole project team (bots, each with its role) proposed for one approval by a person.
5. The organization's layer of the setup is held where no bot can edit it.

## The flow as data

6. An organization states its kinds of work and, for each, the steps in order: the role, the skill, what is handed on, who approves, where it may go next.
7. The harness holds which step each piece of work is on and advances it when the step's result arrives; the lead is woken for a decision only.
8. A request gets its kind from the lead with the reason, shown to a person.
9. Size is measured from facts the organization sets.

## Rooms, goals and threads

10. A room for a piece of larger work can be opened by the project's lead, with a goal that survives a restart and ends on stated evidence.
11. Work can be started in a thread by the lead or the goal.
12. A task stores what it depends on, the files it owns, what "done" means for it, its step, its counts, its branch and the pull request it belongs to.
13. Independent tasks run at the same time, never two on the same files; a dependent task starts when the organization's rule says its parent is far enough along.
14. The room shows every task's state, and the lead learns across threads when tasks finish.

## Questions and approvals

15. A role can put a batch of questions to a person once, each with a recommendation, and wait.
16. An approval that holds work: nothing downstream starts until it is given.
17. Who approves follows the level the organization sets.
18. A lead's authority is a stated boundary.
19. A write to an outside system that the organization marks so happens only after a person approves it.

## Work copies and checks

20. A task's work copy starts from a named base.
21. A task's change, review and checks are measured from that base, so a task built on another shows only its own change.
22. Every kind of check the project registers gates "done", run by the harness, with a baseline taken before the work.
23. Work cannot change the checks that judge it.
24. Reviewed tasks can be combined and checked as a whole before delivery.

## Pull requests

25. The harness opens a draft pull request for the checked commit, to the base the organization's rule gives.
26. A checker posts its findings as line comments on that draft; the maker answers and resolves each; the record stays on the pull request.
27. The harness marks it ready when the organization's conditions are met, with a description of what was built, the test results and the review outcomes.
28. A bot merges or pushes only as far as its role is granted.
29. A finding that must not be made public goes to a person privately, blocks the pull request from being marked ready, and leaves on it only that a private finding is open.

## Reviews and testing

30. The reviews a step requires are the organization's: which checker roles, in what order, each fresh.
31. A review runs whenever the flow says so.
32. A checker is given what the organization states: by default the task and the change, not the maker's account.
33. Findings go back to the bot that did the task, with its context; the review that raised them reviews again.
34. A disputed finding is judged again once by its checker, then goes to a person; the lead cannot overrule a checker.
35. A checker's result can be stored as a verdict per point of what "done" means.
36. An investigation's report is stored as its own result, with its outcome and evidence.

## Test environment

37. A project can have a test environment the organization registers: how a given commit is deployed to it and how to reach it.
38. The lead asks; the harness runs that deploy for the combined work and records which commit is deployed.
39. A checker's browser can be limited to that environment.

## Limits, cost and lessons

40. Counts the harness keeps and bounds the organization sets; at a bound the work goes up a stated chain.
41. Cost per task and per piece of larger work, shown before and after.
42. Each role's turns carry only that role's tools.
43. A second model, known to be another one, for checkers.
44. A lesson is stored as a proposed change with its proposed scope, and applies only when the stated approver accepts it.

## A first proof

One small change taken through a lead, a maker and the reviews the organization requires, as comments on a draft pull request, then marked ready. It exercises items 1 to 3, 11, 12, 22, 23, 25 to 34, 40, 41 and 43, and no goal, no task built on another and no test environment.
