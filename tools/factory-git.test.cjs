const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {spawnSync} = require('node:child_process');
const G = require('./factory-git.cjs');
const {checkBrief} = require('./factory-brief.cjs');
const {installFakePgit, sh} = require('./test-support-pgit.cjs');

const shim = installFakePgit();
const tmp = p => fs.mkdtempSync(path.join(os.tmpdir(), p));
const CLI = path.join(__dirname, 'factory-git.cjs');

test('git method: defaults, pgit implies clone, invalid values are refused', () => {
  assert.deepEqual(G.gitMethod(), {command: 'git', checkout: 'worktree'});
  assert.deepEqual(G.gitMethod({command: 'pgit'}), {command: 'pgit', checkout: 'clone'});
  assert.deepEqual(G.gitMethod({command: 'git', checkout: 'clone'}), {command: 'git', checkout: 'clone'});
  assert.throws(() => G.gitMethod({command: 'pgit', checkout: 'worktree'}), /pgit repos use clone checkouts/);
  assert.throws(() => G.gitMethod({command: 'hg'}), /git command must be one of git, pgit/);
  assert.throws(() => G.gitMethod({checkout: 'copy'}), /checkout must be one of worktree, clone/);
});

test('a .pgit folder is recognised without a record; a contradicting declaration is refused', () => {
  const root = tmp('gm-'), plain = path.join(root, 'plain'), personal = path.join(root, 'personal');
  fs.mkdirSync(plain); fs.mkdirSync(personal);
  // pgit init turns every child .git of its folder into .pgit (like the wrapper), so the plain repo comes after.
  sh('pgit', ['init', '-q', 'personal'], root);
  sh('git', ['init', '-q'], plain);
  assert.ok(fs.existsSync(path.join(personal, '.pgit')) && !fs.existsSync(path.join(personal, '.git')));
  fs.mkdirSync(path.join(personal, 'src'));
  assert.deepEqual(G.resolveMethod(path.join(personal, 'src')), {command: 'pgit', checkout: 'clone'});
  assert.deepEqual(G.resolveMethod(plain), {command: 'git', checkout: 'worktree'});
  assert.deepEqual(G.resolveMethod(plain, {checkout: 'clone'}), {command: 'git', checkout: 'clone'});
  assert.throws(() => G.resolveMethod(personal, {command: 'git'}), /is a pgit repo \(\.pgit folder\) but the git method says git/);
  assert.throws(() => G.resolveMethod(plain, {command: 'pgit'}), /is a git repo/);
  assert.throws(() => G.resolveMethod(plain, 'pgit'), /must be an object/);
  fs.mkdirSync(path.join(plain, '.pgit'));
  assert.throws(() => G.resolveMethod(plain), /both \.git and \.pgit/);
  // The root cause the method fixes: plain git cannot see a .pgit repo.
  assert.notEqual(spawnSync('git', ['rev-parse', '--is-inside-work-tree'], {cwd: personal}).status, 0);
});

test('the runner sets cwd, refuses folder-override flags and ignores an inherited GIT_DIR', () => {
  const root = tmp('gm-run-');
  sh('pgit', ['init', '-q', 'r'], root);
  const r = path.join(root, 'r'), run = G.runner('pgit');
  for (const bad of [['-C', r, 'status'], ['--git-dir=x', 'status'], ['--work-tree', r, 'status']])
    assert.throws(() => run(r, bad), /is not allowed; run in the checkout folder instead/);
  process.env.GIT_DIR = path.join(root, 'nowhere');
  try { assert.equal(run(r, ['rev-parse', '--is-inside-work-tree']).out, 'true'); }
  finally { delete process.env.GIT_DIR; }
  assert.ok(shim.calls().every(c => !/ -C | --git-dir| --work-tree/.test(c)));
  assert.throws(() => G.runner('svn'), /git command must be one of/);
});

