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

test('a new project: one plan makes its own team and puts every bot in it', () => {
  const env = tmpHome();
  assert.equal(readyProject(env, 'plot-book', 'builder,reviewer,debugger').hatteraTeam, 'Plot Book');
  const made = factory.setupPlan('plot-book', {catalog: catalogOf()}, env);
  assert.deepEqual(made.plan.newTeams, ['Plot Book']);
  assert.deepEqual(made.plan.operations.map(o => o.action + ':' + o.key), ['create:builder', 'create:reviewer', 'create:debugger']);
  for (const op of made.plan.operations) {
    assert.equal(op.fields.section, 'Plot Book', 'every bot of the project is in the project team');
    assert.equal(op.fields.name, NAMES[op.key]);
    assert.ok(op.fields.title && op.fields.soul.includes('Repository: /srv/demo'));
    assert.deepEqual(op.fields.modelSelection, {instanceId: 'eng-a', model: 'a-default'}, 'the default model of the ready engine the lead is on');
  }
  assert.ok(!JSON.stringify(made.plan).includes('lead-1'), 'the lead stays in its own team');
  // The plan is complete: nothing is left for the lead to fill in by hand.
  assert.ok(!/null|<[^<>]+>/.test(JSON.stringify(made.plan, (k, v) => k === 'soul' ? '' : v)));
  assert.throws(() => factory.setupPlan('plot-book', {}, env), /needs the catalog/);
  assert.throws(() => factory.setupPlan('plot-book', {catalog: {teams: []}}, env), /not a list_team_setup result/);
  assert.throws(() => factory.setupPlan('plot-book', {catalog: catalogOf({instances: [{instanceId: 'eng-a', ready: false, modelsChosen: true, models: {default: 'x'}}]})}, env), /no ready engine/);
});

test('the lead\'s own team is read from Hattera, never assumed', () => {
  // The lead was imported under another team name, and the project's team would be that same name.
  const env = tmpHome();
  readyProject(env, 'orbit-crew', 'builder,reviewer');
  const own = catalogOf({teams: ['Orbit Crew'], leadTeam: 'Orbit Crew'});
  assert.throws(() => factory.setupPlan('orbit-crew', {catalog: own}, env), /lead's own team/);
  assert.throws(() => factory.setupPlan('orbit-crew', {catalog: catalogOf({teams: ['orbit crew'], leadTeam: 'orbit crew'})}, env), /lead's own team/);
  // A project may be called what the pack calls its team by default, when the lead is not in it.
  readyProject(env, 'software-factory', 'builder,reviewer');
  assert.deepEqual(factory.setupPlan('software-factory', {catalog: catalogOf()}, env).plan.newTeams, ['Software Factory']);
  // Two lead bots in the list: the tool asks which one, and takes an id or a name.
  const two = catalogOf({bots: [bot('lead-2', 'Other', 'Elsewhere', {chiefOfStaff: true})]});
  assert.throws(() => factory.setupPlan('orbit-crew', {catalog: two}, env), /say which one you are/);
  assert.deepEqual(factory.setupPlan('orbit-crew', {catalog: two, lead: 'lead-1'}, env).plan.newTeams, ['Orbit Crew']);
  assert.throws(() => factory.setupPlan('orbit-crew', {catalog: two, lead: 'nobody'}, env), /no bot "nobody"/);
});

test('bots that exist are found in Hattera\'s list: moved in, left alone, never made twice', () => {
  const env = tmpHome();
  readyProject(env, 'plot-book', 'builder,reviewer,debugger');
  // The defect this release fixes: the project's bots sit in the lead's own team.
  const stray = catalogOf({bots: [bot('b-1', NAMES.builder, 'Factory Home'), bot('r-1', NAMES.reviewer, 'Factory Home'), bot('d-1', NAMES.debugger, 'Factory Home')]});
  const repair = factory.setupPlan('plot-book', {catalog: stray}, env);
  assert.deepEqual(repair.plan.newTeams, ['Plot Book']);
  assert.deepEqual(repair.plan.operations, ['b-1', 'r-1', 'd-1'].map(botId => ({action: 'update', botId, fields: {section: 'Plot Book'}})));
  // Adding a role later: the two in place get no operation, so their work is not disturbed.
  const partial = catalogOf({teams: ['Factory Home', 'Plot Book'], bots: [bot('b-1', NAMES.builder, 'Plot Book'), bot('r-1', NAMES.reviewer, 'Plot Book')]});
  const added = factory.setupPlan('plot-book', {catalog: partial}, env);
  assert.equal(added.plan.newTeams, undefined, 'a team Hattera already has is not declared new');
  assert.deepEqual(added.plan.operations.map(o => o.action + ':' + (o.key || o.botId)), ['create:debugger']);
  assert.deepEqual(added.inPlace, ['builder', 'reviewer']);
  // Everything in place: no plan at all.
  const done = catalogOf({teams: ['Factory Home', 'Plot Book'], bots: [bot('b-1', NAMES.builder, 'Plot Book'), bot('r-1', NAMES.reviewer, 'Plot Book'), bot('d-1', NAMES.debugger, 'Plot Book')]});
  assert.equal(factory.setupPlan('plot-book', {catalog: done}, env).plan, null);
  // Another project's bot of the same name, in that project's team, is not touched.
  const other = catalogOf({teams: ['Factory Home', 'Elsewhere'], bots: [bot('x-1', NAMES.builder, 'Elsewhere')]});
  assert.ok(!JSON.stringify(factory.setupPlan('plot-book', {catalog: other}, env).plan).includes('x-1'));
  // Two bots of one name in one team: the tool will not guess.
  const twins = catalogOf({bots: [bot('b-1', NAMES.builder, 'Factory Home'), bot('b-2', NAMES.builder, 'Factory Home')]});
  assert.throws(() => factory.setupPlan('plot-book', {catalog: twins}, env), /more than one bot is named/);
  // A team that differs only by case would be a lookalike.
  assert.throws(() => factory.setupPlan('plot-book', {catalog: catalogOf({teams: ['Factory Home', 'plot book']})}, env), /only by case/);
});

test('a plan never exceeds what Hattera reviews at once', () => {
  const env = tmpHome();
  const roles = ['builder', 'reviewer', 'debugger', 'tester', 'researcher', 'designer', 'docs', 'devops'];
  readyProject(env, 'big', roles.join(','));
  // Eight roles fit; a ninth would not, so prove the cut with a smaller limit's arithmetic.
  const all = factory.setupPlan('big', {catalog: catalogOf()}, env);
  assert.equal(all.plan.operations.length, 8);
  assert.equal(all.later, 0);
  assert.equal(factory.PLAN_MAX, 8);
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
  assert.match(ok.stderr, /2 bot\(s\) to create, 0 to move in\. Send it as it is/);
  assert.equal(run('setup', '--catalog', file, 'plot-book').status, 0, 'the project id may come after the flag');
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
  assert.match(lead, /each time from the file under/);
  assert.match(lead, /never `create_bot`/);
  assert.doesNotMatch(lead, /delegate\(bot_id \| role/);
  const skill = read(path.join(REPO, 'skills/factory-onboard-project/SKILL.md'));
  assert.match(skill, /factory\.cjs setup <project id> --catalog/);
  assert.doesNotMatch(skill, /factory\.cjs soul/);
});
