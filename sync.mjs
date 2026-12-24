#!/usr/bin/env node
// Copies this package into a repo's .claude/ and records what it copied.
//
//   node sync.mjs <repo> [--prefix ezaa] [--dry] [--check] [--init]
//
//   (no flag)  copy the shared scripts, tests and hook, regenerate both SKILL.md files, write
//              .claude/workflow.lock.json. Files the repo owns are never touched (below).
//   --dry      say what would change; write nothing.
//   --check    exit 1 when a shared file in the repo differs from the lock (someone edited the
//              copy instead of this package) or from this package (the repo is behind).
//   --init     a repo that has no config yet: write config.mjs and the two SKILL.repo.md files
//              from templates/ (edit them, then sync again).
//   --design   also install the visual-redesign method (design/): <prefix>-visual-redesign with
//              its references and sweep scripts. With --init it also writes the repo-owned
//              pieces: SKILL.repo.md, scripts/layout.config.mjs and the two agents. Repos whose
//              config.mjs exports DESIGN = true get it on every sync.
//
//   --<name>   for each optional skill in extras.mjs (--ios-windows, --research, …): also install it:
//              its shared scripts and text on every sync, its config, SKILL.repo.md and agent once, from
//              their templates. Once is enough: the lock remembers. Or switch it on in config.mjs (each
//              extra's `config` name, e.g. IOS_WINDOWS = true).
//
// The repo owns: <prefix>-issues/config.mjs, <prefix>-issues/SKILL.repo.md,
// <prefix>-sprint/SKILL.repo.md, <prefix>-untangle/SKILL.repo.md (written from its template when missing), and with design: <prefix>-visual-redesign/SKILL.repo.md,
// <prefix>-visual-redesign/scripts/layout.config.mjs, .claude/agents/<prefix>-{today-capture,visual-qa}.md, scripts/capture.config.mjs and
// scripts/capture.steps.js; with an optional skill: its SKILL.repo.md, the files extras.mjs lists as owned and its agents; and
// .github/workflows/board-tidy.yml and docs/claude-memory/README.md (each written once, when missing). Everything else this script writes is shared: change it HERE.
// The prefix is read from the repo's existing `<prefix>-issues` folder, or the lock, or --prefix.
//
// Pure Node, no packages: a sprint never depends on the network.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { EXTRAS } from './extras.mjs';
import { standingYes } from './setup-lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = n => args.includes(`--${n}`);
const opt = n => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : null; };
const target = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--prefix');
if (!target) { console.log('usage: node sync.mjs <repo> [--prefix p] [--dry] [--check] [--init]'); process.exit(2); }
const REPO = resolve(target);
const CLAUDE = join(REPO, '.claude');
const dry = flag('dry') || flag('check');