test('checkout commands: worktree for git, pgit clone then checkout -b for pgit; they run as written', () => {
  const root = tmp('gm-co-'), slices = path.join(root, 'slices');
  fs.mkdirSync(slices);
  sh('pgit', ['init', '-q', '-b', 'main', 'repo'], root);
  const repo = path.join(root, 'repo');
  fs.writeFileSync(path.join(repo, 'a'), '1'); sh('pgit', ['add', '.'], repo); sh('pgit', ['commit', '-qm', 'base'], repo);
  const base = sh('pgit', ['rev-parse', 'HEAD'], repo);
  const steps = G.checkoutCommands({command: 'pgit'}, {repo, slicePath: path.join(slices, 's1'), branch: 'worker/s1', base});
  assert.deepEqual(steps.map(s => [s.command, s.args[0]]), [['pgit', 'clone'], ['pgit', 'checkout']]);
  assert.equal(steps[0].cwd, slices);
  assert.equal(steps[0].args[1], path.join(repo, '.pgit'));
  for (const s of steps) sh(s.command, s.args, s.cwd);
  const s1 = path.join(slices, 's1');
  assert.ok(fs.existsSync(path.join(s1, '.pgit')) && !fs.existsSync(path.join(s1, '.git')));
  assert.equal(sh('pgit', ['rev-parse', '--abbrev-ref', 'HEAD'], s1), 'worker/s1');
  assert.equal(sh('pgit', ['status', '--porcelain'], s1), '');
  const wt = G.checkoutCommands({}, {repo: '/r', slicePath: '/s/one two', branch: 'b', base: 'abc'});
  assert.equal(wt.length, 1);
  assert.equal(wt[0].line, `cd /r && git worktree add -b b '/s/one two' abc`);
  assert.throws(() => G.checkoutCommands({}, {repo: '/r', slicePath: '/s', branch: '', base: 'abc'}), /branch is required/);
});

test('the printed Slice checkout section passes the brief check; wrong or missing commands fail it', () => {
  const section = G.checkoutSection({command: 'pgit'}, {repo: '/p/repo', slicePath: '/p/slices/s1', branch: 'w/s1', base: 'abc123'});
  assert.match(section, /^Git command: pgit\nCheckout: clone\nCommands:\ncd \/p\/slices && pgit clone \/p\/repo\/\.pgit s1\ncd \/p\/slices\/s1 && pgit checkout -b w\/s1 abc123$/);
  assert.deepEqual(G.checkSection(section), []);
  assert.deepEqual(G.checkSection(G.checkoutSection({}, {repo: '/r', slicePath: '/s', branch: 'b', base: 'c'})), []);
  const bad = [
    ['Checkout: clone\npgit clone x y', /missing "Git command/],
    ['Git command: pgit\npgit clone x y', /missing "Checkout/],
    ['Git command: pgit\nCheckout: worktree\npgit worktree add x', /pgit repos use clone checkouts/],
    ['Git command: pgit\nCheckout: clone\ncd x && pgit clone a b', /checkout -b/],
    ['Git command: pgit\nCheckout: clone\npgit checkout -b b c', /needs the "pgit clone" command/],
    ['Git command: pgit\nCheckout: clone\npgit clone a b\npgit checkout -b b c\ngit status', /never plain git/],
    ['Git command: git\nCheckout: worktree\ngit -C /r worktree add x', /must not use -C/],
    ['Git command: git\nCheckout: worktree\ngit clone a b', /needs the "git worktree add" command/],
  ];
  for (const [body, re] of bad) assert.match(G.checkSection(body).join('\n'), re, body);
  // Through the brief gate: the section is required and validated.
  const brief = n => `## ${n}\n` + (n === 'Slice checkout' ? section : 'Filled for the test.') + '\n';
  const names = require('./factory-brief.cjs').REQUIRED;
  assert.equal(checkBrief(names.map(brief).join('\n')).pass, true);
  const wrong = names.map(n => n === 'Slice checkout' ? '## Slice checkout\nGit command: git\nCheckout: worktree\nmake a copy\n' : brief(n)).join('\n');
  assert.deepEqual(checkBrief(wrong).findings, ['Slice checkout: worktree checkout needs the "git worktree add" command']);
});

test('CLI prints the method and the brief section, and exits 1 on a contradiction, 2 on bad usage', () => {
  const root = tmp('gm-cli-');
  sh('pgit', ['init', '-q', 'r'], root);
  const r = path.join(root, 'r');
  const m = spawnSync(process.execPath, [CLI, 'method', r], {encoding: 'utf8'});
  assert.equal(m.status, 0, m.stderr);
  assert.deepEqual(JSON.parse(m.stdout), {command: 'pgit', checkout: 'clone'});
  const c = spawnSync(process.execPath, [CLI, 'checkout', r, path.join(root, 's', 'one'), 'w/one', 'abc'], {encoding: 'utf8'});
  assert.equal(c.status, 0, c.stderr);
  assert.deepEqual(G.checkSection(c.stdout), []);
  assert.equal(spawnSync(process.execPath, [CLI, 'method', r, '--git', 'git'], {encoding: 'utf8'}).status, 1);
  assert.equal(spawnSync(process.execPath, [CLI, 'nope'], {encoding: 'utf8'}).status, 2);
});
