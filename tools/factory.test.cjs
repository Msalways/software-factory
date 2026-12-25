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
  // A default name says the role, so it equals the role's title (the lead's has none in a role file).
  const lib = factory.checkLibrary();
  for (const [role, name] of Object.entries(factory.DEFAULT_NAMES)) if (role !== 'lead') assert.equal(name, lib.roles[role].meta.title, `the default name of ${role} is its role title`);
  // The names the 3.0.0 pack invented must not come back anywhere a bot reads.
  assert.deepEqual(hits(/\b(Atlas|Forge|Verity|Tracer|Probe|Scout|Muse|Quill|Rigger)\b/), [], 'an invented bot name is back');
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
  // The team the import creates is the project's team: named by the owner, or after the project id.
  assert.equal(plain.package.team.name, manifest.defaults.teamName);
  assert.equal(build({root, project: 'plot-book'}).package.team.name, 'Plot Book');
  assert.equal(build({root, project: 'plot-book', teamName: 'X'}).package.team.name, 'X');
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
// The project's lead is in the project's own team, as its Chief. `lead: null` leaves the team without one.
const chief = (id, name, section) => bot(id, name, section, {chiefOfStaff: true});
const ENGINES = [{instanceId: 'eng-b', ready: true, modelsChosen: true, models: {default: 'b-default'}}, {instanceId: 'eng-a', ready: true, modelsChosen: true, models: {default: 'a-default'}}];
const catalogOf = ({team = 'Plot Book', teams = [team], lead = chief('lead-1', 'Lead', team), bots = [], instances = ENGINES} = {}) => ({
  teams, bots: [...(lead ? [lead] : []), ...bots], instances,
});
const NAMES = factory.DEFAULT_NAMES;
const idsIn = (env, id) => Object.fromEntries(factory.checkProject(id, env).team.rows.filter(r => r.botId).map(r => [r.role, r.botId]));
const ops = made => made.plan.operations.map(o => o.action + ':' + (o.key || o.botId));

