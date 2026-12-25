#!/usr/bin/env node
// The factory's one helper tool. No dependencies, no model calls, and it never reads Hattera's data.
//   node tools/factory.cjs home                      print the projects home
//   node tools/factory.cjs check                     validate the shared library (roles, playbooks, skills)
//   node tools/factory.cjs check <project id>        validate one project's profile, team map, playbooks and roles
//   node tools/factory.cjs init <project id> --repo <path or URL> [--playbooks a,b] [--roles a,b] [--branch main]
//                                [--names role=Name,role=Name]   the owner's names; other roles get the default
//   node tools/factory.cjs names                     print the default name for each role
//                                [--team "Team name"]            the Hattera team the project's lead is in; default: the id as a title
//   node tools/factory.cjs soul <role>               print a role's standing instructions, without a project
//   node tools/factory.cjs setup <project id> --catalog <file> [--move-in]
//                                print the one propose_team_setup plan that adds the missing workers to the
//                                team the project's lead is in, and record in team.md the ids of the lead and
//                                the workers. The catalog is the JSON result of
//                                Hattera's list_team_setup, saved to a file
//   node tools/factory.cjs adopt <project id> role=botId[,role=botId] --catalog <file>
//                                record a bot that already exists as this project's bot for a role
//   node tools/factory.cjs ready <project id> --catalog <file> --routes <folder> [--accept <code>]
//                                the gate before any work: the models and prices the lead and every role
//                                would run on, from Hattera's own answers. <folder> holds, per role, the
//                                unchanged route_preview results: <role>.txt, and <role>.high.txt asked with
//                                risk high. Exit 0 ready, 1 blocked, 2 the owner has to say yes.
//                                --accept <code> records the owner's yes to the report that printed that code
//   node tools/factory.cjs ready <project id> --status
//                                print the state the owner accepted, to compare a route preview against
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
/** Why a project team name cannot be used, or null. Whether the project's lead is in that team is
 *  checked in setupPlan, against Hattera's own list. */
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
    if (f.or !== undefined && !(f.role && (f.or === 'skip' || ROLE_ID.test(f.or)))) err(`${at}: "or" needs a role on the step, and names another role or "skip"`);
    if (f.or && f.or === f.role) err(`${at}: "or" names the step's own role`);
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
  if (problem) err(`the "Hattera team:" line ${problem}. It names the Hattera team the project's lead is in; write it under the title, for example "Hattera team: My Project"`);
  const rows = [];
  let inRoles = false;
  for (const line of text.split('\n')) {
    const cells = line.match(/^\|(.+)\|\s*$/);
    if (!cells) { inRoles = false; continue; }
    const c = cells[1].split('|').map(x => x.trim());
    if (c[0] === 'Role') { inRoles = true; continue; }
    if (!inRoles || /^-+$/.test(c[0])) continue;
    if (rows.some(r => r.role === c[0])) err(`the role "${c[0]}" has two rows`);
    rows.push({role: c[0], bot: c[1] || '', worksWith: c[2] || '', botId: c[3] || ''});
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
      // A project copies only its own team's role files, so a step whose role has a fallback may name a role with no file here.
      if (step.fields.role && ROLE_ID.test(step.fields.role) && !known.has(step.fields.role) && !step.fields.or) errors.push(`${label}playbooks/${f}: step "${step.name}" names role "${step.fields.role}", which has no role file`);
      if (step.fields.or && step.fields.or !== 'skip' && ROLE_ID.test(step.fields.or) && !known.has(step.fields.or)) errors.push(`${label}playbooks/${f}: step "${step.name}" falls back to role "${step.fields.or}", which has no role file`);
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
    const or = step.fields.or;
    // A step may say who takes it when the team has no bot for its role: another role, or nobody ("skip").
    if (r && !profile.team.includes(r) && !(or === 'skip' || (or && profile.team.includes(or)))) errors.push(or ? `playbooks/${p}.md: step "${step.name}" needs role "${r}" or "${or}", and the profile's Team has neither` : `playbooks/${p}.md: step "${step.name}" needs role "${r}", which is not in the profile's Team`);
  }
  for (const r of profile.team) {
    const row = team.rows.find(x => x.role === r);
    if (!row) errors.push(`team.md has no row for role "${r}"`);
    else if (!row.bot || row.bot.startsWith('<')) errors.push(`team.md: the ${r} bot has no name yet. Use the owner's name for it, or the default (node tools/factory.cjs names).`);
  }
  const ids = team.rows.map(r => r.botId).filter(Boolean);
  for (const dup of new Set(ids.filter((n, i) => ids.indexOf(n) !== i))) errors.push(`team.md: the bot id "${dup}" is recorded for two roles`);
  for (const other of fs.readdirSync(projectsHome(env)).sort()) {
    const file = path.join(projectsHome(env), other, 'team.md');
    if (other === id || !exists(file)) continue;
    const theirs = parseTeam(read(file));
    if (team.hatteraTeam && sameTeam(theirs.hatteraTeam, team.hatteraTeam)) errors.push(`team.md: the Hattera team "${team.hatteraTeam}" is also project "${other}"'s team. Every project has a team of its own`);
    for (const row of theirs.rows) if (row.botId && ids.includes(row.botId)) errors.push(`team.md: the bot id "${row.botId}" is also recorded as project "${other}"'s ${row.role}. A bot belongs to one project`);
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
  const rows = team.map(r => `| ${r} | ${names[r]} | | |`).join('\n');
  fs.writeFileSync(path.join(home, 'team.md'), `# Team: ${id}\nHattera team: ${hatteraTeam}\n\n| Role | Bot | Works with | Bot id |\n|---|---|---|---|\n${rows}\n`);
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
  const cut = 'Hattera shortens a long tool result. Read the whole of it with tool_result_read, save all of it to the file, and run this again; never retype or shorten it';
  let c = catalog;
  if (typeof catalog === 'string') try { c = JSON.parse(catalog); } catch { throw Error(`the catalog file is not complete JSON. ${cut}`); }
  if (!c || !Array.isArray(c.teams) || !Array.isArray(c.bots) || !Array.isArray(c.instances)) throw Error(`the catalog is not a whole list_team_setup result: it needs "teams", "bots" and "instances". ${cut}`);
  for (const b of c.bots) if (!b || typeof b.id !== 'string' || typeof b.name !== 'string') throw Error(`the catalog has a bot without an id or a name. ${cut}`);
  // The lead that asks is always in its own list, so a list without a lead bot is not the whole result.
  if (!c.bots.some(b => b.chiefOfStaff)) throw Error(`the catalog lists no lead bot, so it is not the whole list_team_setup result. ${cut}`);
  return c;
}
const describeBot = b => `${b.name} (id ${b.id}${b.title ? `, ${b.title}` : ''}, in ${b.section ? `team "${b.section}"` : 'no team'})`;