const sha = s => createHash('sha256').update(s).digest('hex').slice(0, 16);
const read = p => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const version = read(join(HERE, 'VERSION')).trim();
const commit = (() => {
  try {
    const rev = execFileSync('git', ['-C', HERE, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const dirty = execFileSync('git', ['-C', HERE, 'status', '--porcelain'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return dirty ? `${rev}+dirty` : rev;
  } catch { return 'unknown'; }
})();

// ---- the prefix ----
let lock = null;
try { lock = JSON.parse(readFileSync(join(CLAUDE, 'workflow.lock.json'), 'utf8')); } catch { /* first sync */ }
const skillsDir = join(CLAUDE, 'skills');
const found = existsSync(skillsDir) ? readdirSync(skillsDir).filter(d => /-issues$/.test(d)).map(d => d.replace(/-issues$/, '')) : [];
const PREFIX = opt('prefix') || lock?.prefix || (found.length === 1 ? found[0] : null);
if (!PREFIX) { console.log('Which prefix? Pass --prefix <short name> (the skills become <prefix>-issues and <prefix>-sprint).'); process.exit(2); }
const ISSUES = join(skillsDir, `${PREFIX}-issues`);
const SPRINT = join(skillsDir, `${PREFIX}-sprint`);
const DESIGN = join(skillsDir, `${PREFIX}-visual-redesign`);

// ---- what gets written ----
/** @type {Map<string, string>} path (relative to the repo) -> content */
const out = new Map();
const put = (rel, text) => out.set(rel.replace(/\\/g, '/'), text);
const relOf = p => p.slice(REPO.length + 1).replace(/\\/g, '/');
const IS = join(HERE, 'issues-sprint');                       // the issues, Inbox, sprint, guard and test half (design/ is the other half)
const files = dir => readdirSync(join(IS, dir)).filter(f => statSync(join(IS, dir, f)).isFile());

for (const f of files('issues')) put(relOf(join(ISSUES, f)), read(join(IS, 'issues', f)));
for (const f of files('sprint')) put(relOf(join(SPRINT, f)), read(join(IS, 'sprint', f)));
for (const f of files('hooks')) put(relOf(join(CLAUDE, 'hooks', f)), read(join(IS, 'hooks', f)));
for (const f of files('tests')) put(relOf(join(CLAUDE, 'tests', f)), read(join(IS, 'tests', f)).replaceAll('__P__', PREFIX));
// Where the shared scripts find the repo's values: one re-export each.
put(relOf(join(SPRINT, 'repo.mjs')), `// Generated by claude-workflow sync: the sprint reads the repo's values from the issues folder.\nexport * from '../${PREFIX}-issues/config.mjs';\n`);
put(relOf(join(CLAUDE, 'hooks', 'repo.mjs')), `// Generated by claude-workflow sync: the guard reads the repo's names from the issues folder.\nexport * from '../skills/${PREFIX}-issues/config.mjs';\n`);

// The end of every shared SKILL.md: the library improves itself (the owner, 2026-12-24).
const IMPROVE = `## Improve this skill as you use it

Something here wrong, missing, slow or unclear? Fix it in claude-workflow yourself, without being asked, and release it when it is ready: the \`${PREFIX}-workflow-sync\` skill, "The library improves itself", says how and what still needs a yes. What is true of this repo only goes in its \`SKILL.repo.md\`.
`;

// ---- the repo-owned files ----
const owned = [
  [join(ISSUES, 'config.mjs'), 'templates/config.template.mjs'],
  [join(ISSUES, 'SKILL.repo.md'), 'templates/issues.repo.template.md'],
  [join(SPRINT, 'SKILL.repo.md'), 'templates/sprint.repo.template.md'],
];
const missing = owned.filter(([p]) => !existsSync(p));
if (missing.length && !flag('init')) {
  console.log(`This repo has no ${missing.map(([p]) => relOf(p)).join(', ')}. Run again with --init to write starting versions, or copy them from another repo.`);
  process.exit(2);
}
if (flag('init')) {
  for (const [p, tpl] of missing) put(relOf(p), read(join(HERE, tpl)).replaceAll('__P__', PREFIX));
}

// ---- the SKILL.md files: repo part around the shared body ----
let cfg = null;
const cfgPath = join(ISSUES, 'config.mjs');
if (existsSync(cfgPath)) cfg = await import(pathToFileURL(cfgPath).href + `?t=${Date.now()}`);
else if (out.has(relOf(cfgPath))) cfg = null; // --init in this run: render after the next sync
function render(kind, repoFile) {
  const repoRel = relOf(repoFile);
  const repoText = out.has(repoRel) ? out.get(repoRel) : existsSync(repoFile) ? read(repoFile) : null;
  if (repoText == null || !cfg) return null;
  const shared = read(join(IS, 'skill-text', `${kind}.shared.md`));
  const [before, after = ''] = repoText.split('<!-- shared -->');
  const tokens = {
    REPO: cfg.REPO, PREFIX, NAME: cfg.NAME, PROJECT_URL: cfg.PROJECT_URL, NEEDS_LIVE_TEXT: cfg.NEEDS_LIVE_TEXT,
  };
  const fill = t => t.replace(/\{\{(\w+)\}\}/g, (m, k) => {
    if (tokens[k] == null) throw new Error(`config.mjs does not export ${k} (used by the shared ${kind} SKILL text)`);
    return tokens[k];
  });
  return fill(`${before.trimEnd()}\n\n<!-- Generated by claude-workflow ${version}: edit SKILL.repo.md (this repo) or the package's issues-sprint/skill-text/ (shared), not this file. -->\n\n${shared.trim()}\n\n${after.trim()}\n\n`) + IMPROVE;
}
const issuesSkill = render('issues', join(ISSUES, 'SKILL.repo.md'));
const sprintSkill = render('sprint', join(SPRINT, 'SKILL.repo.md'));
if (issuesSkill) put(relOf(join(ISSUES, 'SKILL.md')), issuesSkill);
if (sprintSkill) put(relOf(join(SPRINT, 'SKILL.md')), sprintSkill);
// <prefix>-workflow-sync: wholly shared (no repo part), so the release itself is a skill in every repo.
// <prefix>-new-skill (claude-workflow#29): start a skill, or share one this repo made, as an optional skill of the library.
if (cfg) for (const kind of ['workflow-sync', 'new-skill']) put(relOf(join(skillsDir, `${PREFIX}-${kind}`, 'SKILL.md')),
  // {{!PREFIX}} is the token itself, for text that tells how to write one.
  read(join(IS, 'skill-text', `${kind}.md`)).replace(/\{\{(!?)(PREFIX|NAME)\}\}/g, (m, bang, k) => (bang ? `{{${k}}}` : k === 'PREFIX' ? PREFIX : cfg.NAME))
  + (kind === 'workflow-sync' ? '' : `\n${IMPROVE}`));

// <prefix>-untangle: the read-only untangle pass. Its repo part is the repo's own: a repo without one
// gets the template on its next sync (fill in its "In this repo" section), and it is never touched again.
const UNTANGLE = join(skillsDir, `${PREFIX}-untangle`);
const untangleOwned = [[join(UNTANGLE, 'SKILL.repo.md'), 'templates/untangle.repo.template.md']];
if (cfg) {
  const [repoPart, tpl] = untangleOwned[0];
  if (!existsSync(repoPart)) put(relOf(repoPart), read(join(HERE, tpl)).replaceAll('__P__', PREFIX));
  const untangleSkill = render('untangle', repoPart);
  if (untangleSkill) put(relOf(join(UNTANGLE, 'SKILL.md')), untangleSkill);
}

// The board-tidy workflow: written when the repo has none, then the repo's own (#23).
const tidyOwned = [[join(REPO, '.github', 'workflows', 'board-tidy.yml'), 'templates/github/workflows/board-tidy.yml']];
if (cfg) for (const [p, tpl] of tidyOwned) if (!existsSync(p)) put(relOf(p), read(join(HERE, tpl)).replaceAll('{{PREFIX}}', PREFIX));

// Claude's memory is kept in every repo, one folder per person (the owner, 2026-12-23): the page that says so and how
// to set a computer up, written when the repo has none, then the repo's own.
const memoryOwned = [[join(REPO, 'docs', 'claude-memory', 'README.md'), 'templates/claude-memory.README.md']];
if (cfg) for (const [p, tpl] of memoryOwned) if (!existsSync(p)) put(relOf(p), read(join(HERE, tpl)));

// ---- the visual-redesign method (design/) ----
const designOn = flag('design') || cfg?.DESIGN === true || lock?.design === true;
const captureOwned = [
  [join(DESIGN, 'scripts', 'capture.config.mjs'), 'design/visual-redesign/scripts/capture.config.template.mjs'],
  [join(DESIGN, 'scripts', 'capture.steps.js'), 'design/visual-redesign/scripts/capture.steps.template.js'],
];
const designOwned = [
  ...captureOwned,
  [join(DESIGN, 'SKILL.repo.md'), 'templates/design.repo.template.md'],
  [join(DESIGN, 'scripts', 'layout.config.mjs'), 'design/visual-redesign/scripts/layout.config.template.mjs'],
  [join(CLAUDE, 'agents', `${PREFIX}-today-capture.md`), 'design/agents/today-capture.template.md'],
  [join(CLAUDE, 'agents', `${PREFIX}-visual-qa.md`), 'design/agents/visual-qa.template.md'],
];
if (designOn) {
  const walk = (dir, base = dir) => readdirSync(dir).flatMap(f => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f), base) : [join(dir, f).slice(base.length + 1)]));
  const SRC = join(HERE, 'design', 'visual-redesign');
  for (const f of walk(join(SRC, 'references'))) put(relOf(join(DESIGN, 'references', f)), read(join(SRC, 'references', f)));
  for (const f of walk(join(SRC, 'scripts'))) {
    if (['layout.config.mjs', 'capture.config.mjs', 'capture.steps.js'].includes(f)) continue;
    put(relOf(join(DESIGN, 'scripts', f)), (f.endsWith('.mjs') || f.endsWith('.cjs')) ? read(join(SRC, 'scripts', f)) : read(join(SRC, 'scripts', f)));
  }
  // The whole-app capture came later: a repo without its two files gets the templates on its next sync.
  for (const [p, tpl] of captureOwned) if (!existsSync(p)) put(relOf(p), read(join(HERE, tpl)).replaceAll('__P__', PREFIX));
  // Written whenever they are missing, not only under --init: setup on a repo that already had a config ran sync
  // without --init, and --design installed half the skill (no SKILL.md, SKILL.repo.md, layout config or agents).
  for (const [p, tpl] of designOwned) if (!existsSync(p)) put(relOf(p), read(join(HERE, tpl)).replaceAll('__P__', PREFIX));
  const repoPart = join(DESIGN, 'SKILL.repo.md');
  const have = out.has(relOf(repoPart)) ? out.get(relOf(repoPart)) : existsSync(repoPart) ? read(repoPart) : null;
  if (have && cfg) {
    const [before, after = ''] = have.split('<!-- shared -->');
    const sharedBody = read(join(HERE, 'design', 'visual-redesign', 'skill.shared.md'));
    put(relOf(join(DESIGN, 'SKILL.md')), `${before.trimEnd()}

<!-- Generated by claude-workflow ${version}: edit SKILL.repo.md (this repo) or the package's design/visual-redesign/skill.shared.md (shared), not this file. -->

${sharedBody.trim().replaceAll('{{NAME}}', cfg.NAME).replaceAll('{{PREFIX}}', PREFIX)}

${after.trim()}

${IMPROVE}`);
  } else if (!have) console.log(`design: no ${relOf(repoPart)} yet: run with --design --init to write the repo-owned files.`);
}

// ---- the optional skills, each a folder here: only for a repo that switches one on (extras.mjs) ----
const extrasOn = EXTRAS.filter(e => flag(e.name) || cfg?.[e.config] === true || lock?.[e.lock] === true);
const extraOwned = [];
for (const e of extrasOn) {
  const SRC = join(HERE, e.name), DIR = join(skillsDir, `${PREFIX}-${e.name}`);
  const repoPart = join(DIR, 'SKILL.repo.md'), skill = join(DIR, 'SKILL.md');
  // A repo that wrote its own skill under this name keeps it until its text is moved into SKILL.repo.md.
  if (!existsSync(repoPart) && existsSync(skill) && !read(skill).includes('Generated by claude-workflow')) {
    console.log(`${e.name}: left alone: ${relOf(skill)} is this repo's own. Move what is specific to this repo into ${relOf(repoPart)} (start from templates/${e.name}.repo.template.md), then sync again.`);
    continue;
  }
  const mine = [
    [repoPart, `templates/${e.name}.repo.template.md`],
    ...e.owned.map(f => [join(DIR, f), `${e.name}/${f.replace(/(\.\w+)$/, '.template$1')}`]),
    ...e.agents.map(a => [join(CLAUDE, 'agents', `${PREFIX}-${a}.md`), `${e.name}/agents/${a}.template.md`]),
  ];
  extraOwned.push(...mine);
  const walk = (dir, base = dir) => (existsSync(dir) ? readdirSync(dir) : []).flatMap(f => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f), base) : [join(dir, f).slice(base.length + 1)]));
  for (const f of walk(join(SRC, 'skill'))) put(relOf(join(DIR, f)), read(join(SRC, 'skill', f)));
  for (const [p, tpl] of mine) if (!existsSync(p)) put(relOf(p), read(join(HERE, tpl)).replaceAll('__P__', PREFIX));
  const [before, after = ''] = (out.get(relOf(repoPart)) ?? read(repoPart)).split('<!-- shared -->');
  put(relOf(skill), `${before.trimEnd()}

<!-- Generated by claude-workflow ${version}: edit SKILL.repo.md (this repo) or the package's ${e.name}/skill.shared.md (shared), not this file. -->

${read(join(SRC, 'skill.shared.md')).trim().replaceAll('{{PREFIX}}', PREFIX)}

${after.trim()}

${IMPROVE}`);
}
// The repo's CLAUDE.md is its own; only its two sentences about asking first are brought up to the standing yes.
const claudeMd = join(REPO, 'CLAUDE.md');
if (cfg && existsSync(claudeMd)) {
  const now = read(claudeMd), next = standingYes(now, PREFIX);
  if (next !== now) put('CLAUDE.md', next);
}
const ownedAll = [[claudeMd], ...owned, ...untangleOwned, ...tidyOwned, ...memoryOwned, ...(designOn ? designOwned : []), ...extraOwned];

