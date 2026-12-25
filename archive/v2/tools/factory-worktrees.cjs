#!/usr/bin/env node
// Slice checkout janitor (gates-and-handoffs.md, "Cleanup"). Keeps slice checkouts from piling up on disk.
// A slice checkout is a worktree or a clone, per the project's git method (factory-git.cjs).
// Usage:
//   node tools/factory-worktrees.cjs list  <repo> [--slices <folder>] [--git git|pgit] [--checkout worktree|clone] [--base main] [--stale-days 7] [--gh] [--json]
//   node tools/factory-worktrees.cjs clean <repo> [same options] [--include-stale] [--delete-branch] [--apply]
// Lists every worktree of <repo> except the main one, and every clone of <repo> directly inside --slices
// (a clone belongs to <repo> when its origin is <repo> or its .git/.pgit folder). Clone checkouts need --slices.
// The git command is the declared one, else what <repo> shows (a .pgit folder means pgit). It always runs
// with cwd set, never with -C, --git-dir or --work-tree.
// Classification:
//   remove  clean tree, nothing unpushed, branch merged into base (ancestor, or merged PR with --gh)
//   stale   clean tree, nothing unpushed, not merged, no commit for --stale-days. Removed only with --include-stale
//   keep    dirty tree, unpushed commits, a stash (clones), locked, or recently active. Never removed by this tool
// "Unpushed" for a worktree: HEAD has commits on no remote. For a clone: any local branch or HEAD has commits
// on no remote, since removing a clone deletes its branches too.
// clean is a dry run unless --apply. It never uses --force: git refuses to remove a dirty worktree, and a clone
// is checked again right before its folder is deleted and kept if anything changed.
// --delete-branch uses `<git> branch -d` (safe delete) in <repo>, never -D. Removing a checkout keeps the branch in <repo>.
// No model calls. FACTORY_GH overrides the gh executable path. --gh asks the GitHub CLI whether the branch's PR was merged (squash merges are not ancestors).
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {resolveMethod, findRepo, runner} = require('./factory-git.cjs');

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, {cwd, encoding: 'utf8'});
  return {ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || '').trim()};
}
const samePath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const real = p => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };

