// Pack 3.0: the formats parse, the library is consistent, names are the owner's, and nothing private
// or Hattera-internal is in the repository.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const factory = require('./factory.cjs');
const {build} = require('./build-hattera-package.cjs');

const REPO = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(f, 'utf8');
function files(dir, keep) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, {withFileTypes: true})) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...files(p, keep)); else if (keep(p)) out.push(p);
  }
  return out;
}
// Everything a bot reads.
const CONTENT = ['pack', 'shared', 'skills'].flatMap(d => files(path.join(REPO, d), f => /\.(md|json)$/.test(f)));
const hits = re => CONTENT.flatMap(f => read(f).split('\n').map((l, i) => re.test(l) ? `${path.relative(REPO, f)}:${i + 1}: ${l.trim().slice(0, 100)}` : null).filter(Boolean));
const tmpHome = () => ({FACTORY_PROJECTS_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'factory-home-'))});

test('the shared library is valid', () => {
  const lib = factory.checkLibrary();
  assert.deepEqual(lib.errors, []);
  for (const r of ['builder', 'reviewer', 'debugger', 'tester', 'researcher', 'designer', 'docs', 'devops']) assert.ok(lib.roles[r], `role ${r}`);
  for (const p of ['feature', 'small-change', 'bugfix', 'upgrade', 'hotfix']) assert.ok(lib.playbooks[p], `playbook ${p}`);
  assert.equal(lib.skills.length, 11);
});

test('no bot content fixes a bot name, a model or a tracker', () => {
  // The names the old pack hardcoded, as whole words ("Severity" is fine).
  const names = Object.values(factory.DEFAULT_NAMES);
  assert.equal(new Set(names).size, names.length, 'default names are distinct');
  assert.deepEqual(hits(new RegExp(`\\b(${names.join('|')})\\b`)).filter(h => !h.startsWith('pack/manifest.json')), [], 'a default name appears outside the manifest');
  assert.deepEqual(hits(/\b(claude|gpt|codex|opus|sonnet|haiku|gemini|anthropic|openai|opencode)\b/i), []);
  assert.deepEqual(hits(/\b(linear|jira|github|gitlab)\b/i).filter(h => !h.startsWith('pack/manifest.json')), []);
  assert.deepEqual(hits(/[\u2013\u2014]/), []);
});

test('the lead is named by whoever builds the package, and its instructions hold no name', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-root-'));
  const named = build({root, leadName: '  Nila  ', teamName: 'Orbit Crew'});
  assert.deepEqual(named.package.agents.map(a => a.name), ['Nila']);
  assert.equal(named.package.team.name, 'Orbit Crew');
  assert.ok(!named.package.agents[0].soul.includes('Nila'), 'the name is not written into the instructions');
  const plain = build({root});
  const manifest = JSON.parse(read(path.join(REPO, 'pack/manifest.json')));
  assert.equal(plain.package.agents[0].name, manifest.defaults.names.lead);
  assert.ok(!plain.package.agents[0].soul.includes(manifest.defaults.names.lead), 'the default name is not written into the instructions either');
  assert.match(plain.package.agents[0].soul, /your own names for the bots, or the factory's defaults/);
  assert.throws(() => build({root, leadName: '   '}), /empty/);
});

test('the package holds one bot, the lead, with rendered paths and every skill', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-root-'));
  const doc = build({root, projectsHome: path.join(root, 'homes')});
  assert.equal(doc.format, 'openmaus.package');
  assert.equal(doc.package.agents.length, 1);
  const lead = doc.package.agents[0];
  assert.equal(lead.role, 'lead'); assert.equal(doc.package.team.leader, lead.key);
  assert.doesNotMatch(lead.soul + doc.package.team.brief, /\{\{\w+\}\}/);
  assert.ok(lead.soul.includes(root.replace(/\\/g, '/')) && lead.soul.includes('/homes'));
  assert.equal(doc.package.skills.entries.length, 11);
  const manifest = JSON.parse(read(path.join(REPO, 'pack/manifest.json')));
  assert.match(read(path.join(REPO, 'CHANGELOG.md')), new RegExp(`^## ${manifest.release.replace(/\./g, '\\.')} `, 'm'));
});

