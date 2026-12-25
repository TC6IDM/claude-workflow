#!/usr/bin/env node
// One command to give a repo the whole workflow, the way the main repo has it (claude-workflow#20).
//
//   node setup.mjs <repo> [--prefix p] [--design] [--<optional skill> …]   (one flag per extra in extras.mjs: --ios-windows, --research, …)
//                         [--github] [--dry]
//
// 1. The scripts: sync.mjs --init on a repo with no config yet (config.mjs and the SKILL.repo.md
//    files from templates/), otherwise sync.mjs.
//    With the redesign method, the third-party design skills it reads that the repo lacks (git, the network).
// 2. .claude/settings.json: the guard, permission, budget, compaction and Inbox hooks and the status
//    line, merged in. The repo's own hooks, permissions and status line are kept.
// 3. CLAUDE.md: the "Shared workflow library" section, when it has none.
// 4. .github: starter issue forms and the board-tidy workflow, each only when the file is missing.
// 5. The shared tests.
// 6. --github, once config.mjs is filled in: bootstrap.mjs (labels, milestones, the board copied from
//    the template with every view and column, the repo linked, the pinned Inbox), then board-sync.mjs.
// Then it lists what is left by hand. Safe to run again: each step changes only what is missing.
// --dry prints every step and writes nothing.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { EXTRAS } from './extras.mjs';
import { mergeSettings, fill, sectionTokens, withSection } from './setup-lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = n => args.includes(`--${n}`);
const opt = n => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : null; };
const target = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--prefix');
if (!target) { console.log('usage: node setup.mjs <repo> [--prefix p] [--design] ' + EXTRAS.map(e => `[--${e.name}]`).join(' ') + ' [--github] [--dry]'); process.exit(2); }
const REPO = resolve(target);
const dry = flag('dry');
const read = p => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const put = (p, text) => { if (dry) return; mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); };
const node = (list, cwd = REPO, extra = {}) => execFileSync(process.execPath, list, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 10 * 60000, ...extra });
const say = s => console.log(s);
const left = [];

// ---- the prefix and the config ----
const skills = join(REPO, '.claude', 'skills');
const found = existsSync(skills) ? readdirSync(skills).filter(d => d.endsWith('-issues')).map(d => d.replace(/-issues$/, '')) : [];
const PREFIX = opt('prefix') || found[0];
if (!PREFIX) { console.log('This repo has no <prefix>-issues folder yet: pass --prefix <short name> (e.g. --prefix rtb).'); process.exit(2); }
const cfgPath = join(skills, `${PREFIX}-issues`, 'config.mjs');
const fresh = !existsSync(cfgPath);

say(`${dry ? '[dry] ' : ''}setting up ${REPO} (prefix ${PREFIX})`);
// 1. scripts
const syncArgs = [join(HERE, 'sync.mjs'), REPO, '--prefix', PREFIX, ...(flag('design') ? ['--design'] : []), ...EXTRAS.filter(e => flag(e.name)).map(e => `--${e.name}`), ...(dry ? ['--dry'] : [])];
try {
  if (fresh) say(node([...syncArgs, '--init']).trim().split('\n').slice(-3).map(l => '  ' + l).join('\n'));
  if (!dry) say(node(syncArgs).trim().split('\n').slice(-2).map(l => '  ' + l).join('\n'));
  // 1b. the third-party skills the redesign method reads (claude-workflow#35): the one part of a setup that fetches.
  const designs = existsSync(skills) ? readdirSync(skills).find(d => existsSync(join(skills, d, 'scripts', 'design-skills.mjs'))) : null;
  if (!dry && designs) {
    const tool = join(skills, designs, 'scripts', 'design-skills.mjs');
    try { say(node([tool, '--install']).trim().split('\n').map(l => '  ' + l).join('\n')); }
    catch (e) { say(String(e.stdout || e.message).trim().split('\n').map(l => '  ' + l).join('\n')); left.push(`the design skills that did not come: node ${relative(REPO, tool).replace(/\\/g, '/')} --install`); }
  }
} catch (e) { say(`  sync.mjs failed: ${String(e.stdout || e.stderr || e.message).trim().split('\n').slice(-3).join(' ')}`); process.exit(1); }

