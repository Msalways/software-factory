# Integrating the Software Factory into Hattera

The factory has two parts:
- **The repository** (this folder): standards, templates, skills and Node tools. Bots read these files at run time, so a clone has to exist on the computer where the bots work.
- **A Hattera package** built from it: `dist/software-factory.openmaus.json`, in Hattera's own `openmaus.package` v2 format. It adds the four bots, their standing instructions (pointing at your clone) and the `factory-design-to-delivery` skill.

## Requirements
- Hattera on the same computer as the clone, with bots that can run shell commands (git and node) in project workspaces, and with the `delegate` and `route_preview` tools (the routing spine). The factory reads nothing from Hattera's data folder.
- Node 22.6 or later (the memory tool uses `node:sqlite`), and git.
- Optional: the GitHub CLI (`gh`). The slice checkout janitor uses it to detect merged PRs. Set `FACTORY_GH` if `gh` is not on PATH.

## 1. Clone and check
```sh
git clone https://github.com/Msalways/software-factory.git
cd software-factory
npm test          # runs the tool tests; no dependencies to install
```
The clone folder is the **factory root**. Runtime data (`state/`, `artifacts/`, `backups/`) is created there and is git-ignored.

## 2. Build the package
```sh
node tools/build-hattera-package.cjs
# options: --root <factory root>   (default: this clone)
#          --hattera <Hattera source dir>   validates with Hattera's own package parser
#          --souls   also writes dist/souls/<key>.SOUL.md
```
The package is built per computer because the instructions name the factory root. `dist/` is git-ignored.

## 3. Add it to Hattera
**New setup.** In Hattera, import `dist/software-factory.openmaus.json` as a team package. You get:

| Bot | Role | Skill |
|---|---|---|
| Atlas | Lead and team Chief | factory-design-to-delivery |
| Muse | Product Designer | factory-design-to-delivery |
| Forge | Implementation Engineer | factory-design-to-delivery |
| Verity | Verifier | factory-design-to-delivery |

Imported bots start on Ask approval. The package sets **no models**. The Lead delegates each slice with `route_preview` and `delegate`, so Hattera picks and records the model per run (`shared/standards/dynamic-execution.md`); bot defaults only matter in your own chats.

**Bots already exist** (for example from an earlier setup). Don't import a second copy. Run the build with `--souls` and update each existing bot's standing instructions from `dist/souls/<key>.SOUL.md` (lead = Atlas, designer = Muse, builder = Forge, verifier = Verity). You can ask your Chief of Staff to apply them. Add the skill to each bot from `shared/skills/factory-design-to-delivery`.

## 4. Point the factory at a project
Tell Atlas the project path or repository and the outcome you want. Atlas registers the project in factory memory (`tools/factory-memory.cjs`) with its git method (`git` with worktrees by default; a repo with a `.pgit` folder uses `pgit` with clones) and asks Muse for `DESIGN.md` on the first UI work. Each slice then runs through the gates in `shared/standards/gates-and-handoffs.md`.

Recommended: allow these read-mostly commands for the factory bots, so gate checks don't prompt every time:
`node <factory root>/tools/factory-gates.cjs *`, `node <factory root>/tools/factory-git.cjs *` and `node <factory root>/tools/factory-worktrees.cjs list *`.
Keep `factory-worktrees.cjs clean ... --apply` behind approval.

## 5. Keep slice checkouts clean
Each running slice gets its own slice checkout (a worktree, or a clone for pgit and other clone projects), and they add up quickly (full checkout, `node_modules`, build output). The Lead's instructions include the cleanup rules (gates-and-handoffs.md, "Cleanup"). You can also run the janitor yourself:
```sh
node tools/factory-worktrees.cjs list  <repo> --gh            # classify: remove / stale / keep
node tools/factory-worktrees.cjs clean <repo> --gh            # dry run
node tools/factory-worktrees.cjs clean <repo> --gh --apply --delete-branch
node tools/factory-worktrees.cjs list  <repo> --slices <slices folder>   # clone checkouts (pgit repos)
```
- **remove:** merged, clean and pushed. Removed by `--apply`.
- **stale:** pushed and unmerged, but idle for at least 7 days (`--stale-days`). Removed only with `--include-stale`.
- **keep:** uncommitted or unpushed work, or locked. Never removed.

The janitor never force-removes a worktree, checks a clone again right before deleting its folder, and only uses `git branch -d` (or `pgit branch -d`, the safe delete).

## Configuration
| Setting | Default | Purpose |
|---|---|---|
| `FACTORY_GH` | `gh` | GitHub CLI executable used by the slice checkout janitor |

## Updating
```sh
git pull
npm test
node tools/build-hattera-package.cjs --souls
```
Then re-apply `dist/souls/*` to the factory's own bots, as in step 3. The release number is in `hattera/package.json`, and `CHANGELOG.md` lists what changed in each release. Bump the release whenever bot instructions or skills change.

## Project teams
For each project, Atlas creates a project team (a Lead, a Builder and a Verifier, with their own rooms) through native setup approval. Their instructions come from `hattera/project/<role>.md`, with the project id, project path and factory root filled in, and project-specific facts added below. After a factory update Atlas re-renders them the same way and applies the changes through native setup approval. The old `factory-sync` tool, which read Hattera's bots, rooms and skills from its data folder, is retired (1.5.0) and kept only under `archive/tools/`.

## What lives where
| Path | What |
|---|---|
| `hattera/agents/*.md` | Bot standing instructions. `{{FACTORY_ROOT}}` is filled in at build time |
| `hattera/package.json` | Package metadata, team brief, bot list |
| `shared/skills/*` | Skills packaged into Hattera |
| `shared/standards/*`, `shared/templates/*` | What the bots read while working |
| `hattera/project/*.md` | Instructions for project Lead, Builder and Verifier bots |
| `tools/*.cjs` | Gates, brief check, git method, slice checkout janitor, memory, package builder. None reads Hattera's data folder |
| `archive/` | Retired tools, their tests (kept as specs, not run) and historical records |
| `docs/`, `research/` | Rationale, public-repo R&D |
