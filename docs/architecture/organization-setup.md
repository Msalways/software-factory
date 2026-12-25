# What an organization states

The generic factory holds no fixed process. An organization states its own flow, and the harness runs it as a mechanism, not as prose a lead reads. The organization's layer of the setup is data the harness reads, kept where no bot can edit it. It is not kept in this public repository.

## The eleven parts

| # | The organization states | For example |
|---|---|---|
| 1 | The kinds of work | A feature; a bug; a small change |
| 2 | The steps of each kind, in order, and which may run at the same time | Plan, build, review, release |
| 3 | For each step: the role that does it and the skills it uses | Review by a checker role with the organization's review skill |
| 4 | What each step hands on, and to whom | A task with what "done" means for it; a finding with its evidence |
| 5 | Where each step can send work back to, and how many times | Review findings back to the maker, up to a set number of times, then to a person |
| 6 | Where a person must approve, and at what level | Small work approved by the lead, large work by a person, measured from facts such as size or risk |
| 7 | How work is delivered | Which branch a pull request targets; which reviews must pass before it is marked ready; who merges |
| 8 | What each role knows and learns | The skills per role; the project's conventions; how a lesson becomes an approved change to a skill |
| 9 | Tools and connections per role | Read access to the issue tracker for one role; a browser for another |
| 10 | What starts work and its priority | A request to the lead; a schedule; an event from another system |
| 11 | Models and budgets | The model level per role; a limit per task |

## Settings

Each is the organization's choice. Where a default is given, it is the cheaper one.

| Setting | Choices |
|---|---|
| Reviews per task | One review covering both "it does what was asked" and "the code is sound" (default), or separate reviews in an order the organization sets |
| How many pull requests | One for a piece of larger work (default), or one per task |
| How dependent tasks relate | The second waits for the first to be merged (default), or is built on top of it |
| Which roles take part in small work | Maker and one checker (default), or more |
| A test environment | None (default), or one the organization registers |
| Who merges | A person (default), or the organization's own rule |
| Who designs | A person (default), or a design role |
| What happens when an input is missing | The organization's choice, for example wait or ask |

## What cannot be switched off

The fixed rules in [README.md](README.md).

## Deciding the kind and the size

- The lead names the kind of a request and why, and a person can change it.
- Size is measured by the harness from facts the organization sets, not from the makers' own judgement alone.
