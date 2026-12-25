# Architecture of the software factory

Status: a design. It describes the target and says nothing about what any harness does today. The pack in this repository (`pack/`, `shared/`, `skills/`, `tools/`) predates this design and is due to be rewritten to it.

This folder holds only the generic design. An organization's own flow, rules and skills are not kept in this public repository.

Words used here: "a person" is someone the organization gives the authority to decide; "an administrator" is a person who may change the organization's setup.

## What it is for

Three requirements, which pull against each other:

1. **Independent checking.** An agent that holds its own history defends its work and misses its own defects. Work is checked by an agent that has none of the maker's context and whose job is to disprove.
2. **Role clarity.** A team shaped like a real development and test team, each bot with one clear role.
3. **Low token use.** Every hand-off between roles costs tokens, so a hand-off is spent only where it buys independence or a decision a person wants to see.

## Four layers

| Layer | Holds | Set by |
|---|---|---|
| The harness | Runs, model routing, work copies, checks, reviews, loop bounds, approvals, cost | The harness |
| The factory (generic) | Roles as slots, the mechanisms that carry any flow, the fixed rules | This repository |
| The organization's setup | Which roles exist, each role's skills, tools and limits, the kinds of work and their steps, how work is delivered, approval levels, bounds | The organization |
| The project | The repository, its check commands, its own rules | The person responsible for the project |

Two rules between the layers:

- When the factory needs something the harness does not give, that is work for the harness. The factory does not cover it with a rule of its own.
- A sentence in a bot's instructions is not a control. A room, a thread, a goal, a review or a limit is a real function of the harness, or it does not count.

## Fixed rules

True whatever an organization's flow is:

1. A checker never works in the maker's context, is never the bot that did the work, and runs on another model.
2. What "done" means is written before the build.
3. Work cannot change the checks that judge it.
4. Every return to an earlier step has a bound that the harness keeps.
5. Cost is visible per task.
6. Each role's limits are known to the harness, not only written in a prompt.
7. The maker's side cannot overrule a checker.

Everything else is the organization's choice: see [organization-setup.md](organization-setup.md).

## The team

- An organization-level bot proposes each project's team for a person's approval and oversees the projects. It does none of a project's work.
- Each project has its own team with its own lead inside it.
- One role per bot, fixed for that project's team. See [role.md](role.md).
- Roles are makers or checkers. An organization may add roles of its own.

## How work is carried

- A piece of larger work lives in a room with a goal; each task is a thread in that room.
- The harness holds which step each task is on and advances it when the step's result arrives. The lead is woken for a decision, not for every hand-off.
- Work passes between roles as files and pointers, never as a conversation. A checker is given the task and the change, not the maker's account of it.
- Reviews leave their trace on the pull request: the harness opens a draft for the checked commit, checkers comment on it, the maker answers and resolves each comment, and it is marked ready only when the reviews the organization requires have passed.
- Who merges is the organization's rule. By default a person does.

## What the harness must provide

See [harness-needs.md](harness-needs.md).

## What is not designed yet

The forward path is designed: work going from a request to a pull request that is ready, including the ordinary return of review findings to the maker. Other paths that go back to an earlier step are not designed yet.
