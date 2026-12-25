// The factory keeps content only (standards, templates, skills, role guidance, process parameters).
// Hattera owns runtime state and routing: no factory tool reads Hattera's data folder, and no bot
// instruction asks for the old routing protocol (snapshot, attestation, route, check, receipts).
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {build} = require('./build-hattera-package.cjs');

const REPO = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(f, 'utf8');
function files(dir, keep) {
  const out = [];
  for (const e of fs.readdirSync(dir, {withFileTypes: true})) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!['.pgit', '.git', 'node_modules', 'dist', 'state', 'archive'].includes(e.name)) out.push(...files(p, keep)); }
    else if (keep(p)) out.push(p);
  }
  return out;
}
const hits = (list, re) => list.flatMap(f => read(f).split('\n').map((l, i) => re.test(l) ? `${path.relative(REPO, f)}:${i + 1}: ${l.trim().slice(0, 120)}` : null).filter(Boolean));

// Variables and paths that would point a tool at Hattera's data folder. The names are assembled
// from parts so that this file passes its own scan and the slice's repository-wide grep.
const OLD_HOME = 'open' + 'mausbot', NEW_HOME = '\\.' + 'hattera', HOME_VAR = 'FACTORY_' + 'HATTERA_HOME';
const ENV_VARS = ['OMB', 'HATTERA'].map(p => p + '_DATA_' + 'DIR');
const DATA_DIR = new RegExp([OLD_HOME, NEW_HOME + '\\b', ...ENV_VARS, HOME_VAR, 'homedir\\s*\\('].join('|'));
// The removed routing protocol and its tools.
const ROUTING = /factory-route|factory-sync|provider-snapshot|opencode-discovery|slice-receipt|route-defaults|route-policy|route-identities|snapshot <project>|model-record|evidence-import|routing receipt/i;

test('no tool reads a Hattera data folder', () => {
  const tools = files(path.join(REPO, 'tools'), f => /\.(cjs|js|mjs|json)$/.test(f));
  assert.ok(tools.length > 0);
  assert.deepEqual(hits(tools, DATA_DIR), []);
});

test('no Hattera data path in any script or markdown file outside archive/', () => {
  const list = files(REPO, f => /\.(cjs|md)$/.test(f));
  assert.deepEqual(hits(list, new RegExp(`${OLD_HOME}|${HOME_VAR}|${NEW_HOME}`)), []);
});

test('the routing protocol and its tools are gone from tools/ and from everything bots read', () => {
  for (const t of ['factory-route', 'factory-sync', 'provider-snapshot', 'opencode-discovery', 'slice-receipt']) {
    assert.equal(fs.existsSync(path.join(REPO, 'tools', `${t}.cjs`)), false, `tools/${t}.cjs still present`);
  }
  const content = [path.join(REPO, 'hattera'), path.join(REPO, 'shared')].flatMap(d => files(d, f => /\.(md|json)$/.test(f)));
  assert.deepEqual(hits(content, ROUTING), []);
});

test('every tool a bot is told to run exists', () => {
  const content = [path.join(REPO, 'hattera'), path.join(REPO, 'shared')].flatMap(d => files(d, f => /\.(md|json)$/.test(f)));
  const named = new Set(content.flatMap(f => [...read(f).matchAll(/tools\/([\w.-]+\.cjs)/g)].map(m => m[1])));
  for (const n of named) assert.ok(fs.existsSync(path.join(REPO, 'tools', n)), `${n} is named in bot content but missing from tools/`);
});

test('the leads route through Hattera: route_preview and delegate', () => {
  for (const f of ['hattera/agents/lead.md', 'hattera/project/lead.md']) {
    const t = read(path.join(REPO, f));
    assert.match(t, /`route_preview\b/, f);
    assert.match(t, /`delegate\b/, f);
  }
  const de = read(path.join(REPO, 'shared/standards/dynamic-execution.md'));
  assert.match(de, /`route_preview\b/); assert.match(de, /`delegate\b/); assert.match(de, /`submit_result`/);
});

test('project bot templates use only the placeholders the lead fills in', () => {
  for (const role of ['lead', 'builder', 'verifier']) {
    const left = [...read(path.join(REPO, 'hattera/project', `${role}.md`)).matchAll(/\{\{(\w+)\}\}/g)].map(m => m[1]);
    assert.deepEqual([...new Set(left)].filter(k => !['PROJECT', 'PROJECT_PATH', 'FACTORY_ROOT'].includes(k)), [], role);
  }
});