test('a new project: one plan puts every worker in the team its lead is in', () => {
  const env = tmpHome();
  assert.equal(readyProject(env, 'plot-book', 'builder,reviewer,debugger').hatteraTeam, 'Plot Book');
  // Another project's lead is in the list too, on another engine: only this project's lead counts.
  const other = bot('lead-2', 'Boss', 'Elsewhere', {chiefOfStaff: true, modelSelection: {instanceId: 'eng-b', model: 'default'}});
  const fresh = catalogOf({teams: ['Elsewhere', 'Plot Book'], bots: [other]});
  assert.deepEqual(factory.setupPlan('plot-book', {catalog: fresh, readOnly: true}, env).recorded, {lead: 'lead-1'});
  assert.deepEqual(idsIn(env, 'plot-book'), {}, 'a read-only run writes nothing');
  const made = factory.setupPlan('plot-book', {catalog: fresh}, env);
  assert.ok(!('newTeams' in made.plan), 'the team exists already: its lead is in it');
  assert.deepEqual(ops(made), ['create:builder', 'create:reviewer', 'create:debugger']);
  for (const op of made.plan.operations) {
    assert.equal(op.fields.section, 'Plot Book', 'every worker is in the project team');
    assert.equal(op.fields.name, NAMES[op.key]);
    assert.ok(op.fields.title && op.fields.soul.includes('Repository: /srv/demo'));
    assert.deepEqual(op.fields.modelSelection, {instanceId: 'eng-a', model: 'a-default'}, 'the default model of the engine the project\'s lead is on');
  }
  assert.ok(!JSON.stringify(made.plan).includes('lead-1'), 'the plan does not touch the lead');
  assert.ok(!/null|<[^<>]+>/.test(JSON.stringify(made.plan, (k, v) => k === 'soul' ? '' : v)), 'nothing is left for the lead to fill in');
  assert.deepEqual(made.seen, {teams: 2, bots: 2});
  assert.deepEqual(idsIn(env, 'plot-book'), {lead: 'lead-1'}, 'the lead is recorded');
  assert.throws(() => factory.setupPlan('plot-book', {}, env), /needs the catalog/);
  assert.throws(() => factory.setupPlan('plot-book', {catalog: catalogOf({instances: [{instanceId: 'eng-a', ready: false, modelsChosen: true, models: {default: 'x'}}]})}, env), /no ready engine/);
  // Once Hattera has made the bots, the next run records their ids and has nothing left to do.
  const after = catalogOf({bots: [bot('b-1', NAMES.builder, 'Plot Book'), bot('r-1', NAMES.reviewer, 'Plot Book'), bot('d-1', NAMES.debugger, 'Plot Book')]});
  const again = factory.setupPlan('plot-book', {catalog: after}, env);
  assert.equal(again.plan, null);
  assert.deepEqual(idsIn(env, 'plot-book'), {lead: 'lead-1', builder: 'b-1', reviewer: 'r-1', debugger: 'd-1'});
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

test('a project has exactly one lead, in its own team, and it stays the same bot', () => {
  const env = tmpHome();
  readyProject(env, 'orbit-crew', 'builder,reviewer');
  const setup = (catalog, id = 'orbit-crew') => factory.setupPlan(id, {catalog}, env);
  // The lead sits in another team: the message names the team and how the project gets its lead.
  const noLead = /team "Orbit Crew" has no lead in Hattera's list[\s\S]*"Hattera team:" line[\s\S]*--team-name "Orbit Crew"/;
  assert.throws(() => setup(catalogOf({team: 'Elsewhere'})), noLead);
  assert.throws(() => setup(catalogOf({team: 'Elsewhere', teams: ['Elsewhere', 'Orbit Crew']})), noLead);
  assert.throws(() => setup(catalogOf({team: 'orbit crew'})), /only by case/);
  assert.throws(() => setup(catalogOf({team: 'Orbit Crew', bots: [chief('lead-2', 'Boss', 'Orbit Crew')]})), /more than one lead: Lead \(id lead-1[\s\S]*Boss \(id lead-2/);
  assert.deepEqual(idsIn(env, 'orbit-crew'), {}, 'a refusal records nothing');
  assert.deepEqual(ops(setup(catalogOf({team: 'Orbit Crew'}))), ['create:builder', 'create:reviewer']);
  // Another Chief than the recorded lead: the owner decides. The same lead under a new name is fine.
  assert.throws(() => setup(catalogOf({team: 'Orbit Crew', lead: chief('lead-9', 'Lead', 'Orbit Crew')})), /records bot "lead-1" as the lead\. The project's lead changed: ask the owner/);
  assert.deepEqual(ops(setup(catalogOf({team: 'Orbit Crew', lead: chief('lead-1', 'Nila', 'Orbit Crew')}))), ['create:builder', 'create:reviewer']);
  // The owner renamed the team: the recorded lead is found in its new team.
  assert.throws(() => setup(catalogOf({team: 'New Name'})), /recorded lead is Lead \(id lead-1, in team "New Name"\)/);
  // Two projects cannot share a lead: refused before it is recorded, and by the check when it was.
  readyProject(env, 'second', 'builder,reviewer');
  assert.throws(() => setup(catalogOf({team: 'Second'}), 'second'), /already project "orbit-crew"'s bot/);
  const file = path.join(env.FACTORY_PROJECTS_HOME, 'second', 'team.md'), saved = read(file);
  fs.writeFileSync(file, saved.replace(/^\| lead \|.*$/m, '| lead | Lead | | lead-1 |'));
  for (const [id, other] of [['second', 'orbit-crew'], ['orbit-crew', 'second']]) assert.ok(factory.checkProject(id, env).errors.some(e => e.includes(`"lead-1" is also recorded as project "${other}"'s lead`)));
  // One bot is not the lead and a worker at once.
  fs.writeFileSync(file, saved.replace(/^\| (lead|builder) \| (\w+) \|.*$/gm, '| $1 | $2 | | x-1 |'));
  assert.ok(factory.checkProject('second', env).errors.some(e => /"x-1" is recorded for two roles/.test(e)));
  fs.writeFileSync(file, saved.replace(/^\| builder \|.*$/m, '| builder | Builder | | x-1 |'));
  assert.throws(() => setup(catalogOf({team: 'Second', lead: chief('x-1', 'Builder', 'Second')}), 'second'), /records as the builder\. A lead is never a worker/);
});

test('a bot outside the team is never claimed by its name: the owner confirms its id', () => {
  const env = tmpHome();
  readyProject(env, 'hat', 'builder,reviewer');
  readyProject(env, 'plot', 'builder,reviewer');
  const home = id => path.join(env.FACTORY_PROJECTS_HOME, id, 'team.md');
  // Both projects have their lead; two bots with the workers' names sit in a third team.
  const stray = catalogOf({team: 'Hat', teams: ['Hat', 'Plot', 'Side'], bots: [chief('lead-2', 'Lead', 'Plot'), bot('b-1', NAMES.builder, 'Side'), bot('r-1', NAMES.reviewer, 'Side')]});
  // Neither project may take them on a name. Setup says whose word is needed and how to record it.
  for (const [id, lead] of [['plot', 'lead-2'], ['hat', 'lead-1']]) {
    assert.throws(() => factory.setupPlan(id, {catalog: stray}, env), new RegExp(`already exists outside team[\\s\\S]*id b-1[\\s\\S]*adopt ${id} <role>=<bot id>[\\s\\S]*--move-in`));
    assert.deepEqual(idsIn(env, id), {lead}, 'no worker was recorded');
  }
  // The owner says they are hat's. They are recorded, then moved by id on the owner's yes.
  assert.deepEqual(factory.adopt('hat', 'builder=b-1,reviewer=r-1', {catalog: stray}, env).ids, {builder: 'b-1', reviewer: 'r-1'});
  assert.deepEqual(idsIn(env, 'hat'), {lead: 'lead-1', builder: 'b-1', reviewer: 'r-1'});
  assert.match(read(home('hat')), /\| Role \| Bot \| Works with \| Bot id \|/);
  assert.throws(() => factory.setupPlan('hat', {catalog: stray}, env), /outside team "Hat"[\s\S]*Ask the owner/);
  const repair = factory.setupPlan('hat', {catalog: stray, moveIn: true}, env);
  assert.ok(!('newTeams' in repair.plan));
  assert.deepEqual(repair.plan.operations, ['b-1', 'r-1'].map(botId => ({action: 'update', botId, fields: {section: 'Hat'}})));
  // Project plot now gets bots of its own; hat's are not touched.
  assert.deepEqual(ops(factory.setupPlan('plot', {catalog: stray}, env)), ['create:builder', 'create:reviewer']);
  // A bot belongs to one project, and a lead is nobody's worker.
  assert.throws(() => factory.adopt('plot', 'builder=b-1', {catalog: stray}, env), /already project "hat"'s bot/);
  assert.throws(() => factory.adopt('plot', 'builder=lead-2', {catalog: stray}, env), /lead bot/);
  assert.throws(() => factory.adopt('plot', 'builder=zz', {catalog: stray}, env), /no bot with id/);
  assert.throws(() => factory.adopt('plot', 'tester=b-1', {catalog: stray}, env), /not a role of this project/);
  assert.throws(() => factory.adopt('hat', 'builder=r-1', {catalog: stray}, env), /already hat's reviewer/);
  assert.throws(() => factory.adopt('hat', 'builder=z-1', {catalog: catalogOf({team: 'Hat', bots: [bot('z-1', 'Zed', 'Side')]})}, env), /already recorded as bot "b-1"/);
  const saved = read(home('plot'));
  fs.writeFileSync(home('plot'), saved.replace(/^\| builder \|.*$/m, `| builder | ${NAMES.builder} | | b-1 |`));
  assert.ok(factory.checkProject('plot', env).errors.some(e => /also recorded as project "hat"'s builder/.test(e)));
  fs.writeFileSync(home('plot'), saved);
  // A bot of that name in no team at all is asked about too, not taken.
  const loose = catalogOf({team: 'Plot', lead: chief('lead-2', 'Lead', 'Plot'), bots: [bot('u-1', NAMES.builder, '')]});
  assert.throws(() => factory.setupPlan('plot', {catalog: loose}, env), /id u-1, in no team/);
});

test('renames in Hattera do not make second bots', () => {
  const env = tmpHome();
  readyProject(env, 'plot-book', 'builder,reviewer,debugger');
  const inTeam = (names = {}) => catalogOf({bots: [bot('b-1', names.builder || NAMES.builder, 'Plot Book'), bot('r-1', NAMES.reviewer, 'Plot Book')]});
  // Two of three exist; the run records their ids and plans only the third. Busy teammates are not touched.
  const added = factory.setupPlan('plot-book', {catalog: inTeam()}, env);
  assert.deepEqual(ops(added), ['create:debugger']);
  assert.deepEqual(added.inPlace, ['builder', 'reviewer']);
  assert.deepEqual(idsIn(env, 'plot-book'), {lead: 'lead-1', builder: 'b-1', reviewer: 'r-1'});
  // The owner renames the builder: it is still the builder, by id.
  assert.deepEqual(ops(factory.setupPlan('plot-book', {catalog: inTeam({builder: 'Hammer'})}, env)), ['create:debugger']);
  // A recorded bot that Hattera no longer lists is reported, not replaced.
  assert.throws(() => factory.setupPlan('plot-book', {catalog: catalogOf({bots: [bot('b-1', NAMES.builder, 'Plot Book')]})}, env), /reviewer \(bot id r-1\) is not in the catalog/);
  // Two bots of one name inside the team: the tool will not guess which is the project's.
  readyProject(env, 'twin', 'builder,reviewer');
  const twins = catalogOf({team: 'Twin', lead: chief('lead-2', 'Lead', 'Twin'), bots: [bot('t-1', NAMES.builder, 'Twin'), bot('t-2', NAMES.builder, 'Twin')]});
  assert.throws(() => factory.setupPlan('twin', {catalog: twins}, env), /more than one bot named/);
});

test('a plan never exceeds what Hattera reviews at once', () => {
  const env = tmpHome();
  readyProject(env, 'big', 'builder,reviewer,debugger');
  assert.equal(factory.PLAN_MAX, 8);
  const first = factory.setupPlan('big', {catalog: catalogOf({team: 'Big'}), max: 2}, env);
  assert.deepEqual(ops(first), ['create:builder', 'create:reviewer']);
  assert.equal(first.later, 1);
  const next = factory.setupPlan('big', {catalog: catalogOf({team: 'Big', bots: [bot('b-1', NAMES.builder, 'Big'), bot('r-1', NAMES.reviewer, 'Big')]}), max: 2}, env);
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
  assert.deepEqual(Object.keys(JSON.parse(ok.stdout)), ['reason', 'operations'], 'the plan declares no team');
  assert.equal(run('setup', '--catalog', file, 'plot-book').status, 0, 'the project id may come after the flag');
  assert.match(ok.stderr, /Read from the catalog: 1 team\(s\), 1 bot\(s\)\. Recorded bot ids in team\.md for: lead\. New bots get eng-a\/a-default as their default model[^\n]*run ready to see it\. Plan for team "Plot Book": 2 bot\(s\) to create, 0 to move in\. Send it as it is/);
  const strayFile = path.join(env.FACTORY_PROJECTS_HOME, 'stray.json');
  fs.writeFileSync(strayFile, JSON.stringify(catalogOf({bots: [bot('b-1', NAMES.builder, 'Side')]})));
  assert.match(run('setup', 'plot-book', '--catalog', strayFile).stderr, /adopt plot-book <role>=<bot id>/);
  assert.match(run('adopt', 'plot-book', 'builder=b-1', '--catalog', strayFile).stdout, /Recorded in team\.md: builder = b-1/);
  assert.deepEqual(JSON.parse(run('setup', 'plot-book', '--catalog', strayFile, '--move-in').stdout).operations[0], {action: 'update', botId: 'b-1', fields: {section: 'Plot Book'}});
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
  // The ready command is provisional and must not be in what a lead reads until Hattera's readiness answer exists.
  assert.doesNotMatch(lead, /factory\.cjs ready|ready gate/);
  assert.match(lead, /never `create_bot`/);
  assert.match(lead, /You lead one project: you are the Chief of its team in Hattera, and your workers are in that same team/);
  assert.doesNotMatch(lead, /never in your team/);
  assert.doesNotMatch(lead, /delegate\(bot_id \| role/);
  const skill = read(path.join(REPO, 'skills/factory-onboard-project/SKILL.md'));
  assert.match(skill, /factory\.cjs setup <project id> --catalog/);
  assert.match(skill, /init <project id> --repo <path> --team "<your team's exact name from list_team_setup>"/);
  assert.match(skill, /factory\.cjs adopt <project id> <role>=<bot id>/);
  assert.match(read(path.join(REPO, 'skills/factory-write-brief/SKILL.md')), /Never a role alone/);
  assert.doesNotMatch(skill, /factory\.cjs soul/);
});

test('a list without a lead, moved bots, one id for two roles', () => {
  const env = tmpHome(), team = 'Orbit Crew';
  readyProject(env, 'orbit-crew', 'builder,reviewer,tester');
  const home = path.join(env.FACTORY_PROJECTS_HOME, 'orbit-crew', 'team.md');
  // A list with no lead bot at all is not the whole result.
  assert.throws(() => factory.setupPlan('orbit-crew', {catalog: catalogOf({team, lead: null})}, env), /lists no lead bot/);
  // The owner renamed the builder to the tester's name: the builder's id is not recorded a second time.
  const set = catalogOf({team, bots: [bot('b-1', NAMES.builder, team), bot('r-1', NAMES.reviewer, team)]});
  factory.setupPlan('orbit-crew', {catalog: set}, env);
  const renamed = catalogOf({team, bots: [bot('b-1', NAMES.tester, team), bot('r-1', NAMES.reviewer, team)]});
  assert.deepEqual(ops(factory.setupPlan('orbit-crew', {catalog: renamed}, env)), ['create:tester']);
  assert.deepEqual(idsIn(env, 'orbit-crew'), {lead: 'lead-1', builder: 'b-1', reviewer: 'r-1'});
  assert.throws(() => factory.adopt('orbit-crew', 'tester=b-1', {catalog: set}, env), /already orbit-crew's builder/);
  // A recorded worker outside the team, wherever it is, even in another lead's team: asked, then moved on a yes.
  for (const where of ['', 'Side', 'Elsewhere']) {
    const moved = catalogOf({team, teams: [team, 'Side', 'Elsewhere'], bots: [chief('lead-2', 'Boss', 'Elsewhere'), bot('b-1', NAMES.builder, where), bot('r-1', NAMES.reviewer, team)]});
    assert.throws(() => factory.setupPlan('orbit-crew', {catalog: moved}, env), /Ask the owner\. To move it into the team, run setup again with --move-in/);
    const plan = factory.setupPlan('orbit-crew', {catalog: moved, moveIn: true}, env);
    assert.deepEqual(ops(plan), ['update:b-1', 'create:tester']);
    assert.deepEqual(plan.plan.operations[0], {action: 'update', botId: 'b-1', fields: {section: team}});
  }
  // Only the role table is rewritten, and a role has one row.
  const saved = read(home);
  fs.writeFileSync(home, saved + '\nContacts:\n| Who | Where |\n|---|---|\n| owner | chat |\n');
  factory.adopt('orbit-crew', 'tester=t-9', {catalog: catalogOf({team, bots: [bot('t-9', 'Someone', 'Side')]})}, env);
  assert.match(read(home), /\| Who \| Where \|\n\|---\|---\|\n\| owner \| chat \|/);
  assert.match(read(home), /\| tester \| .* \| \| t-9 \|/);
  fs.writeFileSync(home, saved + '| builder | Twin | | |\n');
  assert.ok(factory.checkProject('orbit-crew', env).errors.some(e => /role "builder" has two rows/.test(e)));
  // Two projects with the same unrecorded names: the refusal says the bot may be the other project's.
  readyProject(env, 'second', 'builder,reviewer');
  readyProject(env, 'third', 'builder,reviewer');
  const stray = catalogOf({team: 'Third', lead: chief('lead-3', 'Lead', 'Third'), bots: [bot('s-1', NAMES.builder, 'Side')]});
  assert.throws(() => factory.setupPlan('third', {catalog: stray}, env), /Project "second" uses the same name for a bot that has no id yet/);
});

// What Hattera answers to route_preview, in its own wording (server/routing/lead-routing.ts previewText):
// five-character ids, the owner's own tier labels, and the cap line when more candidates rank below.
const preview = (role, tier, rows, {asked = '', more = 0, excluded = ''} = {}) => [`Role ${role}, default tier ${tier}${asked ? ` (${asked})` : ''}. Candidates, best first: rank id cost context images tools reasoning headroom account [notes].`,
  ...rows.flatMap(([t, ...cs]) => [`${t}:`, ...cs.map(c => `${c.rank} ${c.id} ${c.cost} 200k img tools think ok A verified`)]),
  ...(more ? [`${more} more candidates rank below these; the list shows the top 12.`] : []), ...(excluded ? [`Excluded: ${excluded}.`] : []),
  'delegate with no selection takes rank 1. To take another, pass selection {"id"} and a reason. A tier above the default needs a failed run\'s redo (previous_run), not a reason.'].join('\n');
const option = (id, input, output, listedAs) => ({id, listedAs: listedAs || id, price: {basis: 'metered', usdPerMTok: {input, output}}});
const teamIn = (team, roles, options) => {
  const cat = catalogOf({team, bots: roles.map((r, i) => bot(`${r}-${i}`, NAMES[r], team)),
    instances: [{instanceId: 'eng-a', ready: true, modelsChosen: true, models: {default: options[0].id, options}}]});
  cat.bots[0].modelSelection = {instanceId: 'eng-a', model: options[0].id};
  return cat;
};
const idOf = model => factory.poolEntryId('eng-a', model);
const both = (role, hatteraRole, usual, high = usual) => ({[role]: preview(hatteraRole, 'standard', [usual]), [`${role}.high`]: preview(hatteraRole, 'standard', [high], {asked: 'high-risk brief'})});

test('route previews are read as Hattera words them', () => {
  const p = factory.parseRoutePreview(preview('builder', 'Mid range', [['Mid range', {rank: 1, id: '2n0nl', cost: '$2.5/$12.55'}, {rank: 2, id: 'a1b2c', cost: 'sub'}], ['tier-2', {rank: 3, id: 'zz9zz', cost: 'free'}]], {asked: 'high-risk brief, medium complexity', more: 4, excluded: '2 needs-auth'}));
  assert.equal(p.ok, true);
  assert.deepEqual(p.candidates, [{rank: 1, id: '2n0nl', tier: 'Mid range', cost: '$2.5/$12.55'}, {rank: 2, id: 'a1b2c', tier: 'Mid range', cost: 'sub'}, {rank: 3, id: 'zz9zz', tier: 'tier-2', cost: 'free'}]);
  assert.equal(p.total, 7, 'the cap line is counted, never read as a candidate');
  assert.equal(p.defaultTier, 'Mid range');
  assert.match(p.asked, /high-risk brief/);
  assert.equal(factory.parseRoutePreview('Role builder, default tier standard. No pool entry can serve it now.\nExcluded: 2 needs-auth.').ok, false);
  assert.match(factory.parseRoutePreview("Couldn't preview that route: This teammate serves no routing role: give role.").error, /serves no routing role/);
  assert.equal(factory.parseRoutePreview('').ok, false);
});

test('the ready gate: the owner says yes to the actual models and prices, whatever the pool looks like', () => {
  const env = tmpHome(), roles = ['builder', 'reviewer'];
  readyProject(env, 'plot-book', roles.join(','));
  const fable = option('default', 8, 40, 'Fable 5.2');
  const dear = {rank: 1, id: idOf('default'), cost: '$8/$40'};

  // The team does not exist yet: blocked, and no yes can be recorded.
  const early = factory.readiness('plot-book', {catalog: catalogOf(), routes: {}}, env);
  assert.equal(early.status, 'blocked');
  assert.ok(early.blockers.some(b => /team is not set up/.test(b)));
  assert.throws(() => factory.readiness('plot-book', {catalog: catalogOf(), routes: {}, accept: early.fingerprint}, env), /nothing to accept while work is blocked/);

  // The install this release was written for: one alias in the pool, the dearest model, for everyone.
  const cat = teamIn('Plot Book', roles, [fable]);
  const oneModel = {...both('builder', 'builder', ['standard', dear]), ...both('reviewer', 'verifier', ['standard', dear])};
  const r = factory.readiness('plot-book', {catalog: cat, routes: oneModel}, env);
  assert.equal(r.status, 'owner', 'work does not start on its own');
  const report = factory.readinessReport('plot-book', r);
  assert.match(report, /THE OWNER SAYS YES OR NO before work starts/);
  assert.match(report, /- eng-a\/default \(the engine lists it as "Fable 5\.2"\), \$8\/\$40/, 'the alias is shown with what the engine says it runs, and its price');
  assert.match(report, /Lead Lead: default model eng-a\/default \(the engine lists it as "Fable 5\.2"\), \$8\/\$40/, 'the lead\'s own model and price are shown');
  assert.match(report, /builder: Hattera role builder, 1 candidate\(s\); first choice eng-a\/default \("Fable 5\.2"\) on the standard tier at \$8\/\$40/);
  assert.match(report, /reviewer, high risk: Hattera role verifier/);
  assert.match(report, new RegExp(`Start no work\\. On their yes to it, run the same command again with --accept ${r.fingerprint}`));
  assert.ok(r.warnings.some(w => /builder has one candidate/.test(w)));
  assert.ok(r.warnings.some(w => /builder, reviewer run on the same model \(eng-a\/default \("Fable 5\.2"\)\); where one of them checks another's work, that check is not an independent one/.test(w)));

  // A pool with a real choice is still shown and still needs the yes: nothing passes unseen.
  const options = [option('m-std', 8, 40), option('m-top', 15, 75), option('m-max', 30, 150)];
  const rich = teamIn('Plot Book', roles, options);
  const c = (rank, model, cost) => ({rank, id: idOf(model), cost});
  const twoEach = {...both('builder', 'builder', ['standard', c(1, 'm-std', '$8/$40'), c(2, 'm-top', '$15/$75')]), ...both('reviewer', 'verifier', ['standard', c(1, 'm-top', '$15/$75'), c(2, 'm-max', '$30/$150')])};
  const first = factory.readiness('plot-book', {catalog: rich, routes: twoEach}, env);
  assert.equal(first.status, 'owner', 'an expensive pool with choices is not waved through');
  assert.deepEqual(first.warnings, []);
  assert.match(factory.readinessReport('plot-book', first), /builder: Hattera role builder, 2 candidate\(s\); first choice eng-a\/m-std on the standard tier at \$8\/\$40/);

  // The yes is to the report that was shown: a made-up code, or a code from another state, is refused.
  assert.throws(() => factory.readiness('plot-book', {catalog: rich, routes: twoEach, accept: ''}, env), /is not the code of the report/);
  assert.throws(() => factory.readiness('plot-book', {catalog: rich, routes: twoEach, accept: r.fingerprint}, env), /is not the code of the report/);
  assert.equal(factory.readiness('plot-book', {catalog: rich, routes: twoEach, accept: first.fingerprint}, env).status, 'ready');
  assert.equal(factory.readiness('plot-book', {catalog: rich, routes: twoEach}, env).status, 'ready');
  const kept = factory.acceptedState('plot-book', env);
  assert.deepEqual(kept.accepted, ['lead: eng-a/m-std at $8/$40', 'builder: eng-a/m-std at $8/$40; high risk: eng-a/m-std at $8/$40', 'reviewer: eng-a/m-top at $15/$75; high risk: eng-a/m-top at $15/$75']);

  // Any change to what was accepted asks again: a dearer first choice, a dearer high-risk route, a model's price, a removed check.
  const again = routes => { const x = factory.readiness('plot-book', {catalog: rich, routes}, env); return [x.status, x.changedSinceAccepted]; };
  assert.deepEqual(again({...twoEach, builder: preview('builder', 'standard', [['standard', c(1, 'm-max', '$30/$150')]])}), ['owner', true]);
  assert.deepEqual(again({...twoEach, 'reviewer.high': preview('verifier', 'standard', [['premium', c(1, 'm-max', '$30/$150')]], {asked: 'high-risk brief'})}), ['owner', true]);
  assert.equal(factory.readiness('plot-book', {catalog: teamIn('Plot Book', roles, [option('m-std', 9, 45), options[1], options[2]]), routes: twoEach}, env).status, 'owner');
  // A lead whose model is not among those offered is said, not hidden.
  const stray = teamIn('Plot Book', roles, options); stray.bots[0].modelSelection = {instanceId: 'eng-a', model: 'elsewhere'};
  assert.ok(factory.readiness('plot-book', {catalog: stray, routes: twoEach}, env).warnings.some(w => /lead Lead's default model eng-a\/elsewhere is not in the list Hattera offers/.test(w)));
  const profile = path.join(env.FACTORY_PROJECTS_HOME, 'plot-book', 'profile.md'), saved = read(profile);
  fs.writeFileSync(profile, saved.replace('- tests: make test\n', ''));
  const unchecked = factory.readiness('plot-book', {catalog: rich, routes: twoEach}, env);
  assert.equal(unchecked.status, 'owner', 'a yes given with checks does not cover a profile without them');
  assert.ok(unchecked.warnings.some(w => /no check command/.test(w)));
  fs.writeFileSync(profile, saved);
  // Two equally priced candidates swapping places below the first choice does not ask again.
  assert.equal(factory.readiness('plot-book', {catalog: rich, routes: {...twoEach, builder: preview('builder', 'standard', [['standard', c(1, 'm-std', '$8/$40'), c(2, 'm-max', '$30/$150')]])}}, env).status, 'ready');

  // Hattera's refusals, missing and stale answers stop work, and are quoted.
  const blocked = (routes, ages) => factory.readiness('plot-book', {catalog: rich, routes, ages}, env).blockers.join('\n');
  assert.match(blocked({...twoEach, reviewer: "Couldn't preview that route: This teammate serves no routing role: give role, the one this slice serves (builder, verifier)."}), /reviewer cannot be routed\. Hattera says: Couldn't preview that route: This teammate serves no routing role/);
  assert.match(blocked({...twoEach, builder: 'Role builder, default tier standard. No pool entry can serve it now.\nExcluded: 2 needs-auth.'}), /no model in the pool can serve Hattera's builder role now \(excluded: 2 needs-auth\.\)/);
  const noHigh = {...twoEach}; delete noHigh['builder.high'];
  assert.match(blocked(noHigh), /no route preview at high risk for builder/);
  assert.match(blocked({...twoEach, 'builder.high': twoEach.builder}), /builder\.high\.txt was not asked with risk high/);
  assert.match(blocked(twoEach, {builder: 61}), /builder\.txt is 61 minutes old/);
  assert.match(blocked(twoEach, {builder: 5}), /^$/);
  assert.ok(factory.readiness('plot-book', {catalog: {...rich, instances: [{instanceId: 'eng-a', ready: true, modelsChosen: false, models: {default: '', options: []}}]}, routes: twoEach}, env).blockers.some(b => /Hattera offers no model/.test(b)));
  // A copied file: two factory roles previewed as one Hattera role is called out.
  assert.ok(factory.readiness('plot-book', {catalog: rich, routes: {...twoEach, ...both('reviewer', 'builder', ['standard', c(1, 'm-std', '$8/$40')])}}, env).warnings.some(w => /both previewed as Hattera's builder role/.test(w)));
  // Another project's lead in the list is not this project's: the report and its code do not change.
  const withOther = {...rich, bots: [...rich.bots, chief('lead-2', 'Boss', 'Elsewhere')]};
  const mine = factory.readiness('plot-book', {catalog: withOther, routes: twoEach}, env);
  assert.equal(mine.status, 'ready');
  assert.ok(!mine.lines.some(l => /Boss/.test(l)));
  // Checking readiness never writes to the project's team map.
  const team = path.join(env.FACTORY_PROJECTS_HOME, 'plot-book', 'team.md');
  assert.doesNotMatch(read(team), /lead-1|builder-0|reviewer-1/, 'ready did not record bot ids; only setup does');
});

test('the ready gate on the command line: exit codes say whether work may start', () => {
  const {spawnSync} = require('node:child_process');
  const env = tmpHome(), roles = ['builder', 'reviewer'];
  readyProject(env, 'plot-book', roles.join(','));
  const home = env.FACTORY_PROJECTS_HOME, file = path.join(home, 'catalog.json'), dir = path.join(home, 'routes');
  fs.mkdirSync(dir);
  fs.writeFileSync(file, JSON.stringify(teamIn('Plot Book', roles, [option('default', 8, 40, 'Fable 5.2')])));
  const dear = {rank: 1, id: idOf('default'), cost: '$8/$40'};
  const write = routes => { for (const [n, text] of Object.entries(routes)) fs.writeFileSync(path.join(dir, `${n}.txt`), text); };
  const run = (...args) => spawnSync(process.execPath, [path.join(REPO, 'tools/factory.cjs'), 'ready', 'plot-book', ...args], {env: {...process.env, ...env}, encoding: 'utf8'});
  const gate = (...args) => run('--catalog', file, '--routes', dir, ...args);
  assert.equal(run('--status').status, 2);
  assert.match(run('--status').stdout, /accepted nothing for this project yet/);
  write(both('builder', 'builder', ['standard', dear]));
  const blocked = gate();
  assert.equal(blocked.status, 1);
  assert.match(blocked.stdout, /BLOCKED, no work can start[\s\S]*no route preview for reviewer/);
  write(both('reviewer', 'verifier', ['standard', dear]));
  const ask = gate();
  assert.equal(ask.status, 2);
  const code = (ask.stdout.match(/--accept ([0-9a-f]{12})/) || [])[1];
  assert.ok(code, 'the report gives the code the owner\'s yes is recorded with');
  assert.match(ask.stdout, /Lead Lead: default model eng-a\/default \(the engine lists it as "Fable 5\.2"\), \$8\/\$40/);
  assert.notEqual(gate('--accept', 'abcdefabcdef').status, 0);
  assert.equal(gate('--accept', code).status, 0);
  const ok = gate();
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /READY\.[\s\S]*The owner accepted exactly this state\./);
  const status = run('--status');
  assert.equal(status.status, 0);
  assert.match(status.stdout, /- builder: eng-a\/default \("Fable 5\.2"\) at \$8\/\$40; high risk: eng-a\/default \("Fable 5\.2"\) at \$8\/\$40/);
  // An answer taken long ago is refused.
  const old = new Date(Date.now() - 3 * 3600e3);
  fs.utimesSync(path.join(dir, 'builder.txt'), old, old);
  assert.match(gate().stdout, /builder\.txt is \d+ minutes old/);
  const skill = read(path.join(REPO, 'skills/factory-write-brief/SKILL.md'));
  assert.doesNotMatch(skill, /ready gate|factory\.cjs ready/, 'the provisional gate is in no skill a lead reads');
  assert.doesNotMatch(read(path.join(REPO, 'skills/factory-onboard-project/SKILL.md')), /cheapest/);
  // The lead's instructions fit their limit with this clone's real path, not only a temporary one.
  assert.ok(Buffer.byteLength(build({}).package.agents[0].soul) < 4096);
});

test('QA is used: a bug fix starts with QA\'s failing test, and a team without QA still has valid playbooks', () => {
  const lib = factory.checkLibrary();
  assert.deepEqual(lib.errors, []);
  const steps = name => lib.playbooks[name].steps.map(s => `${s.name}:${s.fields.role || 'checks'}${s.fields.or ? `|${s.fields.or}` : ''}`);
  assert.deepEqual(steps('bugfix'), ['understand:builder', 'test-first:tester|builder', 'build:builder', 'check:checks', 'verify:tester|skip', 'review:reviewer', 'deliver:lead']);
  assert.deepEqual(steps('feature').slice(-3), ['review:reviewer', 'verify:tester|skip', 'deliver:lead']);
  assert.ok(!steps('small-change').some(s => s.includes('tester')), 'a small change is the builder alone, as the plan says');
  assert.equal(factory.DEFAULT_NAMES.tester, 'QA');
  // A step left out because the team has no QA is never silent: the result card names it.
  assert.match(read(path.join(REPO, 'skills/factory-deliver/SKILL.md')), /Steps left out: none \| <step>: <why>[\s\S]*not verified, no QA in this team/);
  assert.match(read(path.join(REPO, 'docs/formats.md')), /Steps left out: none \|/);
  // Without QA in the team the playbooks still pass; with QA they pass too.
  const env = tmpHome();
  readyProject(env, 'no-qa', 'builder,reviewer');
  readyProject(env, 'with-qa', 'builder,reviewer,tester');
  assert.match(read(path.join(env.FACTORY_PROJECTS_HOME, 'with-qa', 'team.md')), /\| tester \| QA \|/);
  // A step whose role and fallback are both missing from the team is an error.
  const pb = path.join(env.FACTORY_PROJECTS_HOME, 'no-qa', 'playbooks', 'bugfix.md');
  fs.writeFileSync(pb, read(pb).replace('| role: tester | or: builder |', '| role: tester | or: docs |'));
  assert.ok(factory.checkProject('no-qa', env).errors.some(e => /needs role "tester" or "docs", and the profile's Team has neither/.test(e)));
  assert.ok(factory.parsePlaybook('# Playbook: x\nWhen: a\nBranch: b   Base: default\nAnchor: c\nSplit: no\nRoom: fixes\nStop at: pr\n\nSteps:\n1. a | role: builder | or: builder | output: o | next: end\n\nDone: d').errors.some(e => /"or" names the step's own role/.test(e)));
});