function worktrees(repo, git = runner('git')) {
  const r = git(repo, ['worktree', 'list', '--porcelain']);
  if (!r.ok) throw Error(`not a git repository: ${repo}: ${r.err}`);
  const out = []; let cur = null;
  for (const line of r.out.split(/\r?\n/)) {
    if (line.startsWith('worktree ')) { cur = {path: line.slice(9)}; out.push(cur); }
    else if (!cur) continue;
    else if (line.startsWith('HEAD ')) cur.head = line.slice(5);
    else if (line.startsWith('branch ')) cur.branch = line.slice(7).replace(/^refs\/heads\//, '');
    else if (line === 'detached') cur.detached = true;
    else if (line.startsWith('locked')) cur.locked = line.slice(6).trim() || true;
    else if (line.startsWith('prunable')) cur.prunable = line.slice(8).trim() || true;
  }
  return out;
}

function baseRef(git, repo, base) {
  for (const ref of [`origin/${base}`, base]) if (git(repo, ['rev-parse', '--verify', '-q', ref]).ok) return ref;
  return null;
}

// The repo's method plus its runner. Clone checkouts are only found through the slices folder.
function setup(repo, opts) {
  const method = resolveMethod(repo, opts.git || opts.checkout ? {command: opts.git, checkout: opts.checkout} : undefined);
  if (method.checkout === 'clone' && !opts.slices) throw Error(`${repo} uses ${method.command} with clone checkouts: pass --slices <folder> (the project's slices folder)`);
  return {method, git: runner(method.command)};
}

// Clones of repo directly inside the slices folder. Each runs its own git command (a .pgit folder means pgit).
function clones(repo, slices) {
  if (!fs.existsSync(slices) || !fs.statSync(slices).isDirectory()) throw Error(`slices folder not found: ${slices}`);
  const sources = new Set(['', '.git', '.pgit'].map(d => real(path.join(repo, d))));
  const out = [];
  for (const d of fs.readdirSync(slices, {withFileTypes: true})) {
    if (!d.isDirectory()) continue;
    const dir = path.join(slices, d.name), found = findRepo(dir);
    if (!found || !samePath(found.root, dir)) continue;
    const git = runner(found.command);
    const origin = git(dir, ['remote', 'get-url', 'origin']);
    if (!origin.ok || !sources.has(real(path.resolve(dir, origin.out.replace(/^file:\/\//, ''))))) continue;
    const head = git(dir, ['rev-parse', 'HEAD']), branch = git(dir, ['symbolic-ref', '-q', '--short', 'HEAD']);
    out.push({path: dir, kind: 'clone', command: found.command, head: head.ok ? head.out : null, branch: branch.ok ? branch.out : null, detached: !branch.ok});
  }
  return out;
}

// Dirty, unpushed and stash state of one checkout, run in the checkout itself.
function localState(w) {
  const git = runner(w.command), s = {reasons: []};
  const st = git(w.path, ['status', '--porcelain']);
  s.dirty = !st.ok || st.out.length > 0;
  if (s.dirty) s.reasons.push(st.ok ? `${st.out.split(/\r?\n/).length} uncommitted change(s)` : 'status failed');
  // unpushed: commits not on any remote (covers "no upstream"). A clone's own branches go with it, so count them all.
  const un = git(w.path, ['rev-list', '--count', 'HEAD', ...(w.kind === 'clone' ? ['--branches'] : []), '--not', '--remotes']);
  s.unpushed = un.ok ? Number(un.out) : null;
  if (s.unpushed) s.reasons.push(`${s.unpushed} commit(s) not on any remote`);
  if (s.unpushed === null) s.reasons.push('could not count unpushed commits');
  if (w.kind === 'clone' && git(w.path, ['rev-parse', '-q', '--verify', 'refs/stash']).ok) { s.dirty = true; s.reasons.push('has stashed changes'); }
  s.safe = !s.dirty && s.unpushed === 0;
  return s;
}

function inspect(repo, opts = {}) {
  const base = opts.base || 'main', staleDays = opts.staleDays ?? 7;
  const {method, git} = setup(repo, opts);
  const all = worktrees(repo, git), main = all[0];
  const list = [...all.slice(1).map(w => ({...w, kind: 'worktree', command: method.command})), ...(opts.slices ? clones(repo, path.resolve(opts.slices)) : [])];
  const bref = baseRef(git, repo, base);
  const now = Date.now();
  return list.map(w => {
    const e = {path: w.path, kind: w.kind, command: w.command, branch: w.branch || null, head: w.head, reasons: []};
    if (w.prunable) { e.class = 'remove'; e.reasons.push(`missing on disk (${w.prunable})`); e.prunableOnly = true; return e; }
    if (w.locked) { e.class = 'keep'; e.reasons.push('locked'); return e; }
    if (samePath(w.path, main.path)) { e.class = 'keep'; e.reasons.push('main worktree'); return e; }
    if (!w.head) { e.class = 'keep'; e.reasons.push('no commit checked out'); return e; }
    const st = localState(w);
    Object.assign(e, {dirty: st.dirty, unpushed: st.unpushed}); e.reasons.push(...st.reasons);
    const ts = Number(runner(w.command)(w.path, ['log', '-1', '--format=%ct', 'HEAD']).out) * 1000;
    e.lastCommit = ts ? new Date(ts).toISOString() : null;
    e.idleDays = ts ? Math.floor((now - ts) / 86400e3) : null;
    // Merged is decided in the repo: a clone's commit counts only once the repo has it under the base branch.
    e.merged = false;
    if (bref && git(repo, ['merge-base', '--is-ancestor', w.head, bref]).ok) { e.merged = true; e.mergedVia = `ancestor of ${bref}`; }
    if (!e.merged && opts.gh && w.branch) {
      const pr = run(process.env.FACTORY_GH || 'gh', ['pr', 'list', '--head', w.branch, '--state', 'merged', '--json', 'number', '--limit', '1'], repo);
      if (pr.ok) { try { const n = JSON.parse(pr.out)[0]; if (n) { e.merged = true; e.mergedVia = `PR #${n.number} merged`; } } catch {} }
      else e.reasons.push('gh check failed');
    }
    if (st.safe && e.merged) { e.class = 'remove'; e.reasons.push(e.mergedVia); }
    else if (st.safe && e.idleDays !== null && e.idleDays >= staleDays) { e.class = 'stale'; e.reasons.push(`unmerged, idle ${e.idleDays} day(s)`); }
    else { e.class = 'keep'; if (st.safe) e.reasons.push(e.idleDays === null ? 'activity unknown' : `active (idle ${e.idleDays} day(s))`); }
    return e;
  });
}

// No git command removes a clone, so it is checked again right before its folder is deleted: a dirty tree,
// unpushed commits, a stash or a moved HEAD since the listing keeps it (the clone form of git's refusal).
function removeClone(e) {
  const now = localState({path: e.path, kind: 'clone', command: e.command});
  const head = runner(e.command)(e.path, ['rev-parse', 'HEAD']);
  if (!now.safe || !head.ok || head.out !== e.head) return {ok: false, step: `kept clone: changed since listing (${now.reasons.join('; ') || 'HEAD moved'})`};
  fs.rmSync(e.path, {recursive: true});
  return {ok: true, step: 'removed clone'};
}

function clean(repo, opts = {}) {
  const {git} = setup(repo, opts);
  const items = inspect(repo, opts);
  const targets = items.filter(e => e.class === 'remove' || (opts.includeStale && e.class === 'stale'));
  const actions = [];
  for (const e of targets) {
    const a = {path: e.path, kind: e.kind, branch: e.branch, class: e.class, steps: []};
    if (!opts.apply) { a.steps.push(e.prunableOnly ? 'would prune record' : `would remove ${e.kind}`); if (opts.deleteBranch && e.branch) a.steps.push(`would delete branch ${e.branch} (safe)`); actions.push(a); continue; }
    if (e.prunableOnly) a.ok = true;
    else if (e.kind === 'worktree') {
      const r = git(repo, ['worktree', 'remove', e.path]); // no --force: git refuses dirty trees
      a.steps.push(r.ok ? 'removed worktree' : `remove failed: ${r.err}`); a.ok = r.ok;
    } else { const r = removeClone(e); a.ok = r.ok; a.steps.push(r.step); }
    if (a.ok && opts.deleteBranch && e.branch) {
      if (e.kind === 'clone' && !git(repo, ['rev-parse', '--verify', '-q', `refs/heads/${e.branch}`]).ok) a.steps.push(`no branch ${e.branch} in the repo`);
      else {
        const r = git(repo, ['branch', '-d', e.branch]);
        a.steps.push(r.ok ? `deleted branch ${e.branch}` : `kept branch ${e.branch}: ${r.err.split('\n')[0]}`);
      }
    }
    actions.push(a);
  }
  if (opts.apply) git(repo, ['worktree', 'prune']);
  return {applied: !!opts.apply, items, actions};
}

module.exports = {inspect, clean, worktrees, clones, removeClone};

if (require.main === module) {
  const [cmd, repo, ...rest] = process.argv.slice(2);
  const flag = f => rest.includes(f), val = (f, d) => { const i = rest.indexOf(f); return i >= 0 ? rest[i + 1] : d; };
  if (!['list', 'clean'].includes(cmd) || !repo) { console.error('usage: factory-worktrees.cjs list|clean <repo> [--slices <folder>] [--git git|pgit] [--checkout worktree|clone] [--base main] [--stale-days 7] [--gh] [--include-stale] [--delete-branch] [--apply] [--json]'); process.exit(2); }
  const opts = {base: val('--base', 'main'), staleDays: Number(val('--stale-days', 7)), gh: flag('--gh'),
    includeStale: flag('--include-stale'), deleteBranch: flag('--delete-branch'), apply: flag('--apply'),
    slices: val('--slices'), git: val('--git'), checkout: val('--checkout')};
  let res;
  try { res = cmd === 'list' ? {items: inspect(repo, opts)} : clean(repo, opts); }
  catch (e) { console.error(`factory-worktrees: ${e.message}`); process.exit(1); }
  if (flag('--json')) { console.log(JSON.stringify(res, null, 2)); process.exit(0); }
  for (const e of res.items) console.log(`${e.class.padEnd(6)} ${e.kind.padEnd(8)} ${e.branch || '(detached)'}  ${e.path}\n       ${e.reasons.join('; ')}`);
  if (res.actions) {
    console.log(res.applied ? '\nApplied:' : '\nDry run (add --apply to act):');
    if (!res.actions.length) console.log('  nothing to clean');
    for (const a of res.actions) console.log(`  ${a.branch || a.path}: ${a.steps.join(', ')}`);
  }
}