test('the package builds with the current release and fully rendered souls', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-root-'));
  const manifest = JSON.parse(read(path.join(REPO, 'hattera/package.json')));
  const doc = build(root);
  assert.equal(doc.format, 'openmaus.package');
  assert.equal(doc.package.release, manifest.release);
  assert.match(read(path.join(REPO, 'CHANGELOG.md')), new RegExp(`^## ${manifest.release.replace(/\./g, '\\.')} `, 'm'), 'CHANGELOG has an entry for the release');
  assert.deepEqual(doc.package.agents.map(a => a.key), ['lead', 'designer', 'builder', 'verifier']);
  for (const a of doc.package.agents) {
    assert.doesNotMatch(a.soul, /\{\{\w+\}\}/, `${a.key} soul has an unfilled placeholder`);
    assert.doesNotMatch(a.soul, ROUTING, `${a.key} soul still names the routing protocol`);
    assert.ok(a.soul.includes(root.replace(/\\/g, '/')) || a.key !== 'lead', 'lead soul names the factory root');
  }
  assert.deepEqual(doc.package.agents.map(a => a.role), ['lead', 'designer', 'builder', 'verifier'], 'each bot suggests its role');
  assert.deepEqual(doc.package.agents.map(a => a.workingFolder ?? null), [null, null, 'slices/forge', 'slices/verity'], 'builder and verifier suggest a slices folder');
  assert.ok(doc.package.skills.entries.length >= 1);
  assert.doesNotMatch(doc.package.team.brief, /\{\{\w+\}\}/);
});

// P1-24: the lead reads a short role prompt and loads standards on trigger. The trigger index is the
// list under the "Read on trigger" line at the end of each lead prompt: one line per standard.
const LEADS = ['hattera/agents/lead.md', 'hattera/project/lead.md'];
const STANDARDS = fs.readdirSync(path.join(REPO, 'shared/standards')).filter(n => n.endsWith('.md')).map(n => `shared/standards/${n}`);
function triggerIndex(text) {
  const lines = text.split('\n'), at = lines.findIndex(l => /^Read on trigger\b/.test(l));
  return at < 0 ? null : {before: lines.slice(0, at).join('\n'), triggers: lines.slice(at + 1).filter(l => l.startsWith('- '))};
}
const pathsIn = line => [...line.matchAll(/`((?:shared|docs|hattera)\/[^`\s]*)`/g)].map(m => m[1]);

test('the factory lead prompt is under 3 KB', () => {
  const bytes = fs.statSync(path.join(REPO, 'hattera/agents/lead.md')).size;
  assert.ok(bytes < 3072, `hattera/agents/lead.md is ${bytes} bytes`);
});

for (const f of LEADS) test(`${f} ends with a trigger index naming each standard exactly once`, () => {
  const idx = triggerIndex(read(path.join(REPO, f)));
  assert.ok(idx, 'no "Read on trigger" line');
  assert.ok(idx.triggers.length >= STANDARDS.length);
  for (const line of idx.triggers) {
    assert.ok(pathsIn(line).length > 0, `trigger line names no file: ${line}`);
    for (const p of pathsIn(line)) assert.ok(fs.existsSync(path.join(REPO, p)), `${p} named in the trigger index does not exist`);
  }
  for (const s of STANDARDS) {
    const named = idx.triggers.filter(l => pathsIn(l).includes(s));
    assert.equal(named.length, 1, `${s} is named by ${named.length} trigger lines`);
  }
  // Nothing is required reading at session start: the role text before the index names no standard.
  for (const s of STANDARDS) assert.ok(!idx.before.includes(path.basename(s)), `the role text names ${s} up front`);
});

for (const f of LEADS) test(`${f} keeps Hattera's tool argument shapes`, () => {
  const t = read(path.join(REPO, f));
  assert.ok(t.includes('`route_preview(role | bot_id, profile: {tier, high_risk})`'), 'route_preview shape');
  assert.ok(t.includes('`delegate(bot_id | role, title, brief, selection?, tier?, effort?, high_risk?, reason?)`'), 'delegate shape');
  assert.match(t, /selection is the candidate id from the preview/);
  assert.match(t, /A tier always needs a role/);
  assert.match(t, /`submit_result`/);
});

// B6: the builder and verifier load standards on trigger too. Each prompt ends with a trigger index whose
// files exist, names no standard before it, and keeps gates-and-handoffs.md (the gates) reachable.
const WORKERS = ['hattera/agents/builder.md', 'hattera/agents/verifier.md', 'hattera/project/builder.md', 'hattera/project/verifier.md'];
for (const f of WORKERS) test(`${f} reads standards on trigger and keeps the gates reachable`, () => {
  const idx = triggerIndex(read(path.join(REPO, f)));
  assert.ok(idx, 'no "Read on trigger" line');
  for (const line of idx.triggers) {
    assert.ok(pathsIn(line).length > 0, `trigger line names no file: ${line}`);
    for (const p of pathsIn(line)) assert.ok(fs.existsSync(path.join(REPO, p)), `${p} named in the trigger index does not exist`);
  }
  for (const s of STANDARDS) assert.ok(!idx.before.includes(path.basename(s)), `the role text names ${s} up front`);
  const gates = idx.triggers.filter(l => pathsIn(l).includes('shared/standards/gates-and-handoffs.md'));
  assert.equal(gates.length, 1, 'gates-and-handoffs.md is named by exactly one trigger line');
  if (f.endsWith('verifier.md')) for (const g of ['artifacts_exist', 'diff_matches_claims', 'tests_pass']) assert.ok(idx.before.includes(g), `verifier lost the ${g} gate`);
});

test('the pack is release 2.1.1', () => {
  assert.equal(JSON.parse(read(path.join(REPO, 'hattera/package.json'))).release, '2.1.1');
});