let cfg = null;
if (existsSync(cfgPath)) { try { cfg = await import(pathToFileURL(cfgPath).href + `?t=${Date.now()}`); } catch { /* not filled in yet */ } }
const filled = cfg && cfg.REPO_NAME && cfg.REPO_NAME !== 'CHANGE-ME';
let slug = filled ? cfg.REPO : null;
if (!slug) { try { slug = execFileSync('git', ['-C', REPO, 'remote', 'get-url', 'origin'], { encoding: 'utf8' }).trim().replace(/\.git$/, '').split(/[/:]/).slice(-2).join('/'); } catch { slug = null; } }
if (!filled) left.push(`fill in ${relative(REPO, cfgPath)} (REPO_NAME, labels, milestones, PLATFORM), then run this again`);

// 2. settings.json
const settingsPath = join(REPO, '.claude', 'settings.json');
let existing = {};
if (existsSync(settingsPath)) { try { existing = JSON.parse(read(settingsPath)); } catch { say('  .claude/settings.json does not parse: left alone, add the hooks by hand'); existing = null; } }
if (existing) {
  const template = JSON.parse(fill(read(join(HERE, 'templates', 'settings.template.json')), { PREFIX }));
  const { settings, added } = mergeSettings(existing, template);
  if (added.length) { put(settingsPath, JSON.stringify(settings, null, 2) + '\n'); for (const a of added) say(`  settings.json: ${a}`); }
  else say('  settings.json: every hook already there');
}

// 3. CLAUDE.md
const claudePath = join(REPO, 'CLAUDE.md');
const extras = EXTRAS.filter(e => flag(e.name) || cfg?.[e.config]);
const section = fill(read(join(HERE, 'templates', 'claude-md-section.md')), sectionTokens({ prefix: PREFIX, design: flag('design') || Boolean(cfg?.DESIGN), extras }));
const { text, added } = withSection(existsSync(claudePath) ? read(claudePath) : '', section);
if (added) { put(claudePath, text); say('  CLAUDE.md: the "Shared workflow library" section added (read it over)'); }
else say('  CLAUDE.md: has the section already');

// 4. .github starters
const G = join(HERE, 'templates', 'github');
const walk = d => readdirSync(d).flatMap(n => statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]);
for (const src of walk(G)) {
  const rel = relative(G, src).replace(/\\/g, '/');
  const dest = join(REPO, '.github', rel);
  if (existsSync(dest)) continue;
  if (/\{\{REPO\}\}/.test(read(src)) && !slug) { left.push(`.github/${rel}: no repo name yet (fill config.mjs and run again)`); continue; }
  put(dest, fill(read(src), { PREFIX, REPO: slug || '' }));
  say(`  .github/${rel}: added`);
}

// 5. tests
if (!dry) {
  try { node(['--test', '.claude/tests/*.test.mjs']); say('  shared tests: pass'); }
  catch (e) { say(`  shared tests FAIL: ${String(e.stdout || '').split('\n').filter(l => /✖/.test(l)).slice(0, 5).join(' | ')}`); left.push('make the shared tests pass (node --test ".claude/tests/*.test.mjs")'); }
}

// 6. GitHub
const issuesDir = join(skills, `${PREFIX}-issues`);
if (flag('github') && filled) {
  for (const script of ['bootstrap.mjs', 'board-sync.mjs']) {
    try { say(node([join(issuesDir, script), ...(dry ? ['--dry'] : [])]).trim().split('\n').map(l => '  ' + l).join('\n')); }
    catch (e) { say(`  ${script} failed: ${String(e.stdout || e.stderr || e.message).trim().split('\n').slice(-3).join(' ')}`); }
  }
} else if (filled) left.push(`node setup.mjs ${target} --github (or bootstrap.mjs, then board-sync.mjs): labels, milestones, the board with every view and column, the Inbox`);

left.push('Claude\'s memory: once per computer, the steps in docs/claude-memory/README.md (autoMemoryDirectory in .claude/settings.local.json)');
left.push('on the board: Workflows → "Auto-add to project" on, for this repo (GitHub\'s API can\'t switch it on)');
for (const e of extras) left.push(`.claude/skills/${PREFIX}-${e.name}: ${e.then}`);
left.push(`a PROJECT_TOKEN secret (a classic token with the repo, project, read:org and read:discussion scopes; the same token can serve several repos) in the repo's Actions secrets, for the board-tidy workflow${slug ? `: https://github.com/${slug}/settings/secrets/actions` : ''}`);
say('\nLeft by hand (BY HAND lines need a browser: a Claude session with Claude in Chrome does them; without it, the person, or a session with Code Mode off):');
for (const l of left) say(`  - [ ] ${l}`);
say('\nThen commit on a branch and open a PR (the repo\'s own rules for commits apply).');
