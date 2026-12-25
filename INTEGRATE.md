# Using the Software Factory in Hattera

## Requirements
- Hattera on the same computer as this clone, with the routing and task thread features on.
- Node 22.6 or later, and git.

## 1. Check and build
```sh
npm test
node tools/build-hattera-package.cjs --team-name "<Project team>" [--lead-name "<name>"] [--projects-home <dir>] [--hattera <Hattera source dir>]
```
- `--team-name` is the project's team. There is one lead per project, inside the project's team: importing creates that team with the lead as its Chief. `--project <project id>` names the team after the project id instead. For a second project, build and import a second package with its own team name.
- `--lead-name` is what the lead bot is called. Leave it out and the lead gets the factory's default name; you can rename it in Hattera at any time, because its instructions hold no name.
- `--projects-home` is where each project's private files go. Default: `factory-projects` next to this clone. To use another folder later, set `FACTORY_PROJECTS_HOME` for the bots too.
- `--hattera` validates the file with Hattera's own package parser.

The package is built per computer, because the lead's instructions name this clone's path. `dist/` is git-ignored.

## 2. Import it
In Hattera, import `dist/software-factory.openmaus.json` as a team. You get the project's team with one bot in it, the lead, starting on Ask approval. The workers join the same team in step 3. Then, in Hattera:
1. **Make the lead the team's Chief of Staff** if the import did not. It needs that to propose bots and create rooms.
2. **Bind the lead to the `lead` role** (the import suggests it). Task threads need it.
3. **Switch on the lead's skills** after reading them. Skills from a file arrive switched off. The lead can also read them from this clone.
4. **Let the lead read this clone and the projects home.** It reads its skills, playbooks and each project's files there, and runs `node tools/factory.cjs`.

## 3. Set up a project
Tell the lead the project's path and what you want. It will:
1. scan the repository and ask a few questions;
2. ask once whether you want your own names for the bots or the factory's defaults;
3. write the project home and show you the playbooks;
4. propose the team once. You approve it.

Two things only you can do afterwards, and the lead will list them: bind each new bot to its role, and enter and try the project's check commands on its project page.

## 4. Work
Send the lead a request. Small work becomes a thread in the project's Fixes room; a feature gets its own room with one thread per task.

## Updating
```sh
git pull && npm test
node tools/build-hattera-package.cjs --lead-name "<name>"
```
Then, in Hattera, for each project's lead, replace the lead's standing instructions with the new ones from the package (`agents[0].soul`), and replace the text of every skill the release note names as changed; switch on any new skill. The lead's instructions carry the pack release, and the lead compares it with `node tools/factory.cjs release` before any setup, so a lead that was not updated says so instead of working from old instructions. The lead reads each skill from this folder at the moment it needs it, so the folder's copy is the one that counts. Project homes are yours and are never overwritten; compare them with `shared/` when a release note says a playbook or role changed. Release notes: `CHANGELOG.md`.