// ---- compare with what is there, and write ----
const state = rel => { const p = join(REPO, rel); return existsSync(p) ? read(p) : null; };
// A shared file edited in the repo since the last sync is overwritten: say so.
const hand = [];
if (lock) for (const [rel, h] of Object.entries(lock.files || {})) {
  const now = state(rel);
  if (now != null && sha(now) !== h) hand.push(rel);
}
const changes = [];
for (const [rel, text] of out) {
  const now = state(rel);
  if (now === text) continue;
  changes.push([now == null ? 'new' : 'changed', rel]);
  if (!dry) { mkdirSync(dirname(join(REPO, rel)), { recursive: true }); writeFileSync(join(REPO, rel), text); }
}
const shared = Object.fromEntries([...out].filter(([rel]) => !ownedAll.some(([p]) => relOf(p) === rel)).map(([rel, t]) => [rel, sha(t)]));
const newLock = { version, commit, prefix: PREFIX, design: designOn, ...Object.fromEntries(extrasOn.map(e => [e.lock, true])), syncedAt: new Date().toISOString().slice(0, 10), files: shared };

if (flag('check')) {
  for (const rel of hand) console.log(`edited in this repo since the last sync: ${rel}`);
  for (const [what, rel] of changes) console.log(`${what === 'new' ? 'missing' : 'behind the package'}: ${rel}`);
  console.log(changes.length || hand.length ? 'not in sync' : `in sync with claude-workflow ${version}`);
  process.exit(changes.length || hand.length ? 1 : 0);
}
for (const rel of hand) if (changes.some(([, r]) => r === rel)) console.log(`note: ${rel} had been edited in this repo; the package's copy replaced it (change the package, not the copy)`);
for (const [what, rel] of changes) console.log(`${dry ? '[dry] ' : ''}${what}: ${rel}`);
if (!dry) { mkdirSync(CLAUDE, { recursive: true }); writeFileSync(join(CLAUDE, 'workflow.lock.json'), JSON.stringify(newLock, null, 2) + '\n'); }
console.log(changes.length ? `${dry ? 'would sync' : 'synced'} ${changes.length} file(s) to claude-workflow ${version} (${commit})` : `already at claude-workflow ${version}`);
if (flag('init') && missing.length) console.log('Edit the files just written, then run sync again to generate the SKILL.md files.');
