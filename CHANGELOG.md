# Changelog

Factory releases. The release number is `hattera/package.json` `release`.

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
