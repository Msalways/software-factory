# Dynamic execution: routing is native to Hattera
Updated: 2026-12-07 (release 2.0.0: exact tool shapes and tiers; 1.5.0 made routing native). The schema-2 snapshot, attestation, route, check, audit and receipt protocol of 1.4.0 is retired; its tools and contract are kept as specs under `archive/`.

## Choosing a model
Hattera owns the model pool, the tiers per role, the ranking, quota headroom and the record of every run. The factory keeps no routing state and no routing tools.
- Call `route_preview(role | bot_id, profile: {tier, high_risk})`. It returns the ranked candidates by tier, cost basis, capability and headroom. Never put a model name in a profile.
- Call `delegate(bot_id | role, title, brief, selection?, tier?, effort?, high_risk?, reason?)`; `selection` is the candidate id from the preview. A tier always needs a role. Each run gets a fresh session frozen on its model.
- Tiers: the lead and planning run strong; building, review and other doing roles run mid; mechanical work (formatting, renames, summaries, log reduction) runs cheap. Set `high_risk` for auth, money, migrations and concurrency.
- The brief carries the intelligence, so a mid-tier worker can finish: goal, the files and interfaces involved, the done check (acceptance commands), and what is out of scope.
- Take the top candidate. Any other choice needs a one-line `reason`; a pick above the role's tier, premium included, needs a reason tied to the task (complexity, risk or a failed attempt) and why the cheaper candidates do not fit.
- Hattera records the route, the requested model and the model that actually ran. The worker finishes with `submit_result`. Take execution facts from that record, never from a bot default.
- Spread parallel slices across engines and accounts, and keep the verifier on a different engine from the builder where the pool allows. Never hardcode a model or assume one is free.

## Failures and re-splitting
Classify every failure before acting: transient, limit, broken route, too big, spec problem, repeated (gates-and-handoffs.md). Hattera retries quota and sign-in failures of a worker run on another account or model, scoped to that run. A run that comes back `failed` or `too_big` goes to the lead, who rewrites or re-splits the brief (using any proposed split) before escalating; only a run that fails again with a good brief moves up a tier, with a reason saying why a better brief is not enough. A spec problem goes back to the spec, not to a stronger model. The same check failing twice, or a proven wrong brief, justifies asking for guidance; it never grants premium on its own.

## Context
Near about 70% of the context window compact; near about 90% stop cleanly and write a continuation packet (goal, verified progress, diff summary, remaining steps, risks), and the lead delegates the rest as a new run.

Rooms carry status, decisions and blockers; detailed guidance stays in the owning run's thread.