/** Writes bot ids into a team.md role table, adding the "Bot id" column when the file predates it. */
function recordBotIds(file, idsByRole) {
  let inRoles = false;
  const out = read(file).split('\n').map(line => {
    const cells = line.match(/^\|(.+)\|\s*$/);
    if (!cells) { inRoles = false; return line; }
    const c = cells[1].split('|').map(x => x.trim());
    if (c[0] === 'Role') inRoles = true;
    if (!inRoles) return line;
    const rule = c.every(x => /^-+$/.test(x));
    while (c.length < 4) c.push(c[0] === 'Role' ? 'Bot id' : rule ? '---' : '');
    if (Object.hasOwn(idsByRole, c[0])) c[3] = idsByRole[c[0]];
    return rule ? `|${c.join('|')}|` : `| ${c.join(' | ')} |`.replace(/\|  (?=\|)/g, '| ');
  });
  fs.writeFileSync(file, out.join('\n'));
}

/** Every bot id another project records, so one project never takes another's bot. */
function idsOfOtherProjects(id, env) {
  const taken = new Map();
  for (const other of fs.readdirSync(projectsHome(env))) {
    const file = path.join(projectsHome(env), other, 'team.md');
    if (other !== id && exists(file)) for (const row of parseTeam(read(file)).rows) if (row.botId) taken.set(row.botId, other);
  }
  return taken;
}

/** Records an existing bot as this project's bot for a role. The id is the owner's to confirm: this is
 *  the only way a bot that sits outside the project's team becomes the project's. */
