#!/usr/bin/env node
// Git method per project: which git command to run (git or pgit) and how a slice gets its own checkout
// (worktree or clone). A pgit repo keeps its git folder in .pgit, its wrapper refuses -C, --git-dir and
// --work-tree, and it does not use git worktrees, so pgit always means clone.
// Usage:
//   node tools/factory-git.cjs method   <repo> [--git git|pgit] [--checkout worktree|clone]
//   node tools/factory-git.cjs checkout <repo> <slice path> <branch> <base revision> [--git ...] [--checkout ...]
// `checkout` prints the slice brief's "Slice checkout" section: the git method and the exact commands.
// No network, no model calls.
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const COMMANDS = ['git', 'pgit'];
const CHECKOUTS = ['worktree', 'clone'];
const GIT_DIRS = {git: '.git', pgit: '.pgit'};
const FORBIDDEN = a => a === '-C' || /^--(git-dir|work-tree)(=|$)/.test(a);

// Validates a declared method and fills defaults: git with a worktree, pgit with a clone.
function gitMethod(declared = {}) {
  const command = declared.command ?? 'git';
  if (!COMMANDS.includes(command)) throw Error(`git command must be one of ${COMMANDS.join(', ')} (got ${JSON.stringify(command)})`);
  const checkout = declared.checkout ?? (command === 'pgit' ? 'clone' : 'worktree');
  if (!CHECKOUTS.includes(checkout)) throw Error(`checkout must be one of ${CHECKOUTS.join(', ')} (got ${JSON.stringify(checkout)})`);
  if (command === 'pgit' && checkout === 'worktree') throw Error('pgit repos use clone checkouts: git worktrees are not used in pgit repos');
  return {command, checkout};
}

// Finds the nearest folder holding .git or .pgit, the way git and the pgit wrapper search upward.
function findRepo(dir) {
  let cur = path.resolve(dir);
  for (;;) {
    const found = COMMANDS.filter(c => fs.existsSync(path.join(cur, GIT_DIRS[c])));
    if (found.length > 1) throw Error(`${cur} has both .git and .pgit; remove one so the git command is unambiguous`);
    if (found.length) return {root: cur, command: found[0]};
    const up = path.dirname(cur);
    if (up === cur) return null;
    cur = up;
  }
}

// The method for a checkout: the declared one (validated against the folder), else what the folder shows.
// A .pgit folder means pgit even without a declaration; declaring plain git there is refused, because plain
// git cannot see a .pgit repo and a git-dir flag would bypass the wrapper's identity.
function resolveMethod(dir, declared) {
  if (declared != null && (typeof declared !== 'object' || Array.isArray(declared))) throw Error('git method must be an object {command, checkout}');
  const repo = findRepo(dir);
  const m = gitMethod({command: declared?.command ?? repo?.command, checkout: declared?.checkout});
  if (repo && repo.command !== m.command) throw Error(`${repo.root} is a ${repo.command} repo (${GIT_DIRS[repo.command]} folder) but the git method says ${m.command}`);
  return m;
}

// Runs the project's git command in cwd. Never passes -C, --git-dir or --work-tree, and drops inherited
// GIT_DIR / GIT_WORK_TREE / GIT_INDEX_FILE so the folder alone decides the repository.
function runner(command) {
  gitMethod({command});
  const env = {...process.env};
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[k];
  return (cwd, args) => {
    const bad = args.find(FORBIDDEN);
    if (bad) throw Error(`${bad} is not allowed; run in the checkout folder instead`);
    const r = spawnSync(command, args, {cwd, encoding: 'utf8', env});
    const err = r.error ? `${command}: ${r.error.message}` : (r.stderr || '').trim();
    // Trim the end only: porcelain status lines start with a meaningful space (" M file").
    return {ok: r.status === 0, out: (r.stdout || '').trimEnd(), err};
  };
}

