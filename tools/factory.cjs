#!/usr/bin/env node
// The factory's one helper tool. No dependencies, no model calls, and it never reads Hattera's data.
//   node tools/factory.cjs home                      print the projects home
//   node tools/factory.cjs check                     validate the shared library (roles, playbooks, skills)
//   node tools/factory.cjs check <project id>        validate one project's profile, team map, playbooks and roles
//   node tools/factory.cjs init <project id> --repo <path or URL> [--playbooks a,b] [--roles a,b] [--branch main]
//                                [--names role=Name,role=Name]   the owner's names; other roles get the default
//   node tools/factory.cjs names                     print the default name for each role
//                                [--team "Team name"]            the project's own Hattera team; default: the id as a title
//   node tools/factory.cjs soul <role>               print a role's standing instructions, without a project
//   node tools/factory.cjs setup <project id> --catalog <file> [--lead <bot id or name>]
//                                print the one propose_team_setup plan for the project's own team. The
//                                catalog is the JSON result of Hattera's list_team_setup, saved to a file
//   node tools/factory.cjs release                   print this pack's release
// File formats: docs/formats.md.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const ROLE_ID = /^[a-z][a-z0-9_-]{0,39}$/;
const WRITES = ['none', 'own-workspace', 'tests', 'docs', 'design-notes', 'ci', 'project-home'];
const ROLE_HEADINGS = ['Owns', 'Must not', 'How it works', 'Returns'];
const ROLE_BODY_MAX = 2500;
const PLAYBOOK_KEYS = ['When', 'Branch', 'Base', 'Anchor', 'Split', 'Room', 'Stop at'];
const ROOMS = ['feature', 'fixes', 'own'];
const STOP_AT = ['root-cause', 'plan', 'code', 'pr'];
const GATES = ['ask', 'tell', 'skip'];
const LEVELS = ['suggest', 'start', 'full'];
const NAME_PLACEHOLDER = "<the owner's name, or the default>";
const DEFAULT_PLAYBOOKS = ['feature', 'small-change', 'bugfix'];
const DEFAULT_ROLES = ['builder', 'reviewer'];
// Hattera's limit for a team (section) name.
const TEAM_NAME_MAX = 60;

const read = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const exists = f => fs.existsSync(f);
const list = (dir, ext) => exists(dir) ? fs.readdirSync(dir).filter(n => n.endsWith(ext)).sort() : [];
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'pack', 'manifest.json'), 'utf8'));
const DEFAULT_NAMES = MANIFEST.defaults.names;
// Hattera reviews at most this many bots in one setup plan.
const PLAN_MAX = 8;
/** A project's team name when the owner gave none: the id as a title ("plotbook-bench" -> "Plotbook Bench"). */
const teamNameFor = id => id.split('-').filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
/** Why a project team name cannot be used, or null. Whether it is the lead's own team is checked
 *  in setupPlan, against the team the lead is really in. */
function teamNameProblem(name) {
  if (!name) return 'is missing';
  if (name.length > TEAM_NAME_MAX) return `is ${name.length} characters; the limit is ${TEAM_NAME_MAX}`;
  if (/[|<>]/.test(name) || /[\u0000-\u001f\u007f]/.test(name)) return 'may not contain |, < or > or a control character';
  if (name.toLowerCase() === 'general') return 'is "General", which Hattera uses for bots without a team';
  return null;
}
const sameTeam = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const csv = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);

function projectsHome(env = process.env) {
  return path.resolve(env.FACTORY_PROJECTS_HOME || path.join(ROOT, '..', 'factory-projects'));
}

// ---- role files ----
function parseSkillItem(text) {
  const parts = text.split(',').map(p => p.trim());
  const m = parts[0].match(/^(core|mine|project):\s*([a-z0-9]+(?:-[a-z0-9]+)*)$/);
  if (!m) return null;
  const item = {source: m[1], name: m[2]};
  for (const extra of parts.slice(1)) {
    const r = extra.match(/^replaces:\s*([a-z0-9]+(?:-[a-z0-9]+)*)$/);
    if (!r) return null;
    item.replaces = r[1];
  }
  return item;
}

