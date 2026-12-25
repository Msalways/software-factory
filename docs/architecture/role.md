# A role

A role is a named job in a team, defined once by the organization, that every bot serving it takes on whole.

## What a role carries

| It carries | Meaning |
|---|---|
| A description of the job | What the role is for, what it hands on, what it never does. Given to the bot at the start of every piece of work |
| Skills | The organization's skills for the role, complete, the same for every bot in the role and in every project |
| Project rules | The project's rules and conventions for the role, added by the project |
| What it may change | The places it may write: for example tests only, the specification only, nothing |
| Tools | The tools it has, and no others |
| Connections | The outside systems it may use, and whether it may read or write |
| A browser | Whether it has one, and against which sites |
| Delivery rights | Which branches it may commit to, and anything further the organization allows it |
| Environment rights | Which environments it may act in |
| What it may approve | For a lead: the boundary inside which it approves and outside which a person must |
| Model level and budget | The organization's level and limit for the role, or left to the harness's routing |
| What it is shown | What reaches it at the start of work, and what never does: for a checker, never the maker's conversation |

## How it behaves

1. A bot serves one role. A bot is made with its role for one project's team and keeps it.
2. The role applies whole. A setting on the bot cannot give it more than its role.
3. Nothing unless granted. A role has only what the organization gives it.
4. Two layers. The organization defines the role. A project adds its own rules and may narrow what the role does there. A project that says nothing inherits the organization's role unchanged. Nothing in a project widens a role.
5. Who changes what. The organization's definition: an administrator. A project's rules for maker roles: also the project's lead. A project's rules for the lead itself and for checker roles: an administrator. Every change by a lead is recorded, shown to a person and can be undone.
6. No bot changes its own role, at any approval level.
7. Bots keep no personal memory. What a bot learns leaves it as a proposal or as a project record.
8. A lesson is a proposal. A finding, a defect found after delivery, or a person's feedback can produce a proposed change to a role's skill or to a project's rules. The lead proposes its scope. A project rule for makers the lead may approve; anything for the organization's skill or for a checker needs an administrator. Once approved, every bot in the role has it.
9. A removed right stops at once, even mid-task. A newly granted right applies from the next task.
10. A limit is refused where the work happens.

## Cases

| Case | Rule |
|---|---|
| A worker needs a connection its role lacks, mid-task | The task pauses and says what it needed. If the organization marked that connection as grantable inside projects, the lead may grant it for that task only; otherwise a person decides. The role itself is not changed |
| A project rule contradicts an organization skill | The lead reads both and decides for the work in hand, and the decision is recorded. A conflict involving a rule that binds the lead or a checker goes to a person |
| A project narrows a role until a step can be done by nobody | Allowed, with a warning. Work that reaches that step stops and goes to a person |
| A team leaves a role out | Decided by a person for that team |
| An organization adds its own role | Allowed, for makers and for checkers. Reviews use the checker roles the organization's flow names |

## Works when

- A new project's checker bot has exactly the organization's limits for its role, and nothing was set on the bot.
- No piece of work is ever reviewed by the bot that produced it.
- A connection added to the install is usable by no role until it is granted.
- A project cannot grant what the organization withholds.
- A lead can change a maker's project rule, and is refused on a checker's rule and on any organization setting.
- A bot asked to change its own instructions cannot.
- A bot's next task starts with nothing the previous one wrote for itself.
- Feedback on a finished task leaves a proposal a person can see; nothing changes until it is approved; afterwards another bot in the same role has it.