const quote = s => /^[\w@%+=:,./-]+$/.test(s) ? s : `'${String(s).replace(/'/g, `'\\''`)}'`;

// The exact commands that create a slice checkout, as [{cwd, args}] plus shell lines.
function checkoutCommands(method, {repo, slicePath, branch, base}) {
  const m = gitMethod(method);
  for (const [k, v] of Object.entries({repo, slicePath, branch, base})) if (typeof v !== 'string' || !v.trim()) throw Error(`${k} is required`);
  const repoAbs = path.resolve(repo), slice = path.resolve(slicePath);
  const steps = m.checkout === 'worktree'
    ? [{cwd: repoAbs, args: ['worktree', 'add', '-b', branch, slice, base]}]
    // A clone is made from inside its parent folder: the pgit wrapper turns the new .git into .pgit only there.
    : [{cwd: path.dirname(slice), args: ['clone', m.command === 'pgit' ? path.join(repoAbs, '.pgit') : repoAbs, path.basename(slice)]},
       {cwd: slice, args: ['checkout', '-b', branch, base]}];
  return steps.map(s => ({...s, command: m.command, line: `cd ${quote(s.cwd)} && ${m.command} ${s.args.map(quote).join(' ')}`}));
}

// The brief section text: both values and the commands, ready to paste under "## Slice checkout".
function checkoutSection(method, where) {
  const m = gitMethod(method);
  return [`Git command: ${m.command}`, `Checkout: ${m.checkout}`, 'Commands:', ...checkoutCommands(m, where).map(s => s.line)].join('\n');
}

// Checks a filled "Slice checkout" section: both values present and valid, commands that match them.
function checkSection(body) {
  const findings = [];
  const command = (body.match(/^\s*Git command:\s*(\S+)/mi) || [])[1];
  const checkout = (body.match(/^\s*Checkout:\s*(\S+)/mi) || [])[1];
  if (!command) findings.push('Slice checkout: missing "Git command: git|pgit"');
  if (!checkout) findings.push('Slice checkout: missing "Checkout: worktree|clone"');
  if (findings.length) return findings;
  let m;
  try { m = gitMethod({command, checkout}); } catch (e) { return [`Slice checkout: ${e.message}`]; }
  const words = body.split(/\s+/);
  if (words.some(FORBIDDEN)) findings.push('Slice checkout: commands must not use -C, --git-dir or --work-tree; cd into the folder instead');
  const has = re => re.test(body);
  const cmd = m.command;
  if (m.checkout === 'worktree' && !has(new RegExp(`\\b${cmd} worktree add\\b`))) findings.push(`Slice checkout: worktree checkout needs the "${cmd} worktree add" command`);
  if (m.checkout === 'clone') {
    if (!has(new RegExp(`\\b${cmd} clone\\b`))) findings.push(`Slice checkout: clone checkout needs the "${cmd} clone" command`);
    if (!has(new RegExp(`\\b${cmd} checkout -b\\b`))) findings.push(`Slice checkout: clone checkout needs the "${cmd} checkout -b <branch> <base>" command`);
  }
  if (cmd === 'pgit' && has(/(^|[\s;&|(])git /m)) findings.push('Slice checkout: a pgit project runs pgit, never plain git');
  return findings;
}

module.exports = {COMMANDS, CHECKOUTS, gitMethod, findRepo, resolveMethod, runner, checkoutCommands, checkoutSection, checkSection};

if (require.main === module) {
  const a = process.argv.slice(2);
  const flag = n => { const i = a.indexOf(n); if (i < 0) return undefined; const v = a[i + 1]; a.splice(i, 2); return v; };
  const declared = {command: flag('--git'), checkout: flag('--checkout')};
  try {
    if (a[0] === 'method' && a[1]) console.log(JSON.stringify(resolveMethod(a[1], declared)));
    else if (a[0] === 'checkout' && a.length === 5) console.log(checkoutSection(resolveMethod(a[1], declared), {repo: a[1], slicePath: a[2], branch: a[3], base: a[4]}));
    else { console.error('usage: factory-git.cjs method <repo> | checkout <repo> <slice path> <branch> <base revision>  [--git git|pgit] [--checkout worktree|clone]'); process.exit(2); }
  } catch (e) { console.error(`factory-git: ${e.message}`); process.exit(1); }
}