test('every file and tool the lead is told to read exists', () => {
  const lead = read(path.join(REPO, 'pack/lead.md'));
  const named = [...lead.matchAll(/`((?:skills|docs|tools)\/[^`\s]+)`/g)].map(m => m[1]);
  assert.ok(named.length >= 7);
  for (const p of named) assert.ok(fs.existsSync(path.join(REPO, p)), `${p} is named in pack/lead.md but missing`);
  assert.ok(Buffer.byteLength(lead) < 4096, 'the lead prompt stays under 4 KB');
});

test('a project uses the owner\'s names and falls back to the defaults', () => {
  const env = tmpHome();
  const made = factory.init('demo', {repo: '/srv/demo', roles: 'builder,reviewer', names: 'builder=Kavi Two'}, env);
  assert.deepEqual(made.team, ['lead', 'builder', 'reviewer']);
  assert.deepEqual(made.names, {lead: factory.DEFAULT_NAMES.lead, builder: 'Kavi Two', reviewer: factory.DEFAULT_NAMES.reviewer});
  assert.throws(() => factory.init('other', {repo: '/x', names: 'tester=Zed'}, env), /not in this team/);
  const profile = path.join(made.home, 'profile.md'), team = path.join(made.home, 'team.md');
  assert.ok(factory.checkProject('demo', env).errors.some(e => /still has a placeholder/.test(e)));
  fs.writeFileSync(profile, read(profile).split('\n').filter(l => !/<[^<>]{2,}>/.test(l) || /^Repo:/.test(l)).join('\n').replace(/^Repo:.*$/m, 'Repo: /srv/demo   Default branch: main   Confidential: no').replace('## Checks\n', '## Checks\n- tests: make test\n'));
  assert.deepEqual(factory.checkProject('demo', env).errors, []);
  assert.match(read(team), /\| builder \| Kavi Two \|/);
  const saved = read(team);
  fs.writeFileSync(team, saved.replace('Kavi Two', factory.DEFAULT_NAMES.lead.toLowerCase()));
  assert.ok(factory.checkProject('demo', env).errors.some(e => /used for two bots/.test(e)));
  fs.writeFileSync(team, saved.replace('Kavi Two', '<name>'));
  assert.ok(factory.checkProject('demo', env).errors.some(e => /has no name yet/.test(e)));
  assert.throws(() => factory.init('demo', {repo: '/srv/demo'}, env), /already has a profile/);
});

test('a project check catches a missing role, an on rule without its playbook, and a missing script', () => {
  const env = tmpHome();
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-repo-'));
  fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({scripts: {test: 'node --test'}}));
  const made = factory.init('shop', {repo, playbooks: 'bugfix', roles: 'builder'}, env);
  const profile = path.join(made.home, 'profile.md');
  fs.writeFileSync(profile, read(profile).split('\n').filter(l => !/<[^<>]{2,}>/.test(l)).join('\n')
    .replace('## Checks\n', '## Checks\n- tests: npm test\n- lint: npm run lint\n').replace('| on: no', '| on: yes'));
  const errors = factory.checkProject('shop', env).errors.join('\n');
  assert.match(errors, /step "review" needs role "reviewer", which is not in the profile's Team/);
  assert.match(errors, /rule "weekly-deps" is on, but playbook "upgrade"/);
  assert.match(errors, /has no "lint" script/);
  assert.doesNotMatch(errors, /"test" script/);
});

test('the playbook parser refuses broken steps', () => {
  const good = read(path.join(REPO, 'shared/playbooks/bugfix.md'));
  assert.deepEqual(factory.parsePlaybook(good).errors, []);
  const parsed = factory.parsePlaybook(good);
  assert.deepEqual(parsed.steps[0].askWhen.length, 1);
  assert.equal(parsed.steps[1].next[1].to, 'understand');
  const bad = t => factory.parsePlaybook(t).errors.join('\n');
  assert.match(bad(good.replace('| next: check; understand when the cause was wrong', '| next: nowhere')), /next names "nowhere"/);
  assert.match(bad(good.replace(/\n\s+\| next: end/, '')), /step "deliver": next is missing/);
  assert.match(bad(good.replace('| run_checks: profile', '| note: x')), /needs exactly one of role or run_checks/);
  assert.match(bad(good.replace('Stop at: pr', 'Stop at: prod')), /Stop at must be one of/);
  assert.match(bad(good.replace('| gate: ask\n', '| gate: maybe\n')), /gate must start with/);
});

test('a role soul stands alone: the role text, its skill files and the project rules', () => {
  const env = tmpHome();
  factory.init('demo', {repo: '/srv/demo'}, env);
  const soul = factory.soul('builder', {project: 'demo'}, env);
  assert.match(soul, /^# Builder/);
  assert.match(soul, /skills\/factory-build-task\/SKILL\.md/);
  assert.match(soul, /Repository: \/srv\/demo/);
  assert.doesNotMatch(soul, /^---/m);
  assert.throws(() => factory.soul('nobody', {}, env), /no role file/);
});

test('nothing private or Hattera-internal is in the repository', () => {
  // Per-project files live in the projects home, never here (plan PM7).
  assert.equal(fs.existsSync(path.join(REPO, 'projects')), false, 'a projects/ folder is tracked in the public repository');
  const tools = files(path.join(REPO, 'tools'), f => f.endsWith('.cjs') && !f.endsWith('.test.cjs'));
  const dataFolder = new RegExp(['open' + 'mausbot', '\\.' + 'hattera\\b', 'home' + 'dir\\s*\\('].join('|'));
  for (const f of tools) assert.doesNotMatch(read(f), dataFolder, `${path.basename(f)} reaches for a home or Hattera data folder`);
  assert.ok(!factory.projectsHome({}).startsWith(REPO + path.sep), 'the default projects home is outside the repository');
});

// A project that passes its check, and a list_team_setup result as Hattera returns it.
function readyProject(env, id, roles, extra = {}) {
  const made = factory.init(id, {repo: '/srv/demo', roles, ...extra}, env);
  const profile = path.join(made.home, 'profile.md');
  fs.writeFileSync(profile, read(profile).split('\n').filter(l => !/<[^<>]{2,}>/.test(l) || /^Repo:/.test(l)).join('\n').replace(/^Repo:.*$/m, 'Repo: /srv/demo   Default branch: main   Confidential: no').replace('## Checks\n', '## Checks\n- tests: make test\n'));
  assert.deepEqual(factory.checkProject(id, env).errors, []);
  return made;
}
const bot = (id, name, section, more = {}) => ({id, name, title: '', section, modelSelection: {instanceId: 'eng-a', model: 'default'}, chiefOfStaff: false, ...more});
const catalogOf = ({teams = ['Factory Home'], bots = [], leadTeam = 'Factory Home', instances} = {}) => ({
  teams, bots: [bot('lead-1', 'Lead', leadTeam, {chiefOfStaff: true}), ...bots],
  instances: instances || [{instanceId: 'eng-b', ready: true, modelsChosen: true, models: {default: 'b-default'}}, {instanceId: 'eng-a', ready: true, modelsChosen: true, models: {default: 'a-default'}}],
});
const NAMES = factory.DEFAULT_NAMES;
const idsIn = (env, id) => Object.fromEntries(factory.checkProject(id, env).team.rows.filter(r => r.botId).map(r => [r.role, r.botId]));
const ops = made => made.plan.operations.map(o => o.action + ':' + (o.key || o.botId));

test('a new project: one plan makes its own team and puts every bot in it', () => {
  const env = tmpHome();
  assert.equal(readyProject(env, 'plot-book', 'builder,reviewer,debugger').hatteraTeam, 'Plot Book');
  const made = factory.setupPlan('plot-book', {catalog: catalogOf()}, env);
  assert.deepEqual(made.plan.newTeams, ['Plot Book']);
  assert.deepEqual(ops(made), ['create:builder', 'create:reviewer', 'create:debugger']);
  for (const op of made.plan.operations) {
    assert.equal(op.fields.section, 'Plot Book', 'every bot of the project is in the project team');
    assert.equal(op.fields.name, NAMES[op.key]);
    assert.ok(op.fields.title && op.fields.soul.includes('Repository: /srv/demo'));
    assert.deepEqual(op.fields.modelSelection, {instanceId: 'eng-a', model: 'a-default'}, 'the default model of the ready engine the lead is on');
  }
  assert.ok(!JSON.stringify(made.plan).includes('lead-1'), 'the lead stays in its own team');
  assert.ok(!/null|<[^<>]+>/.test(JSON.stringify(made.plan, (k, v) => k === 'soul' ? '' : v)), 'nothing is left for the lead to fill in');
  assert.deepEqual(made.seen, {teams: 1, bots: 1});
  assert.throws(() => factory.setupPlan('plot-book', {}, env), /needs the catalog/);
  assert.throws(() => factory.setupPlan('plot-book', {catalog: catalogOf({instances: [{instanceId: 'eng-a', ready: false, modelsChosen: true, models: {default: 'x'}}]})}, env), /no ready engine/);
  // Once Hattera has made the bots, the next run records their ids and has nothing left to do.
  const after = catalogOf({teams: ['Factory Home', 'Plot Book'], bots: [bot('b-1', NAMES.builder, 'Plot Book'), bot('r-1', NAMES.reviewer, 'Plot Book'), bot('d-1', NAMES.debugger, 'Plot Book')]});
  const again = factory.setupPlan('plot-book', {catalog: after}, env);
  assert.equal(again.plan, null);
  assert.deepEqual(idsIn(env, 'plot-book'), {builder: 'b-1', reviewer: 'r-1', debugger: 'd-1'});
  assert.deepEqual(factory.checkProject('plot-book', env).errors, []);
});

test('a catalog that was cut or retyped is refused with what to do', () => {
  const env = tmpHome();
  readyProject(env, 'plot-book', 'builder,reviewer');
  const whole = JSON.stringify(catalogOf());
  for (const bad of [whole.slice(0, 80), '{"teams": []}', JSON.stringify({...catalogOf(), bots: [{name: 'x'}]})]) {
    assert.throws(() => factory.setupPlan('plot-book', {catalog: bad}, env), /tool_result_read/);
  }
});

test('a lead is never in a project\'s team, whatever the lead\'s team is called', () => {
  const env = tmpHome();
  readyProject(env, 'orbit-crew', 'builder,reviewer');
  // The lead was imported under another team name, and the project's team would be that same name.
  assert.throws(() => factory.setupPlan('orbit-crew', {catalog: catalogOf({teams: ['Orbit Crew'], leadTeam: 'Orbit Crew'})}, env), /team of the lead bot/);
  assert.throws(() => factory.setupPlan('orbit-crew', {catalog: catalogOf({teams: ['orbit crew'], leadTeam: 'orbit crew'})}, env), /team of the lead bot/);
  // Other lead bots in the list change nothing: the guard needs no argument that could be wrong.
  const two = catalogOf({teams: ['Orbit Crew', 'Elsewhere'], leadTeam: 'Orbit Crew', bots: [bot('lead-2', 'Boss', 'Elsewhere', {chiefOfStaff: true})]});
  assert.throws(() => factory.setupPlan('orbit-crew', {catalog: two}, env), /team of the lead bot/);
  assert.deepEqual(factory.setupPlan('orbit-crew', {catalog: catalogOf({bots: [bot('lead-2', 'Boss', 'Elsewhere', {chiefOfStaff: true})]})}, env).plan.newTeams, ['Orbit Crew']);
  // A project may be called what the pack calls its team by default, when no lead is in it.
  readyProject(env, 'software-factory', 'builder,reviewer');
  assert.deepEqual(factory.setupPlan('software-factory', {catalog: catalogOf()}, env).plan.newTeams, ['Software Factory']);
  assert.throws(() => factory.setupPlan('plot-book', {catalog: catalogOf({teams: ['Factory Home', 'orbit crew']})}, env), /does not pass its check|no project home/);
  assert.throws(() => factory.setupPlan('orbit-crew', {catalog: catalogOf({teams: ['Factory Home', 'orbit crew']})}, env), /only by case/);
});

test('a bot outside the team is never claimed by its name: the owner confirms its id', () => {
  const env = tmpHome();
  readyProject(env, 'hat', 'builder,reviewer');
  readyProject(env, 'plot', 'builder,reviewer');
  // The defect this release fixes: project hat's bots were made in the lead's own team.
  const stray = catalogOf({bots: [bot('b-1', NAMES.builder, 'Factory Home'), bot('r-1', NAMES.reviewer, 'Factory Home')]});
  const home = id => path.join(env.FACTORY_PROJECTS_HOME, id, 'team.md');
  // Neither project may take them on a name. Setup says whose word is needed and how to record it.
  for (const id of ['plot', 'hat']) {
    assert.throws(() => factory.setupPlan(id, {catalog: stray}, env), new RegExp(`already exists outside team[\\s\\S]*id b-1[\\s\\S]*adopt ${id} <role>=<bot id>`));
    assert.deepEqual(idsIn(env, id), {}, 'nothing was recorded');
  }
  // The owner says they are hat's. They are recorded, then moved by id.
  assert.deepEqual(factory.adopt('hat', 'builder=b-1,reviewer=r-1', {catalog: stray}, env).ids, {builder: 'b-1', reviewer: 'r-1'});
  assert.deepEqual(idsIn(env, 'hat'), {builder: 'b-1', reviewer: 'r-1'});
  assert.match(read(home('hat')), /\| Role \| Bot \| Works with \| Bot id \|/);
  const repair = factory.setupPlan('hat', {catalog: stray}, env);
  assert.deepEqual(repair.plan.newTeams, ['Hat']);
  assert.deepEqual(repair.plan.operations, ['b-1', 'r-1'].map(botId => ({action: 'update', botId, fields: {section: 'Hat'}})));
  // Project plot now gets bots of its own; hat's are not touched, in either order.
  assert.deepEqual(ops(factory.setupPlan('plot', {catalog: stray}, env)), ['create:builder', 'create:reviewer']);
  // A bot belongs to one project, and a lead is nobody's worker.
  assert.throws(() => factory.adopt('plot', 'builder=b-1', {catalog: stray}, env), /already project "hat"'s bot/);
  assert.throws(() => factory.adopt('plot', 'builder=lead-1', {catalog: stray}, env), /lead bot/);
  assert.throws(() => factory.adopt('plot', 'builder=zz', {catalog: stray}, env), /no bot with id/);
  assert.throws(() => factory.adopt('plot', 'tester=b-1', {catalog: stray}, env), /not a role of this project/);
  assert.throws(() => factory.adopt('hat', 'builder=r-1', {catalog: stray}, env), /already hat's reviewer/);
  assert.throws(() => factory.adopt('hat', 'builder=z-1', {catalog: catalogOf({bots: [bot('z-1', 'Zed', 'Factory Home')]})}, env), /already recorded as bot "b-1"/);
  const saved = read(home('plot'));
  fs.writeFileSync(home('plot'), saved.replace(/^\| builder \|.*$/m, `| builder | ${NAMES.builder} | | b-1 |`));
  assert.ok(factory.checkProject('plot', env).errors.some(e => /also recorded as project "hat"'s builder/.test(e)));
  fs.writeFileSync(home('plot'), saved);
  // A lead with no team at all, and a bot of that name that is somebody else's: asked, not taken.
  const loose = catalogOf({teams: [], leadTeam: '', bots: [bot('u-1', NAMES.builder, '')]});
  assert.throws(() => factory.setupPlan('plot', {catalog: loose}, env), /id u-1, in no team/);
});

test('renames in Hattera do not make second bots or second teams', () => {
  const env = tmpHome();
  readyProject(env, 'plot-book', 'builder,reviewer,debugger');
  const inTeam = (team, names = {}) => catalogOf({teams: ['Factory Home', team], bots: [bot('b-1', names.builder || NAMES.builder, team), bot('r-1', NAMES.reviewer, team)]});
  // Two of three exist; the run records their ids and plans only the third. Busy teammates are not touched.
  const added = factory.setupPlan('plot-book', {catalog: inTeam('Plot Book')}, env);
  assert.equal(added.plan.newTeams, undefined, 'a team Hattera already has is not declared new');
  assert.deepEqual(ops(added), ['create:debugger']);
  assert.deepEqual(added.inPlace, ['builder', 'reviewer']);
  assert.deepEqual(idsIn(env, 'plot-book'), {builder: 'b-1', reviewer: 'r-1'});
  // The owner renames the builder: it is still the builder, by id.
  assert.deepEqual(ops(factory.setupPlan('plot-book', {catalog: inTeam('Plot Book', {builder: 'Hammer'})}, env)), ['create:debugger']);
  // The owner renames the team: the tool says so and makes nothing.
  assert.throws(() => factory.setupPlan('plot-book', {catalog: inTeam('Plot Core')}, env), /owner renamed the project's team/);
  // A recorded bot that Hattera no longer lists is reported, not replaced.
  assert.throws(() => factory.setupPlan('plot-book', {catalog: catalogOf({teams: ['Factory Home', 'Plot Book'], bots: [bot('b-1', NAMES.builder, 'Plot Book')]})}, env), /reviewer \(bot id r-1\) is not in the catalog/);
  // Two bots of one name inside the team: the tool will not guess which is the project's.
  readyProject(env, 'twin', 'builder,reviewer');
  const twins = catalogOf({teams: ['Factory Home', 'Twin'], bots: [bot('t-1', NAMES.builder, 'Twin'), bot('t-2', NAMES.builder, 'Twin')]});
  assert.throws(() => factory.setupPlan('twin', {catalog: twins}, env), /more than one bot named/);
});

test('a plan never exceeds what Hattera reviews at once', () => {
  const env = tmpHome();
  readyProject(env, 'big', 'builder,reviewer,debugger');
  assert.equal(factory.PLAN_MAX, 8);
  const first = factory.setupPlan('big', {catalog: catalogOf(), max: 2}, env);
  assert.deepEqual(ops(first), ['create:builder', 'create:reviewer']);
  assert.equal(first.later, 1);
  const next = factory.setupPlan('big', {catalog: catalogOf({teams: ['Factory Home', 'Big'], bots: [bot('b-1', NAMES.builder, 'Big'), bot('r-1', NAMES.reviewer, 'Big')]}), max: 2}, env);
  assert.deepEqual(ops(next), ['create:debugger']);
  assert.equal(next.later, 0);
});

test('a team line is required, well formed, and belongs to one project', () => {
  const env = tmpHome();
  const made = readyProject(env, 'plot-book', 'builder,reviewer');
  const team = path.join(made.home, 'team.md'), saved = read(team);
  fs.writeFileSync(team, saved.replace(/^Hattera team:.*\n/m, ''));
  assert.ok(factory.checkProject('plot-book', env).errors.some(e => /"Hattera team:" line is missing/.test(e)));
  assert.throws(() => factory.setupPlan('plot-book', {catalog: catalogOf()}, env), /does not pass its check/);
  for (const [bad, why] of [['General', /"General"/], ['general', /"General"/], ['n'.repeat(61), /limit is 60/], ['a|b', /may not contain/], ['a\u0007b', /may not contain/]]) {
    fs.writeFileSync(team, saved.replace(/^Hattera team:.*$/m, `Hattera team: ${bad}`));
    assert.ok(factory.checkProject('plot-book', env).errors.some(e => why.test(e)), bad);
  }
  fs.writeFileSync(team, saved);
  assert.throws(() => factory.init('x', {repo: '/x', team: 'General'}, env), /"General"/);
  // Two projects, one team name (any case): both fail their check.
  factory.init('second', {repo: '/srv/demo', roles: 'builder,reviewer', team: 'plot book'}, env);
  assert.ok(factory.checkProject('plot-book', env).errors.some(e => /also project "second"'s team/.test(e)));
  assert.ok(factory.checkProject('second', env).errors.some(e => /also project "plot-book"'s team/.test(e)));
});

test('the command line: setup needs a catalog file, and a project\'s instructions come only through setup', () => {
  const {spawnSync} = require('node:child_process');
  const env = tmpHome();
  readyProject(env, 'plot-book', 'builder,reviewer');
  const run = (...args) => spawnSync(process.execPath, [path.join(REPO, 'tools/factory.cjs'), ...args], {env: {...process.env, ...env}, encoding: 'utf8'});
  const file = path.join(env.FACTORY_PROJECTS_HOME, 'catalog.json');
  fs.writeFileSync(file, JSON.stringify(catalogOf()));
  const ok = run('setup', 'plot-book', '--catalog', file);
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(JSON.parse(ok.stdout).newTeams, ['Plot Book']);
  assert.equal(run('setup', '--catalog', file, 'plot-book').status, 0, 'the project id may come after the flag');
  assert.match(ok.stderr, /Read from the catalog: 1 team\(s\), 1 bot\(s\)\. New bots get eng-a\/a-default as their default model[^\n]*run ready to see it\. Plan for team "Plot Book": 2 bot\(s\) to create, 0 to move in\. Send it as it is/);
  const strayFile = path.join(env.FACTORY_PROJECTS_HOME, 'stray.json');
  fs.writeFileSync(strayFile, JSON.stringify(catalogOf({bots: [bot('b-1', NAMES.builder, 'Factory Home')]})));
  assert.match(run('setup', 'plot-book', '--catalog', strayFile).stderr, /adopt plot-book <role>=<bot id>/);
  assert.match(run('adopt', 'plot-book', 'builder=b-1', '--catalog', strayFile).stdout, /Recorded in team\.md: builder = b-1/);
  assert.deepEqual(JSON.parse(run('setup', 'plot-book', '--catalog', strayFile).stdout).operations[0], {action: 'update', botId: 'b-1', fields: {section: 'Plot Book'}});
  fs.writeFileSync(strayFile, '{"teams": ["a"], "bots": [');
  assert.match(run('setup', 'plot-book', '--catalog', strayFile).stderr, /tool_result_read/);
  assert.match(run('setup', 'plot-book').stderr, /needs --catalog/);
  assert.match(run('setup', 'plot-book', '--catalog', file + '.none').stderr, /no catalog file/);
  const old = run('soul', 'builder', '--project', 'plot-book');
  assert.equal(old.status, 1);
  assert.match(old.stderr, /factory\.cjs setup plot-book --catalog/);
  assert.equal(old.stdout, '', 'no instructions are printed for a hand-built plan');
  assert.match(run('soul', 'builder').stdout, /^# Builder/);
  assert.equal(run('release').stdout.trim(), factory.MANIFEST.release);
});

test('an installed lead can tell it is out of date, and reads skills from the factory folder', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-root-'));
  const lead = build({root}).package.agents[0].soul;
  assert.ok(lead.includes(`Pack release ${factory.MANIFEST.release}.`));
  assert.match(lead, /each time from /);
  assert.match(lead, /ready gate: `factory\.cjs ready` must say READY/);
  assert.match(lead, /never `create_bot`/);
  assert.doesNotMatch(lead, /delegate\(bot_id \| role/);
  const skill = read(path.join(REPO, 'skills/factory-onboard-project/SKILL.md'));
  assert.match(skill, /factory\.cjs setup <project id> --catalog/);
  assert.match(skill, /factory\.cjs adopt <project id> <role>=<bot id>/);
  assert.match(read(path.join(REPO, 'skills/factory-write-brief/SKILL.md')), /Never a role alone/);
  assert.doesNotMatch(skill, /factory\.cjs soul/);
});

test('the review\'s last cases: a list without a lead, moved bots, one id for two roles', () => {
  const env = tmpHome();
  readyProject(env, 'orbit-crew', 'builder,reviewer,tester');
  const home = path.join(env.FACTORY_PROJECTS_HOME, 'orbit-crew', 'team.md');
  // A list with no lead bot is not the whole result, so the lead's-team guard cannot be starved.
  assert.throws(() => factory.setupPlan('orbit-crew', {catalog: {teams: ['Orbit Crew'], bots: [], instances: catalogOf().instances}}, env), /lists no lead bot/);
  // The owner renamed the builder to the tester's name: the builder's id is not recorded a second time.
  const set = catalogOf({teams: ['Factory Home', 'Orbit Crew'], bots: [bot('b-1', NAMES.builder, 'Orbit Crew'), bot('r-1', NAMES.reviewer, 'Orbit Crew')]});
  factory.setupPlan('orbit-crew', {catalog: set}, env);
  const renamed = catalogOf({teams: ['Factory Home', 'Orbit Crew'], bots: [bot('b-1', NAMES.tester, 'Orbit Crew'), bot('r-1', NAMES.reviewer, 'Orbit Crew')]});
  assert.deepEqual(ops(factory.setupPlan('orbit-crew', {catalog: renamed}, env)), ['create:tester']);
  assert.deepEqual(idsIn(env, 'orbit-crew'), {builder: 'b-1', reviewer: 'r-1'});
  assert.throws(() => factory.adopt('orbit-crew', 'tester=b-1', {catalog: set}, env), /already orbit-crew's builder/);
  // The owner made the builder the lead of the project's own team: still the project's team.
  const ownLead = catalogOf({teams: ['Factory Home', 'Orbit Crew'], bots: [bot('b-1', NAMES.builder, 'Orbit Crew', {chiefOfStaff: true}), bot('r-1', NAMES.reviewer, 'Orbit Crew')]});
  assert.deepEqual(ops(factory.setupPlan('orbit-crew', {catalog: ownLead}, env)), ['create:tester']);
  // A recorded bot the owner moved to no team, or to a team without a lead: asked, then moved on a yes.
  for (const where of ['', 'Side']) {
    const moved = catalogOf({teams: ['Factory Home', 'Orbit Crew', 'Side'], bots: [bot('b-1', NAMES.builder, where), bot('r-1', NAMES.reviewer, 'Orbit Crew')]});
    assert.throws(() => factory.setupPlan('orbit-crew', {catalog: moved}, env), /Ask the owner\. To move it into the team, run setup again with --move-in/);
    assert.deepEqual(ops(factory.setupPlan('orbit-crew', {catalog: moved, moveIn: true}, env)), ['update:b-1', 'create:tester']);
  }
  // Every bot in one other team and no team of this name: a rename, reported and not undone.
  const all = catalogOf({teams: ['Factory Home', 'New Name'], bots: [bot('b-1', NAMES.builder, 'New Name'), bot('r-1', NAMES.reviewer, 'New Name')]});
  assert.throws(() => factory.setupPlan('orbit-crew', {catalog: all, moveIn: true}, env), /owner renamed the project's team/);
  // Only the role table is rewritten, and a role has one row.
  const saved = read(home);
  fs.writeFileSync(home, saved + '\nContacts:\n| Who | Where |\n|---|---|\n| owner | chat |\n');
  factory.adopt('orbit-crew', 'tester=t-9', {catalog: catalogOf({bots: [bot('t-9', 'Someone', 'Factory Home')]})}, env);
  assert.match(read(home), /\| Who \| Where \|\n\|---\|---\|\n\| owner \| chat \|/);
  assert.match(read(home), /\| tester \| .* \| \| t-9 \|/);
  fs.writeFileSync(home, saved + '| builder | Twin | | |\n');
  assert.ok(factory.checkProject('orbit-crew', env).errors.some(e => /role "builder" has two rows/.test(e)));
  // Two projects with the same unrecorded names: the refusal says the bot may be the other project's.
  readyProject(env, 'second', 'builder,reviewer');
  readyProject(env, 'third', 'builder,reviewer');
  const stray = catalogOf({bots: [bot('s-1', NAMES.builder, 'Factory Home')]});
  assert.throws(() => factory.setupPlan('third', {catalog: stray}, env), /Project "second" uses the same name for a bot that has no id yet/);
});

// What Hattera answers to route_preview, in its own wording (server/routing/lead-routing.ts previewText).
const preview = (role, tier, rows, extra = '') => [`Role ${role}, default tier ${tier}. Candidates, best first: rank id cost context images tools reasoning headroom account [notes].`,
  ...rows.flatMap(([t, ...cs]) => [`${t}:`, ...cs.map(c => `${c.rank} ${c.id} ${c.cost} 200k img tools think ok A`)]), extra,
  'delegate with no selection takes rank 1. To take another, pass selection {"id"} and a reason.'].filter(Boolean).join('\n');
const teamIn = (team, roles) => catalogOf({teams: ['Factory Home', team], bots: roles.map((r, i) => bot(`${r}-${i}`, NAMES[r], team)),
  instances: [{instanceId: 'eng-a', ready: true, modelsChosen: true, models: {default: 'default', options: [{id: 'default'}]}}]});

test('the ready gate: nothing starts until Hattera\'s own answers are shown and accepted', () => {
  const env = tmpHome(), roles = ['builder', 'reviewer'];
  readyProject(env, 'plot-book', roles.join(','));
  const one = {rank: 1, id: 'k3f9x2ab', cost: '$8/$40'};
  const sameForAll = {builder: preview('builder', 'standard', [['standard', one]]), reviewer: preview('verifier', 'standard', [['standard', one]])};

  // The team does not exist yet: blocked, and no yes can be recorded.
  const early = factory.readiness('plot-book', {catalog: catalogOf(), routes: sameForAll}, env);
  assert.equal(early.status, 'blocked');
  assert.ok(early.blockers.some(b => /team is not set up/.test(b)));
  assert.throws(() => factory.readiness('plot-book', {catalog: catalogOf(), routes: sameForAll, accept: true}, env), /nothing to accept while work is blocked/);

  // The install this release was written for: one model in the pool, the same expensive one for every role.
  const cat = teamIn('Plot Book', roles);
  const r = factory.readiness('plot-book', {catalog: cat, routes: sameForAll}, env);
  assert.equal(r.status, 'owner', 'work does not start on its own');
  assert.ok(r.decisions.some(d => /builder has one candidate, so Hattera cannot choose: every builder run uses k3f9x2ab at \$8\/\$40/.test(d)));
  assert.ok(r.decisions.some(d => /every role runs on the same model/.test(d)));
  assert.ok(r.decisions.some(d => /pool holds one model \(eng-a\/default\)/.test(d)));
  const report = factory.readinessReport('plot-book', r);
  assert.match(report, /THE OWNER DECIDES before work starts/);
  assert.match(report, /first choice k3f9x2ab on the standard tier at \$8\/\$40 per million tokens/);
  assert.match(report, /Start no work\./);
  assert.match(report, /approval level/);

  // The owner's yes holds for exactly this state, and for no other.
  assert.equal(factory.readiness('plot-book', {catalog: cat, routes: sameForAll, accept: true}, env).status, 'ready');
  assert.equal(factory.readiness('plot-book', {catalog: cat, routes: sameForAll}, env).status, 'ready');
  const dearer = {...sameForAll, builder: preview('builder', 'standard', [['standard', {rank: 1, id: 'zz91kq0p', cost: '$15/$75'}]])};
  const changed = factory.readiness('plot-book', {catalog: cat, routes: dearer}, env);
  assert.equal(changed.status, 'owner');
  assert.ok(changed.changedSinceAccepted);
  assert.match(factory.readinessReport('plot-book', changed), /the state changed since the last yes/);

  // A pool with a real choice per role needs no decision.
  const cheap = {rank: 1, id: 'aa11bb22', cost: '$2/$10'}, other = {rank: 2, id: 'cc33dd44', cost: '$0.1/$0.5'};
  const routed = {builder: preview('builder', 'standard', [['standard', cheap], ['economy', other]]), reviewer: preview('verifier', 'standard', [['standard', {rank: 1, id: 'ee55ff66', cost: '$4/$20'}, {rank: 2, id: 'aa11bb22', cost: '$2/$10'}]])};
  const many = {...cat, instances: [{instanceId: 'eng-a', ready: true, modelsChosen: true, models: {default: 'm1', options: [{id: 'm1'}, {id: 'm2'}, {id: 'm3'}]}}]};
  const good = factory.readiness('plot-book', {catalog: many, routes: routed}, env);
  assert.deepEqual(good.decisions, []);
  assert.equal(good.status, 'ready');

  // Hattera's refusals stop work and are quoted, never worked around.
  const unbound = {...routed, reviewer: "Couldn't preview that route: This teammate serves no routing role: give role, the one this slice serves (builder, verifier)."};
  const b1 = factory.readiness('plot-book', {catalog: many, routes: unbound}, env);
  assert.equal(b1.status, 'blocked');
  assert.ok(b1.blockers.some(b => /reviewer cannot be routed\. Hattera says: Couldn't preview that route: This teammate serves no routing role/.test(b)));
  const none = {...routed, builder: 'Role builder, default tier standard. No pool entry can serve it now.\nExcluded: 2 needs-auth.'};
  assert.ok(factory.readiness('plot-book', {catalog: many, routes: none}, env).blockers.some(b => /no model in the pool can serve Hattera's builder role now \(excluded: 2 needs-auth\.\)/.test(b)));
  assert.ok(factory.readiness('plot-book', {catalog: many, routes: {builder: routed.builder}}, env).blockers.some(b => /no route preview for reviewer/.test(b)));
  const noModels = {...cat, instances: [{instanceId: 'eng-a', ready: true, modelsChosen: false, models: {default: '', options: []}}]};
  assert.ok(factory.readiness('plot-book', {catalog: noModels, routes: routed}, env).blockers.some(b => /Hattera offers no model/.test(b)));
  assert.ok(factory.readiness('plot-book', {catalog: many, routes: {...routed, builder: preview('builder', 'standard', [['standard', {rank: 1, id: 'q1', cost: 'cost?'}, cheap]])}}, env).decisions.some(d => /cost of builder's first choice is not known/.test(d)));
});

test('the ready gate on the command line: exit codes say whether work may start', () => {
  const {spawnSync} = require('node:child_process');
  const env = tmpHome(), roles = ['builder', 'reviewer'];
  readyProject(env, 'plot-book', roles.join(','));
  const home = env.FACTORY_PROJECTS_HOME, file = path.join(home, 'catalog.json'), dir = path.join(home, 'routes');
  fs.mkdirSync(dir);
  fs.writeFileSync(file, JSON.stringify(teamIn('Plot Book', roles)));
  const one = {rank: 1, id: 'k3f9x2ab', cost: '$8/$40'};
  fs.writeFileSync(path.join(dir, 'builder.txt'), preview('builder', 'standard', [['standard', one]]));
  const run = (...args) => spawnSync(process.execPath, [path.join(REPO, 'tools/factory.cjs'), 'ready', 'plot-book', '--catalog', file, '--routes', dir, ...args], {env: {...process.env, ...env}, encoding: 'utf8'});
  const blocked = run();
  assert.equal(blocked.status, 1);
  assert.match(blocked.stdout, /BLOCKED, no work can start[\s\S]*no route preview for reviewer/);
  fs.writeFileSync(path.join(dir, 'reviewer.txt'), preview('verifier', 'standard', [['standard', one]]));
  const ask = run();
  assert.equal(ask.status, 2);
  assert.match(ask.stdout, /THE OWNER DECIDES[\s\S]*\$8\/\$40[\s\S]*run the same command again with --accept/);
  assert.equal(run('--accept').status, 0);
  const ok = run();
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /READY\.[\s\S]*Accepted by the owner for this exact state/);
  const skill = read(path.join(REPO, 'skills/factory-write-brief/SKILL.md'));
  assert.match(skill, /Before the first delegate: the ready gate/);
  assert.match(skill, /Delegate nothing\./);
  assert.doesNotMatch(read(path.join(REPO, 'skills/factory-onboard-project/SKILL.md')), /cheapest/);
});