function parseRole(text, file = 'role') {
  const errors = [], err = m => errors.push(`${file}: ${m}`);
  const fm = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!fm) return {errors: [`${file}: no frontmatter (--- block) at the top`]};
  const meta = {skills: []};
  let inSkills = false;
  for (const line of fm[1].split('\n')) {
    if (!line.trim()) continue;
    const item = line.match(/^\s+-\s+(.*)$/);
    if (item && inSkills) {
      const skill = parseSkillItem(item[1].trim());
      if (skill) meta.skills.push(skill); else err(`skill line not understood: "${line.trim()}"`);
      continue;
    }
    const kv = line.match(/^([a-z]+):\s*(.*)$/);
    if (!kv) { err(`frontmatter line not understood: "${line}"`); continue; }
    inSkills = kv[1] === 'skills';
    if (inSkills) { if (kv[2] && kv[2] !== '[]') err('skills must be a list, or [] when empty'); }
    else meta[kv[1]] = kv[2].trim();
  }
  if (!ROLE_ID.test(meta.role || '')) err('role must be a lower-case id such as builder');
  if (!meta.title) err('title is missing');
  if (!WRITES.includes(meta.writes)) err(`writes must be one of ${WRITES.join(', ')}`);
  if (!meta.sees) err('sees is missing');
  const body = fm[2].trim();
  const headings = [...body.matchAll(/^## (.+)$/gm)].map(m => m[1].trim());
  if (headings.join('|') !== ROLE_HEADINGS.join('|')) err(`body headings must be, in order: ${ROLE_HEADINGS.join(', ')} (found: ${headings.join(', ') || 'none'})`);
  if (body.length > ROLE_BODY_MAX) err(`body is ${body.length} characters; the limit is ${ROLE_BODY_MAX}`);
  return {meta, body, errors};
}

// ---- playbooks ----
function parsePlaybook(text, file = 'playbook') {
  const errors = [], err = m => errors.push(`${file}: ${m}`);
  const lines = text.split('\n');
  const title = (lines[0] || '').match(/^# Playbook: ([a-z][a-z0-9-]*)\s*$/);
  if (!title) err('first line must be "# Playbook: <name>"');
  const header = {}, steps = [];
  let rounds = 3, done = '', section = 'header', current = null;
  const addFields = chunk => {
    for (const part of chunk.split('|').map(p => p.trim()).filter(Boolean)) {
      const kv = part.match(/^([a-z_]+):\s*(.+)$/);
      if (!kv) { err(`step "${current.name}": field not understood: "${part}"`); continue; }
      if (kv[1] in current.fields) err(`step "${current.name}": "${kv[1]}" is given twice`);
      current.fields[kv[1]] = kv[2].trim();
    }
  };
  for (const raw of lines.slice(1)) {
    const line = raw.trimEnd();
    if (!line.trim()) continue;
    if (/^Steps:\s*$/.test(line)) { section = 'steps'; continue; }
    const foot = line.match(/^(Rounds|Done):\s*(.*)$/);
    if (foot && section !== 'header') {
      section = 'footer';
      if (foot[1] === 'Rounds') { rounds = Number(foot[2]); if (!Number.isInteger(rounds) || rounds < 1 || rounds > 10) err('Rounds must be a whole number from 1 to 10'); }
      else done = foot[2].trim();
      continue;
    }
    if (section === 'header') {
      let found = false;
      for (const part of line.split(/\s{2,}(?=[A-Z][A-Za-z ]*:\s)/)) {
        const kv = part.match(/^([A-Z][A-Za-z ]*):\s*(.+)$/);
        if (kv && PLAYBOOK_KEYS.includes(kv[1])) { header[kv[1]] = kv[2].trim(); found = true; }
        else err(`header line not understood: "${part.trim()}"`);
      }
      if (!found) continue;
    } else if (section === 'steps') {
      const start = line.match(/^(\d+)\.\s+([a-z][a-z0-9-]*)\s*(\|.*)?$/);
      if (start) {
        current = {number: Number(start[1]), name: start[2], fields: {}};
        steps.push(current);
        if (start[3]) addFields(start[3]);
      } else if (/^\s*\|/.test(line) && current) addFields(line);
      else err(`step line not understood: "${line.trim()}"`);
    } else err(`line after the footer not understood: "${line.trim()}"`);
  }
  for (const key of PLAYBOOK_KEYS) if (!header[key]) err(`header "${key}" is missing`);
  if (header.Room && !ROOMS.includes(header.Room)) err(`Room must be one of ${ROOMS.join(', ')}`);
  if (header['Stop at'] && !STOP_AT.includes(header['Stop at'])) err(`Stop at must be one of ${STOP_AT.join(', ')}`);
  if (header.Split && !/^(yes|no)\b/.test(header.Split)) err('Split must start with yes or no');
  if (!steps.length) err('no steps');
  if (!done) err('Done is missing');
  const names = steps.map(s => s.name);
  for (const dup of names.filter((n, i) => names.indexOf(n) !== i)) err(`step name "${dup}" is used twice`);
  steps.forEach((step, i) => {
    const f = step.fields, at = `step "${step.name}"`;
    if (step.number !== i + 1) err(`${at}: is numbered ${step.number}, expected ${i + 1}`);
    if (Boolean(f.role) === Boolean(f.run_checks)) err(`${at}: needs exactly one of role or run_checks`);
    if (f.role && !ROLE_ID.test(f.role)) err(`${at}: role "${f.role}" is not a role id`);
    if (f.run_checks && f.run_checks !== 'profile') err(`${at}: run_checks must be "profile"`);
    if (f.gate) {
      const [base, ...extra] = f.gate.split(';').map(x => x.trim());
      if (!GATES.includes(base)) err(`${at}: gate must start with one of ${GATES.join(', ')}`);
      for (const e of extra) if (!/^ask when \S/.test(e)) err(`${at}: after the gate only "ask when <condition>" may follow`);
      step.gate = base; step.askWhen = extra.map(e => e.replace(/^ask when /, ''));
    }
    if (f.role && !f.output) err(`${at}: output is missing`);
    step.skills = csv(f.skills);
    step.next = [];
    if (!f.next) { err(`${at}: next is missing`); return; }
    for (const item of f.next.split(';').map(x => x.trim()).filter(Boolean)) {
      const m = item.match(/^([a-z][a-z0-9-]*)(?:\s+when\s+(.+))?$/);
      if (!m) { err(`${at}: next item not understood: "${item}"`); continue; }
      if (!['end', 'stop'].includes(m[1]) && !names.includes(m[1])) err(`${at}: next names "${m[1]}", which is not a step`);
      step.next.push({to: m[1], when: m[2] || null});
    }
    if (step.next.length && step.next[0].when && step.next.length === 1) err(`${at}: the only next item is conditional; add the normal path first`);
  });
  return {name: title ? title[1] : null, header, steps, rounds, done, errors};
}

// ---- profile and team map ----
function sections(text) {
  const out = {}; let name = null;
  for (const line of text.split('\n')) {
    const h = line.match(/^## (.+?)\s*$/);
    if (h) { name = h[1].replace(/\s*\(.*\)$/, ''); out[name] = []; }
    else if (name) out[name].push(line);
  }
  return out;
}

function parseProfile(text, file = 'profile.md') {
  const errors = [], err = m => errors.push(`${file}: ${m}`);
  const lines = text.split('\n');
  const title = (lines[0] || '').match(/^# Pipeline: (\S+)\s*$/);
  if (!title) err('first line must be "# Pipeline: <project id>"');
  const top = lines.slice(1).find(l => /^Repo:/.test(l)) || '';
  const repo = (top.match(/^Repo:\s*(.+?)(?:\s{2,}|$)/) || [])[1];
  const branch = (top.match(/Default branch:\s*(\S+)/) || [])[1];
  const release = (text.match(/^Release branch:\s*(\S+)/m) || [])[1] || null;
  if (!repo || /^</.test(repo)) err('Repo is missing');
  if (!branch) err('Default branch is missing');
  const sec = sections(text);
  for (const need of ['Playbooks', 'Checks', 'Deliver', 'Team']) if (!sec[need]) err(`section "## ${need}" is missing`);
  const firstLine = name => ((sec[name] || []).find(l => l.trim()) || '').trim();
  const playbooks = csv(firstLine('Playbooks')), team = csv(firstLine('Team'));
  if (sec.Playbooks && !playbooks.length) err('Playbooks lists none');
  if (sec.Team && !team.includes('lead')) err('Team must include lead');
  for (const r of team) if (!ROLE_ID.test(r)) err(`Team entry "${r}" is not a role id`);
  const checks = (sec.Checks || []).map(l => l.match(/^- ([\w-]+):\s*(.+)$/)).filter(Boolean).map(m => ({name: m[1], command: m[2].trim()}));
  const automation = {paused: false, rules: []};
  for (const line of sec.Automation || []) {
    const t = line.trim();
    if (!t) continue;
    const paused = t.match(/^Paused:\s*(yes|no)$/);
    if (paused) { automation.paused = paused[1] === 'yes'; continue; }
    if (/^Limits:/.test(t)) { automation.limits = t.replace(/^Limits:\s*/, ''); continue; }
    const rule = t.match(/^- ([a-z][a-z0-9-]*):\s*(.+?)\s*->\s*(?:playbook ([a-z][a-z0-9-]*)|(classify))((?:\s*\|\s*[a-z ]+:\s*[^|]+)*)$/);
    if (!rule) { err(`automation line not understood: "${t}"`); continue; }
    const extra = Object.fromEntries(rule[5].split('|').map(p => p.trim()).filter(Boolean).map(p => { const i = p.indexOf(':'); return [p.slice(0, i).trim(), p.slice(i + 1).trim()]; }));
    if (!LEVELS.includes(extra.level)) err(`automation rule "${rule[1]}": level must be one of ${LEVELS.join(', ')}`);
    if (!['yes', 'no'].includes(extra.on)) err(`automation rule "${rule[1]}": needs "on: yes" or "on: no"`);
    if (rule[3] && extra.on === 'yes' && !playbooks.includes(rule[3])) err(`automation rule "${rule[1]}" is on, but playbook "${rule[3]}" is not in this project's Playbooks`);
    automation.rules.push({id: rule[1], trigger: rule[2].trim(), playbook: rule[3] || null, classify: Boolean(rule[4]), level: extra.level, on: extra.on === 'yes', extra});
  }
  const rules = (sec.Rules || []).map(l => l.trim()).filter(Boolean);
  return {id: title ? title[1] : null, repo, branch, release, playbooks, team, checks, automation, rules, errors};
}

function parseTeam(text, file = 'team.md') {
  const errors = [], err = m => errors.push(`${file}: ${m}`);
  if (!/^# Team: \S+/.test(text)) err('first line must be "# Team: <project id>"');
  const hatteraTeam = ((text.match(/^Hattera team:[ \t]*(.*)$/m) || [])[1] || '').trim();
  const problem = teamNameProblem(hatteraTeam);
  if (problem) err(`the "Hattera team:" line ${problem}. Every project has its own team in Hattera; name it under the title, for example "Hattera team: My Project"`);
  const rows = [];
  for (const line of text.split('\n')) {
    const cells = line.match(/^\|(.+)\|\s*$/);
    if (!cells) continue;
    const c = cells[1].split('|').map(x => x.trim());
    if (c[0] === 'Role' || /^-+$/.test(c[0])) continue;
    rows.push({role: c[0], bot: c[1] || '', worksWith: c[2] || ''});
  }
  if (!rows.length) err('the role table is missing');
  const pairs = [...text.matchAll(/^- ([a-z][a-z0-9_-]*) (checks|\+) ([a-z][a-z0-9_-]*)\s*$/gm)].map(m => ({a: m[1], kind: m[2], b: m[3]}));
  return {hatteraTeam, rows, pairs, errors};
}

// ---- checks ----
function skillNames() {
  const dir = path.join(ROOT, 'skills');
  return exists(dir) ? fs.readdirSync(dir).filter(n => exists(path.join(dir, n, 'SKILL.md'))).sort() : [];
}

function checkSkills() {
  const errors = [];
  for (const name of skillNames()) {
    const file = `skills/${name}/SKILL.md`, text = read(path.join(ROOT, file));
    const fm = text.match(/^---\n([\s\S]*?)\n---\n/);
    if (!fm) { errors.push(`${file}: no frontmatter`); continue; }
    const declared = (fm[1].match(/^name:\s*(.+)$/m) || [])[1];
    const description = (fm[1].match(/^description:\s*(.+)$/m) || [])[1];
    if (declared !== name) errors.push(`${file}: name "${declared}" must equal the folder name`);
    if (!description) errors.push(`${file}: description is missing`);
    else if (description.length > 300) errors.push(`${file}: description is ${description.length} characters; the limit is 300`);
  }
  return errors;
}

function checkSet(dir, label, {roles, skills}) {
  const errors = [], parsedRoles = {}, parsedPlaybooks = {};
  for (const f of list(path.join(dir, 'roles'), '.md')) {
    const r = parseRole(read(path.join(dir, 'roles', f)), `${label}roles/${f}`);
    errors.push(...r.errors);
    if (!r.meta) continue;
    if (r.meta.role !== f.replace(/\.md$/, '')) errors.push(`${label}roles/${f}: role "${r.meta.role}" must equal the file name`);
    for (const s of r.meta.skills) {
      if (s.source === 'core' && !skills.includes(s.name)) errors.push(`${label}roles/${f}: core skill "${s.name}" does not exist in skills/`);
      if (s.replaces && !skills.includes(s.replaces)) errors.push(`${label}roles/${f}: "${s.name}" replaces "${s.replaces}", which is not a core skill`);
    }
    parsedRoles[r.meta.role] = r;
  }
  const known = new Set([...(roles || []), ...Object.keys(parsedRoles), 'lead']);
  for (const f of list(path.join(dir, 'playbooks'), '.md')) {
    const p = parsePlaybook(read(path.join(dir, 'playbooks', f)), `${label}playbooks/${f}`);
    errors.push(...p.errors);
    if (p.name && p.name !== f.replace(/\.md$/, '')) errors.push(`${label}playbooks/${f}: name "${p.name}" must equal the file name`);
    for (const step of p.steps) {
      if (step.fields.role && ROLE_ID.test(step.fields.role) && !known.has(step.fields.role)) errors.push(`${label}playbooks/${f}: step "${step.name}" names role "${step.fields.role}", which has no role file`);
      for (const s of step.skills || []) if (!skills.includes(s)) errors.push(`${label}playbooks/${f}: step "${step.name}" names skill "${s}", which does not exist in skills/`);
    }
    if (p.name) parsedPlaybooks[p.name] = p;
  }
  return {errors, roles: parsedRoles, playbooks: parsedPlaybooks};
}

function checkLibrary() {
  const skills = skillNames();
  const lib = checkSet(path.join(ROOT, 'shared'), 'shared/', {skills});
  const errors = [...checkSkills(), ...lib.errors];
  if (!skills.length) errors.push('skills/: no skills found');
  if (!Object.keys(lib.roles).length) errors.push('shared/roles/: no role files found');
  if (!Object.keys(lib.playbooks).length) errors.push('shared/playbooks/: no playbooks found');
  for (const t of ['profile.md', 'team.md']) if (!exists(path.join(ROOT, 'shared', 'templates', t))) errors.push(`shared/templates/${t} is missing`);
  return {roles: lib.roles, playbooks: lib.playbooks, skills, errors};
}

/** Scripts a check command needs, when the repository is a local folder with a package.json. */
function missingScript(command, repo) {
  const pkgFile = path.join(repo, 'package.json');
  if (!path.isAbsolute(repo) || !exists(pkgFile)) return null;
  const m = command.match(/^(npm|pnpm|yarn|bun)\s+(?:run\s+)?([\w:.-]+)/);
  if (!m || ['exec', 'dlx', 'install', 'ci'].includes(m[2])) return null;
  let scripts = {};
  try { scripts = JSON.parse(read(pkgFile)).scripts || {}; } catch { return null; }
  return Object.hasOwn(scripts, m[2]) ? null : m[2];
}

function checkProject(id, env = process.env) {
  const home = path.join(projectsHome(env), id), errors = [];
  if (!exists(home)) return {errors: [`no project home at ${home}. Run: node tools/factory.cjs init ${id} --repo <path>`], home};
  for (const f of ['profile.md', 'team.md']) if (!exists(path.join(home, f))) errors.push(`${f} is missing from ${home}`);
  if (errors.length) return {errors, home};
  const profile = parseProfile(read(path.join(home, 'profile.md')));
  const team = parseTeam(read(path.join(home, 'team.md')));
  errors.push(...profile.errors, ...team.errors);
  if (profile.id && profile.id !== id) errors.push(`profile.md is for "${profile.id}", not "${id}"`);
  const set = checkSet(home, '', {skills: skillNames(), roles: ['lead']});
  errors.push(...set.errors);
  for (const p of profile.playbooks) if (!set.playbooks[p]) errors.push(`profile.md lists playbook "${p}" but playbooks/${p}.md is missing`);
  for (const r of profile.team) if (r !== 'lead' && !set.roles[r]) errors.push(`profile.md lists role "${r}" but roles/${r}.md is missing`);
  for (const p of profile.playbooks) for (const step of set.playbooks[p]?.steps || []) {
    const r = step.fields.role;
    if (r && !profile.team.includes(r)) errors.push(`playbooks/${p}.md: step "${step.name}" needs role "${r}", which is not in the profile's Team`);
  }
  for (const r of profile.team) {
    const row = team.rows.find(x => x.role === r);
    if (!row) errors.push(`team.md has no row for role "${r}"`);
    else if (!row.bot || row.bot.startsWith('<')) errors.push(`team.md: the ${r} bot has no name yet. Use the owner's name for it, or the default (node tools/factory.cjs names).`);
  }
  if (team.hatteraTeam) for (const other of fs.readdirSync(projectsHome(env)).sort()) {
    const file = path.join(projectsHome(env), other, 'team.md');
    if (other === id || !exists(file)) continue;
    if (sameTeam(parseTeam(read(file)).hatteraTeam, team.hatteraTeam)) errors.push(`team.md: the Hattera team "${team.hatteraTeam}" is also project "${other}"'s team. Every project has a team of its own`);
  }
  const names = team.rows.map(r => r.bot.toLowerCase()).filter(n => n && !n.startsWith('<'));
  for (const dup of new Set(names.filter((n, i) => names.indexOf(n) !== i))) errors.push(`team.md: the name "${dup}" is used for two bots`);
  read(path.join(home, 'profile.md')).split('\n').forEach((line, i) => { if (/<[^<>\n]{2,}>/.test(line)) errors.push(`profile.md line ${i + 1} still has a placeholder: ${line.trim()}`); });
  for (const p of profile.playbooks) if (set.playbooks[p]?.header.Base === 'release' && !profile.release) errors.push(`playbooks/${p}.md uses "Base: release", but profile.md has no "Release branch:" line`);
  for (const c of profile.checks) {
    const script = profile.repo ? missingScript(c.command, profile.repo) : null;
    if (script) errors.push(`profile.md: check "${c.name}" runs "${c.command}", but ${profile.repo}/package.json has no "${script}" script`);
  }
  return {home, profile, team, roles: set.roles, playbooks: set.playbooks, errors};
}

// ---- init and soul ----
function init(id, opts, env = process.env) {
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(id || '')) throw Error('project id must be lower-case letters, digits and hyphens');
  if (!opts.repo) throw Error('--repo <path or URL> is required');
  const home = path.join(projectsHome(env), id);
  if (exists(path.join(home, 'profile.md'))) throw Error(`${home} already has a profile.md; edit it instead of running init again`);
  const playbooks = csv(opts.playbooks).length ? csv(opts.playbooks) : DEFAULT_PLAYBOOKS;
  const roles = (csv(opts.roles).length ? csv(opts.roles) : DEFAULT_ROLES).filter(r => r !== 'lead');
  for (const p of playbooks) if (!exists(path.join(ROOT, 'shared', 'playbooks', `${p}.md`))) throw Error(`no playbook "${p}" in shared/playbooks`);
  for (const r of roles) if (!exists(path.join(ROOT, 'shared', 'roles', `${r}.md`))) throw Error(`no role "${r}" in shared/roles`);
  fs.mkdirSync(path.join(home, 'playbooks'), {recursive: true});
  fs.mkdirSync(path.join(home, 'roles'), {recursive: true});
  for (const p of playbooks) fs.copyFileSync(path.join(ROOT, 'shared', 'playbooks', `${p}.md`), path.join(home, 'playbooks', `${p}.md`));
  for (const r of roles) fs.copyFileSync(path.join(ROOT, 'shared', 'roles', `${r}.md`), path.join(home, 'roles', `${r}.md`));
  const team = ['lead', ...roles];
  const chosen = {};
  for (const pair of csv(opts.names)) {
    const at = pair.indexOf('='), role = pair.slice(0, at).trim(), name = pair.slice(at + 1).replace(/\s+/g, ' ').trim();
    if (at < 1 || !name || /[|<>]/.test(name)) throw Error(`--names entry not understood: "${pair}" (write role=Name)`);
    if (!team.includes(role)) throw Error(`--names gives a name for "${role}", which is not in this team (${team.join(', ')})`);
    chosen[role] = name;
  }
  const names = Object.fromEntries(team.map(r => [r, chosen[r] || DEFAULT_NAMES[r] || NAME_PLACEHOLDER]));
  const hatteraTeam = String(opts.team || teamNameFor(id)).replace(/\s+/g, ' ').trim();
  const teamProblem = teamNameProblem(hatteraTeam);
  if (teamProblem) throw Error(`the project's team name "${hatteraTeam}" ${teamProblem}. Pass --team "<name>"`);
  const profile = read(path.join(ROOT, 'shared', 'templates', 'profile.md'))
    .replace(/^# Pipeline: .*$/m, `# Pipeline: ${id}`)
    .replace(/^Repo:.*$/m, `Repo: ${opts.repo}   Default branch: ${opts.branch || 'main'}   Confidential: ${opts.confidential ? 'yes' : 'no'}`)
    .replace(/(^## Playbooks\n)[^\n]*/m, `$1${playbooks.join(', ')}`)
    .replace(/(^## Team\n)[^\n]*/m, `$1${team.join(', ')}`);
  fs.writeFileSync(path.join(home, 'profile.md'), profile);
  const rows = team.map(r => `| ${r} | ${names[r]} | |`).join('\n');
  fs.writeFileSync(path.join(home, 'team.md'), `# Team: ${id}\nHattera team: ${hatteraTeam}\n\n| Role | Bot | Works with |\n|---|---|---|\n${rows}\n`);
  return {home, playbooks, team, names, hatteraTeam};
}

function soul(role, opts = {}, env = process.env) {
  const id = opts.project, home = id ? path.join(projectsHome(env), id) : null;
  const own = home && path.join(home, 'roles', `${role}.md`);
  const file = own && exists(own) ? own : path.join(ROOT, 'shared', 'roles', `${role}.md`);
  if (!exists(file)) throw Error(`no role file for "${role}"`);
  const parsed = parseRole(read(file), path.basename(file));
  if (parsed.errors.length) throw Error(parsed.errors.join('\n'));
  const out = [parsed.body];
  const skillLines = parsed.meta.skills.map(s => {
    if (s.source === 'core') return `- ${s.name}: ${path.join(ROOT, 'skills', s.name, 'SKILL.md').replace(/\\/g, '/')}`;
    if (s.source === 'project') return `- ${s.name}: the project's own skill of that name, in the repository's skills folder`;
    return `- ${s.name}: added by the developer in Hattera`;
  });
  if (skillLines.length) out.push(`## Skills\nRead a skill's file before the step it covers, unless it is already loaded.\n${skillLines.join('\n')}`);
  if (home && exists(path.join(home, 'profile.md'))) {
    const profile = parseProfile(read(path.join(home, 'profile.md')));
    const lines = [`- Project: ${profile.id}. Repository: ${profile.repo}. Default branch: ${profile.branch}.`, ...profile.rules.map(r => r.startsWith('-') ? r : `- ${r}`)];
    out.push(`## This project\n${lines.join('\n')}`);
  }
  return out.join('\n\n') + '\n';
}

/** Reads Hattera's list_team_setup result: {teams, bots: [{id, name, title, section, chiefOfStaff}], instances}. */
function readCatalog(catalog) {
  const c = typeof catalog === 'string' ? JSON.parse(catalog) : catalog;
  if (!c || !Array.isArray(c.teams) || !Array.isArray(c.bots) || !Array.isArray(c.instances)) throw Error('the catalog is not a list_team_setup result: it needs "teams", "bots" and "instances"');
  return c;
}

/** The one propose_team_setup plan for a project: its own team, and every bot of the project in it.
 *  Everything Hattera-side comes from the catalog (the list_team_setup result), nothing from flags or
 *  memory: the team the lead is really in, whether the project's team exists, which of the project's
 *  bots exist and where, and the default model. The lead sends the plan unchanged.
 *  Returns plan: null when every bot of the project is already in its team. */
function setupPlan(id, opts = {}, env = process.env) {
  const project = checkProject(id, env);
  if (project.errors.length) throw Error(`project "${id}" does not pass its check; fix it first:\n${project.errors.map(e => `- ${e}`).join('\n')}`);
  const team = project.team.hatteraTeam, roles = project.profile.team.filter(r => r !== 'lead');
  if (!roles.length) throw Error(`project "${id}" has no role besides the lead, so there is no team to set up`);
  if (opts.catalog === undefined) throw Error('setup needs the catalog: save the JSON result of list_team_setup to a file and pass --catalog <file>');
  const catalog = readCatalog(opts.catalog);

  // The lead, and the team it is really in.
  const chiefs = catalog.bots.filter(b => b.chiefOfStaff);
  const lead = opts.lead ? catalog.bots.find(b => b.id === opts.lead || sameTeam(b.name, opts.lead)) : chiefs.length === 1 ? chiefs[0] : null;
  if (!lead) throw Error(opts.lead ? `the catalog has no bot "${opts.lead}"` : `the catalog lists ${chiefs.length} lead bots; say which one you are with --lead <your bot id>`);
  if (sameTeam(lead.section, team)) throw Error(`"${team}" is the lead's own team. A project has a team of its own: change the "Hattera team:" line in ${id}'s team.md`);

  // The project's team: new, or already there under exactly this name.
  const exact = catalog.teams.includes(team), lookalike = catalog.teams.find(t => t !== team && sameTeam(t, team));
  if (lookalike) throw Error(`a team named "${lookalike}" exists, which differs from "${team}" only by case. Use that exact name in ${id}'s team.md, or another name`);

  // Each role's bot: in the team already (nothing to do), in the lead's team by mistake (move it), or new.
  const defaultModel = () => {
    const usable = catalog.instances.filter(i => i.ready && i.modelsChosen !== false && i.models && i.models.default);
    const pick = usable.find(i => i.instanceId === lead.modelSelection?.instanceId) || usable[0];
    if (!pick) throw Error('the catalog shows no ready engine with a model chosen, so a new bot has no model. Ask the owner to sign in to an engine and choose a model');
    return {instanceId: pick.instanceId, model: pick.models.default};
  };
  const operations = [], inPlace = [];
  for (const role of roles) {
    const name = project.team.rows.find(r => r.role === role).bot;
    const named = catalog.bots.filter(b => b.id !== lead.id && sameTeam(b.name, name));
    const here = named.filter(b => exact && b.section === team), stray = named.filter(b => sameTeam(b.section, lead.section));
    if (here.length > 1 || (!here.length && stray.length > 1)) throw Error(`more than one bot is named "${name}" in team "${here.length > 1 ? team : lead.section}"; rename or remove one before setup`);
    if (here.length) inPlace.push(role);
    else if (stray.length) operations.push({action: 'update', botId: stray[0].id, fields: {section: team}});
    else operations.push({action: 'create', key: role, fields: {name, title: project.roles[role].meta.title, soul: soul(role, {project: id}, env), section: team, modelSelection: defaultModel()}});
  }
  if (!operations.length) return {plan: null, team, creates: 0, moves: 0, later: 0, inPlace};
  const now = operations.slice(0, PLAN_MAX);
  const plan = {reason: `Set up the ${team} team for project ${id}: ${roles.join(', ')}.`};
  if (!exact) plan.newTeams = [team];
  plan.operations = now;
  return {plan, team, creates: now.filter(o => o.action === 'create').length, moves: now.filter(o => o.action === 'update').length, later: operations.length - now.length, inPlace};
}

module.exports = {ROOT, MANIFEST, PLAN_MAX, setupPlan, teamNameFor, NAME_PLACEHOLDER, DEFAULT_NAMES, projectsHome, parseRole, parsePlaybook, parseProfile, parseTeam, checkLibrary, checkProject, init, soul, skillNames};

if (require.main === module) {
  const [command, ...rest] = process.argv.slice(2);
  const BOOLEAN = ['--confidential'];
  const flag = name => { const i = rest.indexOf(`--${name}`); return i >= 0 ? rest[i + 1] : undefined; };
  const positional = rest.filter((a, i) => !a.startsWith('--') && !((rest[i - 1] || '').startsWith('--') && !BOOLEAN.includes(rest[i - 1])));
  try {
    if (command === 'home') console.log(projectsHome());
    else if (command === 'names') console.log(Object.entries(DEFAULT_NAMES).map(([r, n]) => `${r}: ${n}`).join('\n'));
    else if (command === 'check') {
      const result = positional[0] ? checkProject(positional[0]) : checkLibrary();
      if (result.errors.length) { console.error(result.errors.map(e => `- ${e}`).join('\n')); console.error(`\n${result.errors.length} problem(s).`); process.exit(1); }
      console.log(positional[0] ? `OK: project ${positional[0]} at ${result.home}` : `OK: ${Object.keys(result.roles).length} roles, ${Object.keys(result.playbooks).length} playbooks, ${result.skills.length} skills`);
    } else if (command === 'init') {
      const made = init(positional[0], {repo: flag('repo'), playbooks: flag('playbooks'), roles: flag('roles'), branch: flag('branch'), names: flag('names'), team: flag('team'), confidential: rest.includes('--confidential')});
      console.log(`Created ${made.home}\n  playbooks: ${made.playbooks.join(', ')}\n  Hattera team: ${made.hatteraTeam}\n  team: ${made.team.map(r => `${r} = ${made.names[r]}`).join(', ')}\nNext: edit profile.md, then run: node tools/factory.cjs check ${positional[0]}`);
    } else if (command === 'soul') {
      // A project's bots get their instructions through `setup`, which also puts them in the project's team.
      if (flag('project')) throw Error(`a project's bots are set up with one plan: node tools/factory.cjs setup ${flag('project')} --catalog <file with the list_team_setup result>. It holds every bot's instructions and puts each bot in the project's own team.`);
      process.stdout.write(soul(positional[0]));
    } else if (command === 'release') console.log(MANIFEST.release);
    else if (command === 'setup') {
      const file = flag('catalog');
      if (!file) throw Error('setup needs --catalog <file>: save the JSON result of list_team_setup to a file first');
      if (!exists(file)) throw Error(`no catalog file at ${file}`);
      const made = setupPlan(positional[0], {catalog: read(file), lead: flag('lead')});
      if (!made.plan) { console.error(`Nothing to set up: every bot of this project is already in team "${made.team}".`); return; }
      process.stdout.write(JSON.stringify(made.plan, null, 2) + '\n');
      console.error(`Plan for team "${made.team}": ${made.creates} bot(s) to create, ${made.moves} to move in${made.inPlace.length ? `, ${made.inPlace.length} already there` : ''}. Send it as it is with propose_team_setup.${made.later ? ` Hattera takes ${PLAN_MAX} bots per plan: when this one is applied, call list_team_setup again and run setup again for the other ${made.later}.` : ''}`);
    }
    else { console.error('Usage: factory.cjs home | names | check [project id] | init <project id> --repo <path> [--playbooks a,b] [--roles a,b] [--names role=Name,...] [--team "Team name"] [--branch main] | soul <role> | setup <project id> --catalog <file> [--lead <bot id or name>] | release'); process.exit(2); }
  } catch (e) { console.error(e.message); process.exit(1); }
}
