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

test('every project has its own Hattera team, and the setup plan puts every bot in it', () => {
  const env = tmpHome();
  const made = factory.init('plot-book', {repo: '/srv/demo', roles: 'builder,reviewer,debugger'}, env);
  assert.equal(made.hatteraTeam, 'Plot Book');
  const profile = path.join(made.home, 'profile.md'), team = path.join(made.home, 'team.md');
  fs.writeFileSync(profile, read(profile).split('\n').filter(l => !/<[^<>]{2,}>/.test(l) || /^Repo:/.test(l)).join('\n').replace(/^Repo:.*$/m, 'Repo: /srv/demo   Default branch: main   Confidential: no').replace('## Checks\n', '## Checks\n- tests: make test\n'));
  assert.deepEqual(factory.checkProject('plot-book', env).errors, []);

  const {plan} = factory.setupPlan('plot-book', {}, env);
  assert.deepEqual(plan.newTeams, ['Plot Book']);
  assert.deepEqual(plan.operations.map(o => o.action + ':' + o.key), ['create:builder', 'create:reviewer', 'create:debugger']);
  for (const op of plan.operations) {
    assert.equal(op.fields.section, 'Plot Book', 'every bot of the project is in the project team');
    assert.equal(op.fields.name, factory.DEFAULT_NAMES[op.key]);
    assert.ok(op.fields.title && op.fields.soul.includes('Repository: /srv/demo'));
    assert.equal(op.fields.modelSelection, null, 'the model is the lead\'s to fill in from list_team_setup');
  }
  assert.ok(!plan.operations.some(o => o.key === 'lead'), 'the lead stays in its own team');

  // Bots that exist are moved into the team, not created again; an existing team is not declared new.
  const again = factory.setupPlan('plot-book', {have: 'builder=b-1,reviewer=r-1', teamExists: true}, env).plan;
  assert.equal(again.newTeams, undefined);
  assert.deepEqual(again.operations.slice(0, 2), [{action: 'update', botId: 'b-1', fields: {section: 'Plot Book'}}, {action: 'update', botId: 'r-1', fields: {section: 'Plot Book'}}]);
  assert.equal(again.operations[2].action, 'create');
  assert.throws(() => factory.setupPlan('plot-book', {have: 'tester=t-1'}, env), /not in this project's team/);

  // No team line, or the lead's own team: the project fails its check and no plan is made.
  const saved = read(team);
  fs.writeFileSync(team, saved.replace(/^Hattera team:.*\n/m, ''));
  assert.ok(factory.checkProject('plot-book', env).errors.some(e => /"Hattera team:" line is missing/.test(e)));
  assert.throws(() => factory.setupPlan('plot-book', {}, env), /does not pass its check/);
  fs.writeFileSync(team, saved.replace(/^Hattera team:.*$/m, 'Hattera team: software factory'));
  assert.ok(factory.checkProject('plot-book', env).errors.some(e => /lead's own team/.test(e)));
  assert.throws(() => factory.init('x', {repo: '/x', team: 'Software Factory'}, env), /lead's own team/);
  assert.throws(() => factory.init('y', {repo: '/x', team: 'n'.repeat(61)}, env), /limit is 60/);
});