function adopt(id, pairs, opts = {}, env = process.env) {
  const project = checkProject(id, env);
  if (project.errors.length) throw Error(`project "${id}" does not pass its check; fix it first:\n${project.errors.map(e => `- ${e}`).join('\n')}`);
  if (opts.catalog === undefined) throw Error('adopt needs the catalog: save the JSON result of list_team_setup to a file and pass --catalog <file>');
  const catalog = readCatalog(opts.catalog), taken = idsOfOtherProjects(id, env), roles = project.profile.team.filter(r => r !== 'lead'), ids = {};
  for (const pair of csv(pairs)) {
    const at = pair.indexOf('='), role = pair.slice(0, at).trim(), botId = pair.slice(at + 1).trim();
    if (at < 1 || !botId) throw Error(`entry not understood: "${pair}" (write role=botId)`);
    if (!roles.includes(role)) throw Error(`"${role}" is not a role of this project's team (${roles.join(', ')})`);
    const found = catalog.bots.find(b => b.id === botId);
    if (!found) throw Error(`the catalog has no bot with id "${botId}"`);
    if (found.chiefOfStaff) throw Error(`${describeBot(found)} is a lead bot; a lead is never a project's worker`);
    if (taken.has(botId)) throw Error(`${describeBot(found)} is already project "${taken.get(botId)}"'s bot. A bot belongs to one project`);
    const mine = project.team.rows.find(r => r.botId === botId && r.role !== role);
    if (mine || Object.values(ids).includes(botId)) throw Error(`${describeBot(found)} is ${mine ? `already ${id}'s ${mine.role}` : 'given for two roles'}. A bot serves one role of one project`);
    const recorded = project.team.rows.find(r => r.role === role).botId;
    if (recorded && recorded !== botId) throw Error(`${id}'s ${role} is already recorded as bot "${recorded}". Clear that id in team.md first if the owner wants to replace it`);
    ids[role] = botId;
  }
  if (!Object.keys(ids).length) throw Error('nothing to adopt: write role=botId');
  recordBotIds(path.join(project.home, 'team.md'), ids);
  return {ids};
}

/** The one propose_team_setup plan for a project: the workers missing from its team. The team is the one
 *  the project's lead is in, as its Chief, so it always exists already and is never declared new.
 *  A project's bot is known by its Hattera id, recorded in team.md; a name alone never claims a bot
 *  outside the project's own team. Everything Hattera-side comes from the catalog (the list_team_setup
 *  result), nothing from flags or memory. The lead sends the plan unchanged.
 *  Side effect (not with readOnly): the lead's id is recorded, and so is the id of a worker found in the
 *  team under its team.md name. Returns the lead, and plan: null when every worker is already in the team. */
function setupPlan(id, opts = {}, env = process.env) {
  const project = checkProject(id, env);
  if (project.errors.length) throw Error(`project "${id}" does not pass its check; fix it first:\n${project.errors.map(e => `- ${e}`).join('\n')}`);
  const team = project.team.hatteraTeam, roles = project.profile.team.filter(r => r !== 'lead');
  if (!roles.length) throw Error(`project "${id}" has no role besides the lead, so there is no team to set up`);
  if (opts.catalog === undefined) throw Error('setup needs the catalog: save the JSON result of list_team_setup to a file and pass --catalog <file>');
  const catalog = readCatalog(opts.catalog), teamFile = path.join(project.home, 'team.md');
  const row = role => project.team.rows.find(r => r.role === role);
  const inTeam = b => b.section === team;

  const lookalike = catalog.teams.find(t => t !== team && sameTeam(t, team));
  if (lookalike) throw Error(`a team named "${lookalike}" exists, which differs from "${team}" only by case. Use that exact name in ${id}'s team.md, or another name`);

  // The project's lead is the Chief of the project's team: exactly one, and the same one every time.
  const recordedIds = new Set(project.team.rows.map(r => r.botId).filter(Boolean)), taken = idsOfOtherProjects(id, env);
  const chiefs = catalog.bots.filter(b => b.chiefOfStaff && inTeam(b)), leadId = row('lead').botId;
  if (!chiefs.length) {
    const was = leadId && catalog.bots.find(b => b.id === leadId);
    throw Error(`team "${team}" has no lead in Hattera's list.${was ? ` This project's recorded lead is ${describeBot(was)}.` : ''} Either the "Hattera team:" line in ${id}'s team.md is not the exact name of the lead's team, and is corrected, or the project has no lead yet, and the owner imports the pack built with --team-name "${team}"`);
  }
  if (chiefs.length > 1) throw Error(`team "${team}" has more than one lead: ${chiefs.map(describeBot).join('; ')}. A project has one lead. Ask the owner which one stays`);
  const lead = chiefs[0], alsoWorker = project.team.rows.find(r => r.role !== 'lead' && r.botId === lead.id);
  if (leadId && leadId !== lead.id) throw Error(`the lead of team "${team}" is now ${describeBot(lead)}, but ${id}'s team.md records bot "${leadId}" as the lead. The project's lead changed: ask the owner. If the new lead is right, clear the lead's id in team.md and run setup again`);
  if (alsoWorker) throw Error(`the lead of team "${team}" is ${describeBot(lead)}, which ${id}'s team.md records as the ${alsoWorker.role}. A lead is never a worker: ask the owner`);
  if (taken.has(lead.id)) throw Error(`the lead of team "${team}", ${describeBot(lead)}, is already project "${taken.get(lead.id)}"'s bot. Every project has a lead of its own`);

  // Record the ids of bots that are in the project's own team under their team.md name. Inside that
  // team a name is enough: the team belongs to this project alone.
  const learned = leadId ? {} : {lead: lead.id};
  for (const role of roles) {
    if (row(role).botId) continue;
    const named = catalog.bots.filter(b => inTeam(b) && !b.chiefOfStaff && sameTeam(b.name, row(role).bot) && !taken.has(b.id) && !recordedIds.has(b.id) && !Object.values(learned).includes(b.id));
    if (named.length > 1) throw Error(`team "${team}" has more than one bot named "${row(role).bot}": ${named.map(describeBot).join('; ')}. Rename or remove one, or record the right one with: adopt ${id} ${role}=<bot id>`);
    if (named.length) learned[role] = named[0].id;
  }
  if (Object.keys(learned).length && !opts.readOnly) recordBotIds(teamFile, learned);
  const botId = role => row(role).botId || learned[role] || '';

  // Workers known by id: in place, or outside the team because the owner moved them. Only the owner's yes
  // (moveIn) brings one back.
  const known = roles.filter(botId).map(role => ({role, bot: catalog.bots.find(b => b.id === botId(role))}));
  const gone = known.filter(k => !k.bot);
  if (gone.length) throw Error(`${gone.map(k => `${id}'s ${k.role} (bot id ${botId(k.role)})`).join(' and ')} is not in the catalog: the bot was deleted, or you cannot reach its team. Ask the owner. To set up a new bot for the role, clear its id in team.md`);
  const away = known.filter(k => !inTeam(k.bot));
  if (away.length && !opts.moveIn) throw Error(`this project's bot is outside team "${team}": ${away.map(k => describeBot(k.bot)).join('; ')}. Ask the owner. To move it into the team, run setup again with --move-in. If it left the project, clear its id in ${id}'s team.md`);

  // Roles with no bot yet. A bot of the same name outside the team may be this project's bot that was
  // put in the wrong team, or somebody else's: only the owner can say, so nothing is moved on a name.
  const defaultModel = () => {
    const usable = catalog.instances.filter(i => i.ready && i.modelsChosen !== false && i.models && i.models.default);
    const pick = usable.find(i => i.instanceId === lead.modelSelection?.instanceId) || usable[0];
    if (!pick) throw Error('the catalog shows no ready engine with a model chosen, so a new bot has no model. Ask the owner to sign in to an engine and choose a model');
    return {instanceId: pick.instanceId, model: pick.models.default};
  };
  const operations = away.map(k => ({action: 'update', botId: k.bot.id, fields: {section: team}}));
  const unclear = [];
  for (const role of roles.filter(r => !botId(r))) {
    const same = catalog.bots.filter(b => !inTeam(b) && !b.chiefOfStaff && sameTeam(b.name, row(role).bot) && !taken.has(b.id) && !recordedIds.has(b.id));
    if (same.length) unclear.push(`${role}: ${same.map(describeBot).join('; ')}`);
    else operations.push({action: 'create', key: role, fields: {name: row(role).bot, title: project.roles[role].meta.title, soul: soul(role, {project: id}, env), section: team, modelSelection: defaultModel()}});
  }
  const alsoNamedBy = fs.readdirSync(projectsHome(env)).sort().filter(other => other !== id && exists(path.join(projectsHome(env), other, 'team.md'))
    && parseTeam(read(path.join(projectsHome(env), other, 'team.md'))).rows.some(r => !r.botId && roles.some(role => !botId(role) && sameTeam(r.bot, row(role).bot))));
  if (unclear.length) throw Error(`a bot with the name of one of ${id}'s bots already exists outside team "${team}":\n${unclear.map(u => `- ${u}`).join('\n')}\n${alsoNamedBy.length ? `Project ${alsoNamedBy.map(o => `"${o}"`).join(' and ')} uses the same name for a bot that has no id yet, so it may be that project's. ` : ''}Ask the owner which it is. If it is this project's bot, record it: node tools/factory.cjs adopt ${id} <role>=<bot id> --catalog <file>, then run setup again with --move-in and it is moved into the team. If it is not, give this project's bot another name in team.md`);

  const result = {team, lead, recorded: learned, inPlace: known.filter(k => inTeam(k.bot)).map(k => k.role), seen: {teams: catalog.teams.length, bots: catalog.bots.length}};
  if (!operations.length) return {...result, plan: null, creates: 0, moves: 0, later: 0};
  const max = opts.max || PLAN_MAX, now = operations.slice(0, max);
  const plan = {reason: `Set up the ${team} team for project ${id}: ${roles.join(', ')}.`, operations: now};
  return {...result, plan, creates: now.filter(o => o.action === 'create').length, moves: now.filter(o => o.action === 'update').length, later: operations.length - now.length};
}

// ---- ready: the gate before any work ----
const PREVIEW_MAX_AGE_MIN = 60;
/** Hattera's id for a pool entry (server/routing/lead-routing.ts candidateId), so a candidate can be
 *  shown by its model name. When Hattera changes the form, no name matches and the id is shown alone. */
function poolEntryId(instanceId, model, variant = '') {
  const digest = require('node:crypto').createHash('sha256').update(`${instanceId}\u0000${model}\u0000${variant}`).digest();
  return BigInt(`0x${digest.subarray(0, 8).toString('hex')}`).toString(36).padStart(5, '0').slice(-5);
}
const priceOf = option => {
  const p = option && option.price;
  if (p && p.basis === 'metered' && p.usdPerMTok) return `$${p.usdPerMTok.input}/$${p.usdPerMTok.output}`;
  return p && p.basis && p.basis !== 'unknown' ? p.basis : 'price not known to Hattera';
};

/** Reads one route_preview result, as Hattera words it for a lead. Costs are per million tokens. */
function parseRoutePreview(text) {
  const t = String(text || '').trim();
  if (!t) return {ok: false, error: 'the file is empty'};
  const head = t.match(/^Role ([a-z][a-z0-9_-]*), default tier ([^.(]+?)(?: \(([^)]*)\))?\./m);
  if (!head) return {ok: false, error: t.split('\n')[0].slice(0, 300)};
  const candidates = [];
  let tier = null;
  for (const line of t.split('\n').slice(1)) {
    // A candidate is: rank, id, cost, then the context window (200k, 1.5m or ctx?).
    const c = line.match(/^(\d+) (\S+) (\S+) (?:ctx\?|\d+(?:\.\d+)?[km]) /);
    if (c) { if (tier) candidates.push({rank: Number(c[1]), id: c[2], tier, cost: c[3]}); continue; }
    // A tier header is the tier's own label, which the owner may word freely, and a colon.
    const header = line.match(/^(.{1,40}):$/);
    if (header && !/^(Excluded|Candidates)\b/.test(header[1])) tier = header[1].trim();
  }
  const more = Number((t.match(/^(\d+) more candidates rank below/m) || [])[1] || 0);
  const excluded = (t.match(/^Excluded: (.+)$/m) || [])[1] || '';
  const asked = head[3] || '';
  if (!candidates.length) return {ok: false, role: head[1], defaultTier: head[2].trim(), asked, error: `no model in the pool can serve Hattera's ${head[1]} role now${excluded ? ` (excluded: ${excluded})` : ''}`};
  return {ok: true, role: head[1], defaultTier: head[2].trim(), asked, candidates, total: candidates.length + more, excluded};
}

/** The gate before any work on a project. Its one rule: the owner has seen, and said yes to, the
 *  models and prices the lead and every role would run on, taken from Hattera's own answers. That
 *  holds for every project's first run and again whenever any of it changes, whatever the pool looks
 *  like. A blocker stops work. Things worth a second look are listed as warnings inside the same
 *  report; they do not decide whether the owner is asked. */
function readiness(id, opts = {}, env = process.env) {
  const setup = setupPlan(id, {catalog: opts.catalog, readOnly: true}, env);
  const project = checkProject(id, env), catalog = readCatalog(opts.catalog);
  const roles = project.profile.team.filter(r => r !== 'lead'), blockers = [], warnings = [], lines = [];
  if (setup.plan) blockers.push(`the team is not set up: ${setup.creates} bot(s) to create and ${setup.moves} to move into team "${setup.team}". Run setup and send its plan first`);

  // Every model Hattera offers, by the engine's own name for it and its price.
  const offered = [];
  for (const i of catalog.instances.filter(x => x.ready && x.modelsChosen !== false)) for (const o of (i.models && i.models.options) || []) {
    offered.push({key: `${i.instanceId}/${o.id}`, id: poolEntryId(i.instanceId, o.id), runsAs: o.listedAs && o.listedAs !== o.id ? o.listedAs : '', price: priceOf(o)});
  }
  const describe = m => `${m.key}${m.runsAs ? ` (the engine lists it as "${m.runsAs}")` : ''}, ${m.price}`;
  const named = candidateId => { const m = offered.find(o => o.id === candidateId); return m ? `${m.key}${m.runsAs ? ` ("${m.runsAs}")` : ''}` : `id ${candidateId}`; };
  lines.push('Models Hattera offers this team (price per million tokens, in/out):', ...(offered.length ? offered.map(m => `- ${describe(m)}`) : ['- none']));
  if (!offered.length) blockers.push('Hattera offers no model: no engine is ready with a model in the pool. The owner signs in to an engine and admits models (Settings, Bots and models)');

  // The lead's own model: it runs on its own selection, not on a route, and it reads the most.
  const leadState = [setup.lead].map(b => {
    const sel = b.modelSelection || {}, key = `${sel.instanceId}/${sel.model}`, m = offered.find(o => o.key === key);
    lines.push(`Lead ${b.name}: default model ${m ? describe(m) : `${key}, which is not among the models offered`}. A thread can be set to another model in Hattera; this is the default.`);
    if (!m) warnings.push(`the lead ${b.name}'s default model ${key} is not in the list Hattera offers, so its price is not shown here`);
    return [b.id, key, m ? m.price : null, m ? m.runsAs : null];
  });

  // What each role would run on: the usual route, and the dearest one a high-risk task can take.
  const routeState = [], firstChoice = {}, hatteraRole = {};
  for (const role of roles) {
    const state = [role];
    for (const kind of ['', 'high']) {
      const name = kind ? `${role}.high` : role, file = `${name}.txt`, given = (opts.routes || {})[name];
      if (given === undefined) { blockers.push(`no route preview ${kind ? 'at high risk ' : ''}for ${role}: call route_preview for the ${role} bot${kind ? ' with risk high' : ''} and save the result as ${file}`); state.push(null); continue; }
      const age = opts.ages && opts.ages[name];
      if (age !== undefined && age > PREVIEW_MAX_AGE_MIN) { blockers.push(`${file} is ${Math.round(age)} minutes old; a route can change, so take it again (the limit is ${PREVIEW_MAX_AGE_MIN} minutes)`); state.push(null); continue; }
      const r = parseRoutePreview(given);
      if (!r.ok) { blockers.push(`${role} cannot be routed${kind ? ' at high risk' : ''}. Hattera says: ${r.error}`); state.push(null); continue; }
      if (kind && !/high-risk/.test(r.asked)) { blockers.push(`${file} was not asked with risk high (its first line says "${r.asked || 'no risk given'}"); take it again with risk high`); state.push(null); continue; }
      const top = r.candidates[0];
      lines.push(`${role}${kind ? ', high risk' : ''}: Hattera role ${r.role}, ${r.total} candidate(s); first choice ${named(top.id)} on the ${top.tier} tier at ${top.cost}.`);
      state.push([r.role, top.id, top.tier, top.cost]);
      if (!kind) { firstChoice[role] = top; hatteraRole[role] = r.role; if (r.total === 1) warnings.push(`${role} has one candidate, so Hattera cannot choose between models for it`); }
      if (!/^\$|^free$|^sub$/.test(top.cost)) warnings.push(`Hattera does not know the price of ${role}'s first choice${kind ? ' at high risk' : ''} (${top.cost})`);
    }
    routeState.push(state);
  }
  const routed = Object.keys(firstChoice);
  // Roles that share a first-choice model. The pack does not guess which role checks which: it says who shares.
  const sharing = new Map();
  for (const role of routed) sharing.set(firstChoice[role].id, [...(sharing.get(firstChoice[role].id) || []), role]);
  for (const [modelId, group] of sharing) if (group.length > 1) warnings.push(`${group.join(', ')} run on the same model (${named(modelId)}); where one of them checks another's work, that check is not an independent one`);
  for (const [i, a] of routed.entries()) for (const b of routed.slice(i + 1)) if (hatteraRole[a] === hatteraRole[b]) warnings.push(`${a} and ${b} were both previewed as Hattera's ${hatteraRole[a]} role; check that neither file is a copy of the other`);
  if (!project.profile.checks.length) warnings.push('the profile lists no check command, so nothing proves a change');
  // What the factory cannot read from Hattera: said, never guessed.
  const unknown = ['whether Hattera has this project registered with check commands it can run itself (without that, checks are the builder\'s own report)', 'each bot\'s approval level (at Ask, every command waits for the owner)', 'the model of a thread the owner set by hand, which overrides a bot\'s default'];

  const state = {team: setup.team, bots: project.team.rows.filter(r => r.botId).map(r => [r.role, r.botId]), offered: offered.map(m => [m.key, m.runsAs, m.price]).sort(),
    leads: leadState, routes: routeState, checks: project.profile.checks.map(c => [c.name, c.command]), warnings};
  const fingerprint = require('node:crypto').createHash('sha256').update(JSON.stringify(state)).digest('hex').slice(0, 12);
  const file = path.join(project.home, 'ready.json');
  let accepted = null;
  if (exists(file)) try { accepted = JSON.parse(read(file)); } catch { accepted = null; }
  let stillAccepted = Boolean(accepted && accepted.fingerprint === fingerprint);
  if (opts.accept !== undefined && !blockers.length) {
    if (opts.accept !== fingerprint) throw Error(`the code "${opts.accept}" is not the code of the report for the state as it is now (${fingerprint}). Show the owner the current report first; their yes is to that one`);
    const summary = [...leadState.map(l => `lead: ${l[1]}${l[3] ? ` ("${l[3]}")` : ''} at ${l[2] || 'price not shown'}`), ...routeState.map(r => `${r[0]}: ${r[1] ? `${named(r[1][1])} at ${r[1][3]}` : 'not routed'}; high risk: ${r[2] ? `${named(r[2][1])} at ${r[2][3]}` : 'not routed'}`)];
    fs.writeFileSync(file, JSON.stringify({fingerprint, acceptedAt: new Date(opts.now || Date.now()).toISOString(), accepted: summary, firstChoices: Object.fromEntries(routeState.map(r => [r[0], {usual: r[1] && {id: r[1][1], cost: r[1][3]}, highRisk: r[2] && {id: r[2][1], cost: r[2][3]}}])), warnings}, null, 2) + '\n');
    stillAccepted = true;
  }
  if (opts.accept !== undefined && blockers.length) throw Error(`nothing to accept while work is blocked:\n${blockers.map(b => `- ${b}`).join('\n')}`);
  const status = blockers.length ? 'blocked' : stillAccepted ? 'ready' : 'owner';
  return {status, blockers, warnings, unknown, lines, fingerprint, changedSinceAccepted: Boolean(accepted && !stillAccepted)};
}

function readinessReport(id, r) {
  const out = [`Readiness of project ${id}: ${r.status === 'ready' ? 'READY' : r.status === 'blocked' ? 'BLOCKED, no work can start' : 'THE OWNER SAYS YES OR NO before work starts'}.`, '', ...r.lines];
  if (r.blockers.length) out.push('', 'Blocked by:', ...r.blockers.map(b => `- ${b}`));
  if (r.warnings.length) out.push('', 'Worth a second look:', ...r.warnings.map(w => `- ${w}`));
  out.push('', 'The factory cannot read these from Hattera; ask the owner once:', ...r.unknown.map(u => `- ${u}`));
  if (r.status === 'ready') out.push('', 'The owner accepted exactly this state.');
  if (r.status === 'owner') out.push('', `${r.changedSinceAccepted ? 'Something changed since the owner last said yes. ' : ''}Show the owner this whole report, with every price. Start no work. On their yes to it, run the same command again with --accept ${r.fingerprint}.`);
  return out.join('\n') + '\n';
}

/** The state the owner accepted, short enough to compare a single route preview against. */
function acceptedState(id, env = process.env) {
  const file = path.join(projectsHome(env), id, 'ready.json');
  if (!exists(file)) return null;
  try { return JSON.parse(read(file)); } catch { return null; }
}

module.exports = {ROOT, MANIFEST, PLAN_MAX, PREVIEW_MAX_AGE_MIN, setupPlan, adopt, readiness, readinessReport, acceptedState, parseRoutePreview, poolEntryId, teamNameFor, NAME_PLACEHOLDER, DEFAULT_NAMES, projectsHome, parseRole, parsePlaybook, parseProfile, parseTeam, checkLibrary, checkProject, init, soul, skillNames};

if (require.main === module) {
  const [command, ...rest] = process.argv.slice(2);
  const BOOLEAN = ['--confidential', '--move-in', '--status'];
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
    else if (command === 'ready') {
      if (rest.includes('--status')) {
        const a = acceptedState(positional[0]);
        console.log(a ? `Accepted by the owner ${a.acceptedAt} (code ${a.fingerprint}):\n${a.accepted.map(l => `- ${l}`).join('\n')}\nBefore a delegate, compare its route preview's first candidate with the line for that role. Another model or a higher price: delegate nothing and run the whole gate again.` : 'The owner has accepted nothing for this project yet. Run the whole gate: ready <project id> --catalog <file> --routes <folder>.');
        process.exitCode = a ? 0 : 2;
      } else {
        const file = flag('catalog'), dir = flag('routes');
        if (!file || !dir) throw Error('ready needs --catalog <file with the list_team_setup result> and --routes <folder with, per role, <role>.txt and <role>.high.txt: the unchanged route_preview results>');
        if (!exists(file)) throw Error(`no catalog file at ${file}`);
        if (!exists(dir)) throw Error(`no routes folder at ${dir}`);
        const names = list(dir, '.txt').map(n => n.replace(/\.txt$/, ''));
        const routes = Object.fromEntries(names.map(n => [n, read(path.join(dir, `${n}.txt`))]));
        const ages = Object.fromEntries(names.map(n => [n, (Date.now() - fs.statSync(path.join(dir, `${n}.txt`)).mtimeMs) / 60000]));
        const result = readiness(positional[0], {catalog: read(file), routes, ages, ...(rest.includes('--accept') ? {accept: flag('accept') || ''} : {})});
        process.stdout.write(readinessReport(positional[0], result));
        process.exitCode = result.status === 'ready' ? 0 : result.status === 'blocked' ? 1 : 2;
      }
    }
    else if (command === 'setup' || command === 'adopt') {
      const file = flag('catalog');
      if (!file) throw Error(`${command} needs --catalog <file>: save the JSON result of list_team_setup to a file first`);
      if (!exists(file)) throw Error(`no catalog file at ${file}`);
      if (command === 'adopt') {
        const made = adopt(positional[0], positional.slice(1).join(','), {catalog: read(file)});
        console.log(`Recorded in team.md: ${Object.entries(made.ids).map(([r, i]) => `${r} = ${i}`).join(', ')}. Now run: node tools/factory.cjs setup ${positional[0]} --catalog <file> (add --move-in when the bot is outside the project's team)`);
      } else {
        const made = setupPlan(positional[0], {catalog: read(file), moveIn: rest.includes('--move-in')});
        const seen = `Read from the catalog: ${made.seen.teams} team(s), ${made.seen.bots} bot(s).`;
        const recorded = Object.keys(made.recorded).length ? ` Recorded bot ids in team.md for: ${Object.keys(made.recorded).join(', ')}.` : '';
        if (made.plan) process.stdout.write(JSON.stringify(made.plan, null, 2) + '\n');
        const model = made.plan && (made.plan.operations.find(o => o.action === 'create') || {fields: {}}).fields.modelSelection;
        console.error(made.plan
          ? `${seen}${recorded}${model ? ` New bots get ${model.instanceId}/${model.model} as their default model: the default Hattera offers for the lead's engine. Which model a run really uses is routed per role; run ready to see it.` : ''} Plan for team "${made.team}": ${made.creates} bot(s) to create, ${made.moves} to move in${made.inPlace.length ? `, ${made.inPlace.length} already there` : ''}. Send it as it is with propose_team_setup. When it is applied, call list_team_setup again and run setup again: that records the new bots' ids${made.later ? ` and plans the other ${made.later} (Hattera takes ${PLAN_MAX} bots per plan)` : ''}.`
          : `${seen}${recorded} Nothing to set up: every bot of this project is in team "${made.team}".`);
      }
    }
    else { console.error('Usage: factory.cjs home | names | check [project id] | init <project id> --repo <path> [--playbooks a,b] [--roles a,b] [--names role=Name,...] [--team "Team name"] [--branch main] | soul <role> | setup <project id> --catalog <file> [--move-in] | adopt <project id> role=botId[,role=botId] --catalog <file> | ready <project id> --catalog <file> --routes <folder> [--accept <code>] | ready <project id> --status | release'); process.exit(2); }
  } catch (e) { console.error(e.message); process.exit(1); }
}
