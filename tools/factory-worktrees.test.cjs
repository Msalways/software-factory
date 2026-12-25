const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {spawnSync} = require('node:child_process');
const W = require('./factory-worktrees.cjs');

// origin (bare) + clone with worktrees in several states
function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-'));
  const g = (cwd, ...a) => { const r = spawnSync('git', a, {cwd, encoding: 'utf8'}); if (r.status) throw Error(a.join(' ') + ': ' + r.stderr); return r.stdout.trim(); };
  const origin = path.join(root, 'origin.git'), repo = path.join(root, 'repo');
  g(root, 'init', '-q', '--bare', '-b', 'main', origin);
  g(root, 'clone', '-q', origin, repo);
  for (const [k, v] of [['user.email', 't@t'], ['user.name', 't'], ['core.autocrlf', 'false']]) g(repo, 'config', k, v);
  fs.writeFileSync(path.join(repo, 'a'), '1'); g(repo, 'add', '.'); g(repo, 'commit', '-qm', 'base'); g(repo, 'push', '-q', '-u', 'origin', 'main');
  const wt = name => { const p = path.join(root, name); g(repo, 'worktree', 'add', '-q', '-b', name, p); return p; };
  const commit = (p, f, date) => { fs.writeFileSync(path.join(p, f), f); g(p, 'add', '.');
    spawnSync('git', ['commit', '-qm', f], {cwd: p, env: {...process.env, ...(date ? {GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date} : {})}}); };
  // merged: committed, pushed, merged into main
  const merged = wt('merged'); commit(merged, 'm'); g(merged, 'push', '-q', 'origin', 'merged');
  g(repo, 'merge', '-q', '--ff-only', 'merged'); g(repo, 'push', '-q', 'origin', 'main');
  // dirty: merged base but uncommitted change
  const dirty = wt('dirty'); fs.writeFileSync(path.join(dirty, 'x'), 'x');
  // unpushed: local commit only
  const unpushed = wt('unpushed'); commit(unpushed, 'u');
  // stale: pushed, unmerged, old
  const stale = wt('stale'); commit(stale, 's', '2020-01-01T00:00:00Z'); g(stale, 'push', '-q', 'origin', 'stale');
  return {repo, merged, dirty, unpushed, stale};
}

test('classifies merged, dirty, unpushed and stale worktrees', () => {
  const s = setup();
  const by = Object.fromEntries(W.inspect(s.repo).map(e => [e.branch, e]));
  assert.equal(by.merged.class, 'remove');
  assert.equal(by.dirty.class, 'keep');
  assert.equal(by.unpushed.class, 'keep');
  assert.match(by.unpushed.reasons.join(), /not on any remote/);
  assert.equal(by.stale.class, 'stale');
});

test('clean is a dry run by default and only removes safe targets with --apply', () => {
  const s = setup();
  const dry = W.clean(s.repo, {});
  assert.equal(dry.applied, false);
  assert.ok(fs.existsSync(s.merged));
  assert.deepEqual(dry.actions.map(a => a.branch), ['merged']);
  const done = W.clean(s.repo, {apply: true, deleteBranch: true});
  assert.ok(!fs.existsSync(s.merged));
  assert.match(done.actions[0].steps.join(), /deleted branch merged/);
  for (const p of [s.dirty, s.unpushed, s.stale]) assert.ok(fs.existsSync(p));
  W.clean(s.repo, {apply: true, includeStale: true});
  assert.ok(!fs.existsSync(s.stale));
  assert.ok(fs.existsSync(s.dirty) && fs.existsSync(s.unpushed));
});

// Clone-kind slice checkouts, for a pgit repo (fake pgit shim on PATH) and for a plain git repo set to clone.
const {installFakePgit, sh} = require('./test-support-pgit.cjs');
const {checkoutCommands} = require('./factory-git.cjs');
const shim = installFakePgit();
for (const k of ['AUTHOR', 'COMMITTER']) { process.env[`GIT_${k}_NAME`] ??= 't'; process.env[`GIT_${k}_EMAIL`] ??= 't@t'; }

// origin (bare, stands in for GitHub) <- repo <- clones in slices/, one per state.
function cloneSetup(command) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `wt-clone-${command}-`));
  const origin = path.join(root, 'origin.git'), repo = path.join(root, 'repo'), slices = path.join(root, 'slices');
  sh('git', ['init', '-q', '--bare', '-b', 'main', origin], root);
  sh(command, ['clone', '-q', origin, 'repo'], root);
  const r = (...a) => sh(command, a, repo);
  fs.writeFileSync(path.join(repo, 'a'), '1'); r('add', '.'); r('commit', '-qm', 'base'); r('push', '-q', '-u', 'origin', 'main');
  const base = r('rev-parse', 'HEAD');
  fs.mkdirSync(slices);
  const clone = name => {
    const p = path.join(slices, name);
    for (const s of checkoutCommands({command, checkout: 'clone'}, {repo, slicePath: p, branch: name, base})) sh(s.command, s.args, s.cwd);
    return p;
  };
  const c = (p, ...a) => sh(command, a, p);
  const commit = (p, f, date) => { fs.writeFileSync(path.join(p, f), f); c(p, 'add', '.'); sh(command, ['commit', '-qm', f], p, date ? {GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date} : undefined); };
  // merged: committed, pushed to the repo, merged into main there, main pushed on.
  const merged = clone('merged'); commit(merged, 'm'); c(merged, 'push', '-q', 'origin', 'merged');
  r('merge', '-q', '--ff-only', 'merged'); r('push', '-q', 'origin', 'main');
  const dirty = clone('dirty'); fs.writeFileSync(path.join(dirty, 'x'), 'x');
  const unpushed = clone('unpushed'); commit(unpushed, 'u');
  const stale = clone('stale'); commit(stale, 's', '2020-01-01T00:00:00Z'); c(stale, 'push', '-q', 'origin', 'stale');
  // A clone loses its stash and its other local branches when deleted, so both keep it.
  const stash = clone('stash'); fs.writeFileSync(path.join(stash, 'a'), 'changed'); c(stash, 'stash', '-q');
  const side = clone('side'); c(side, 'checkout', '-q', '-b', 'side-work'); commit(side, 'w'); c(side, 'checkout', '-q', 'side');
  // A clone of another repository in the same folder is not this project's.
  sh('git', ['init', '-q', path.join(slices, 'foreign')], root);
  return {root, repo, slices, merged, dirty, unpushed, stale, stash, side, r};
}

