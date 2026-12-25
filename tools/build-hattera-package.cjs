#!/usr/bin/env node
// Builds the Hattera package (openmaus.package v2) for this factory: one lead bot, its standing
// instructions and the core skills. Every other bot is created per project by the lead, with a name
// the owner chooses, so the package fixes no names. The instructions point at this checkout, so build
// the package on the computer that will use it.
// Usage:
//   node tools/build-hattera-package.cjs [--lead-name <name>] [--team-name <name> | --project <project id>] [--root <factory root>]
//                                        [--projects-home <dir>] [--out <file>] [--hattera <Hattera source dir>]
//   --lead-name      what the lead bot is called (default: the factory's name for it; rename it in Hattera at any time)
//   --team-name      the project's team: importing creates it with the lead as its Chief. One package per project
//   --project        names the team after the project id, as factory.cjs init does; --team-name wins
//   --projects-home  where each project's private files live (default: factory-projects next to the root)
//   --hattera        validate with Hattera's own parser (shared/package-format.ts; needs Node 22.6+)
const fs = require('node:fs');
const path = require('node:path');

const {teamNameFor} = require('./factory.cjs');

const REPO = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(REPO, 'pack', 'manifest.json'), 'utf8'));
const slash = p => p.replace(/\\/g, '/');

function render(text, vars) { return text.replace(/\{\{(\w+)\}\}/g, (all, key) => key in vars ? vars[key] : all); }

function cleanName(value, what) {
  const name = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!name) throw Error(`${what} is empty`);
  if (name.length > 60) throw Error(`${what} is longer than 60 characters`);
  return name;
}

function skillEntries() {
  const dir = path.join(REPO, 'skills');
  return fs.readdirSync(dir).filter(n => fs.existsSync(path.join(dir, n, 'SKILL.md'))).sort().map(name => {
    const instructions = fs.readFileSync(path.join(dir, name, 'SKILL.md'), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
    const fm = instructions.match(/^---\n([\s\S]*?)\n---/);
    if (!fm) throw Error(`${name}/SKILL.md has no frontmatter`);
    const desc = (fm[1].match(/^description:\s*(.+)$/m) || [])[1];
    if (!desc) throw Error(`${name}/SKILL.md has no description`);
    return {name, description: desc.trim(), source: `${manifest.repository}/skills/${name}`, instructions};
  });
}

function build(options = {}) {
  const root = path.resolve(options.root || REPO);
  const vars = {RELEASE: manifest.release, FACTORY_ROOT: slash(root), PROJECTS_HOME: slash(path.resolve(options.projectsHome || path.join(root, '..', 'factory-projects')))};
  const leadName = cleanName(options.leadName ?? manifest.defaults.names.lead, 'the lead name');
  const teamName = cleanName(options.teamName ?? (options.project ? teamNameFor(options.project) : manifest.defaults.teamName), 'the team name');
  const skills = skillEntries();
  const have = new Set(skills.map(s => s.name));
  for (const s of manifest.lead.skills) if (!have.has(s)) throw Error(`the lead's skill "${s}" is missing from skills/`);
  const lead = manifest.lead;
  return {
    format: 'openmaus.package', version: 2,
    package: {
      id: manifest.id, release: manifest.release, name: manifest.name, tagline: manifest.tagline,
      summary: manifest.summary, notes: manifest.notes, category: manifest.category,
      author: manifest.author, license: manifest.license, tags: manifest.tags, outcomes: manifest.outcomes,
      setupMinutes: manifest.setupMinutes, requirements: manifest.requirements,
      team: {name: teamName, brief: render(manifest.teamBrief, vars), leader: lead.key},
      agents: [{
        key: lead.key, name: leadName, title: lead.title, description: lead.description,
        soul: render(fs.readFileSync(path.join(REPO, 'pack', 'lead.md'), 'utf8').replace(/\r\n/g, '\n'), vars),
        appearance: lead.appearance, approval: 'ask', role: lead.role, skills: lead.skills,
      }],
      skills: {version: 1, entries: skills},
    },
  };
}

async function validate(doc, hattera) {
  const mod = await import(require('node:url').pathToFileURL(path.join(hattera, 'shared', 'package-format.ts')).href);
  const parsed = mod.parsePackageDocument(doc, {trust: 'file'});
  return {agents: parsed.package.agents.length, skills: parsed.package.skills?.entries.length ?? 0,
    secrets: mod.packageSecretFindings(parsed), warnings: mod.packageScanFindings(parsed)};
}

module.exports = {build, render};

if (require.main === module) (async () => {
  const args = process.argv.slice(2), val = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined; };
  try {
    const out = path.resolve(val('--out') || path.join(REPO, 'dist', 'software-factory.openmaus.json'));
    const doc = build({root: val('--root'), projectsHome: val('--projects-home'), leadName: val('--lead-name'), teamName: val('--team-name'), project: val('--project')});
    fs.mkdirSync(path.dirname(out), {recursive: true});
    fs.writeFileSync(out, JSON.stringify(doc, null, 2) + '\n');
    const lead = doc.package.agents[0];
    console.log(`wrote ${out}\n  team: ${doc.package.team.name} (importing creates the lead in this team, which is the project's team)\n  lead: ${lead.name}${val('--lead-name') ? '' : ' (the default name; pass --lead-name to choose your own, or rename it in Hattera)'}\n  skills: ${doc.package.skills.entries.map(s => s.name).join(', ')}`);
    const hattera = val('--hattera');
    if (hattera) {
      const v = await validate(doc, path.resolve(hattera));
      console.log(`  Hattera parser: OK (${v.agents} bot, ${v.skills} skills, ${v.secrets.length} secret findings, ${v.warnings.length} scan warnings)`);
      for (const w of v.warnings) console.log(`    warning ${w.part}: ${w.warning}`);
    }
  } catch (e) { console.error(e.message); process.exit(1); }
})();
