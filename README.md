# Software Factory

> **Note.** The design this project is moving to is in [docs/architecture](docs/architecture/README.md). The pack described below predates it and is due to be rewritten.

A configurable dev team for [Hattera](https://github.com/Msalways/hattera). You get one lead bot per project, inside the project's own team. It scans the repository, asks how you work, and sets up the roles the project needs. You can name every bot yourself, or take the factory's default names.

Hattera does the running: it routes models, creates workspaces, runs the checks and keeps the records. This repository holds content only: roles, playbooks, skills and one helper tool.

## How it works
1. **Onboard a project.** The lead scans the repository and interviews you by example ("walk me through the last feature you shipped"). It writes the project's profile, playbooks and roles, asks whether you want your own bot names or the defaults, and proposes the team once for your approval.
2. **Each request is classified** into a playbook, and the lead says which in one line. You can overrule it.
3. **The playbook runs step by step.** Each step names a role, a checkpoint (ask, tell or skip), its output and what comes next, including the way back when a check or review fails.
4. **One worker per task** by default, with a clean-context review. Fixes go back to the same worker.
5. **You get a result card:** assumptions first, then what changed, the check state and the pull request. The factory never merges or deploys.

## What is in the box
| Folder | Holds |
|---|---|
| `pack/` | The lead's instructions and the package manifest |
| `shared/playbooks/` | feature, small-change, bugfix, upgrade, hotfix |
| `shared/roles/` | builder, reviewer, debugger, tester, researcher, designer, docs, devops |
| `skills/` | Eleven core skills, one per step of the work |
| `shared/templates/` | The project profile and team map |
| `tools/factory.cjs` | `check`, `init`, `setup`, `ready`, `names`, `release`, `home`. No dependencies |
| `docs/formats.md` | The format of every file above |
| `archive/` | The 1.x and 2.x pack, kept for reference |

A project's own files (profile, team map, its copies of playbooks and roles) live in a private **projects home** outside this repository: the folder in `FACTORY_PROJECTS_HOME`, or `factory-projects` next to this clone.

## Start
See [INTEGRATE.md](INTEGRATE.md). In short:
```sh
npm test
node tools/build-hattera-package.cjs --team-name "<Project team>" --lead-name "<the name you want>"
```
Then import `dist/software-factory.openmaus.json` in Hattera and tell the lead which project to set up. Import one package per project, each with its own team name.

## Make it yours
Tell the lead what to change ("skip design, we have no designer", "show me the fix plan before you build"). It edits the project's files and runs `factory.cjs check`. You can also edit them by hand; the formats are in `docs/formats.md`.