for (const command of ['pgit', 'git']) {
  const opts = command === 'git' ? {checkout: 'clone'} : {};

  test(`${command} clone checkouts: classified merged, dirty, unpushed, stale, stash and side branch`, () => {
    const s = cloneSetup(command);
    if (command === 'pgit') assert.ok(fs.existsSync(path.join(s.repo, '.pgit')) && fs.existsSync(path.join(s.merged, '.pgit')));
    const before = shim.calls().length;
    const items = W.inspect(s.repo, {...opts, slices: s.slices});
    const by = Object.fromEntries(items.map(e => [path.basename(e.path), e]));
    assert.deepEqual(Object.keys(by).sort(), ['dirty', 'merged', 'side', 'stale', 'stash', 'unpushed']);
    assert.ok(items.every(e => e.kind === 'clone' && e.command === command));
    assert.equal(by.merged.class, 'remove');
    assert.match(by.merged.reasons.join(), /ancestor of origin\/main/);
    assert.equal(by.dirty.class, 'keep');
    assert.equal(by.unpushed.class, 'keep');
    assert.match(by.unpushed.reasons.join(), /not on any remote/);
    assert.equal(by.stale.class, 'stale');
    assert.equal(by.stash.class, 'keep');
    assert.match(by.stash.reasons.join(), /stashed changes/);
    assert.equal(by.side.class, 'keep');
    assert.match(by.side.reasons.join(), /1 commit\(s\) not on any remote/);
    if (command === 'pgit') assert.ok(shim.calls().length > before && shim.calls().slice(before).every(c => !/ -C | --git-dir| --work-tree/.test(c)));
  });

  test(`${command} clone checkouts: dry run by default; --apply removes only safe clones and safe-deletes the repo branch`, () => {
    const s = cloneSetup(command);
    const o = {...opts, slices: s.slices};
    const dry = W.clean(s.repo, o);
    assert.equal(dry.applied, false);
    assert.deepEqual(dry.actions.map(a => [path.basename(a.path), a.steps.join()]), [['merged', 'would remove clone']]);
    assert.ok(fs.existsSync(s.merged));
    const done = W.clean(s.repo, {...o, apply: true, deleteBranch: true});
    assert.deepEqual(done.actions.map(a => a.steps.join()), ['removed clone,deleted branch merged']);
    assert.ok(!fs.existsSync(s.merged));
    assert.equal(spawnSync(command, ['rev-parse', '--verify', '-q', 'refs/heads/merged'], {cwd: s.repo}).status, 1);
    for (const p of [s.dirty, s.unpushed, s.stale, s.stash, s.side]) assert.ok(fs.existsSync(p));
    W.clean(s.repo, {...o, apply: true, includeStale: true});
    assert.ok(!fs.existsSync(s.stale));
    for (const p of [s.dirty, s.unpushed, s.stash, s.side]) assert.ok(fs.existsSync(p));
    assert.ok(fs.existsSync(path.join(s.slices, 'foreign')));
  });
}

test('a clone that changes between listing and deletion is kept', () => {
  const s = cloneSetup('pgit');
  const entry = W.inspect(s.repo, {slices: s.slices}).find(e => e.path === s.merged);
  assert.equal(entry.class, 'remove');
  // New work lands after the listing: staged change, then a new unpushed commit.
  fs.writeFileSync(path.join(s.merged, 'late'), 'x'); sh('pgit', ['add', '.'], s.merged);
  assert.match(W.removeClone(entry).step, /kept clone: changed since listing \(1 uncommitted change/);
  sh('pgit', ['commit', '-qm', 'late'], s.merged);
  assert.match(W.removeClone(entry).step, /kept clone: changed since listing \(1 commit\(s\) not on any remote/);
  assert.ok(fs.existsSync(s.merged));
});

test('a pgit repo needs --slices; plain git worktree behaviour is unchanged and the CLI reports clones', () => {
  const s = cloneSetup('pgit');
  assert.throws(() => W.inspect(s.repo, {}), /uses pgit with clone checkouts: pass --slices/);
  assert.throws(() => W.inspect(s.repo, {git: 'git'}), /is a pgit repo/);
  const cli = spawnSync(process.execPath, [path.join(__dirname, 'factory-worktrees.cjs'), 'list', s.repo, '--slices', s.slices], {encoding: 'utf8'});
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /^remove clone {4}merged /m);
  const bad = spawnSync(process.execPath, [path.join(__dirname, 'factory-worktrees.cjs'), 'list', s.repo], {encoding: 'utf8'});
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /pass --slices/);
});
