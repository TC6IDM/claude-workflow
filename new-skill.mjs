#!/usr/bin/env node
// Starts a new optional skill in this library, or brings one a repo made, and checks it before it is shared
// (claude-workflow#29). The <prefix>-new-skill skill (issues-sprint/skill-text/new-skill.md) is the method around it.
//
//   node new-skill.mjs start <name> --about "<what it is, one line>" --description "<when to use it>"
//        [--then "<what a repo fills in>"] [--config NAME_SKILL] [--owned a.config.mjs,b.sh] [--agents x,y] [--dry]
//     The extra's folder (<name>/skill.shared.md, owned and agent templates), templates/<name>.repo.template.md,
//     its line in extras.mjs, its row in README.md and its switch in templates/config.template.mjs.
//
//   node new-skill.mjs share <repo> <skill folder> [--name <name>] [--about …] [--description …] [--then …] [--dry]
//     A skill a repo already has (.claude/skills/<skill folder>/): `start`, then its SKILL.md body as the shared
//     text ({{PREFIX}} for the repo's prefix), its frontmatter in the repo template, its other files in <name>/skill/.
//     Splitting what is the repo's from what is shared stays a person's (or Claude's) job: it prints what to look at.
//
//   node new-skill.mjs check [<name> …] [--source <repo>]
//     Every extra named (all of extras.mjs without a name): its files are there and well-formed, and nothing private
//     is in them: no repo name or prefix from repos.json, no email, home path, token, issue number, or link to one of
//     the owner's other repos; with --source, nothing of that repo either. Exit 1 on any problem: fix it, never override.
//
// It writes only inside this library, never commits or pushes. --root <dir> works on another copy (the tests use it).
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const read = p => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const walk = (dir, base = dir) => (existsSync(dir) ? readdirSync(dir) : []).flatMap(f => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f), base) : [join(dir, f).slice(base.length + 1).replace(/\\/g, '/')]));

// ---------- pure parts (tests/extras.test.mjs) ----------

/** The extra's names from its folder name: config switch and lock key. */
export function names(name, config) {
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name)) throw new Error(`"${name}" is not a skill name: lowercase words joined by "-"`);
  return {
    name,
    config: config || `${name.replace(/-/g, '_').toUpperCase()}_SKILL`,
    lock: name.replace(/-([a-z0-9])/g, (m, c) => c.toUpperCase()),
  };
}

/** The extras.mjs line for an extra. */
export function extrasLine({ name, config, lock, owned = [], agents = [], about, then }) {
  const list = a => `[${a.map(x => `'${x}'`).join(', ')}]`;
  const str = s => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  return `  { name: ${str(name)}, config: ${str(config)}, lock: ${str(lock)}, owned: ${list(owned)}, agents: ${list(agents)}, about: ${str(about)}, then: ${str(then)} },`;
}

/** A YAML-safe description: quoted when it holds ": " or starts with a character YAML reads otherwise. */
export function yamlDescription(text) {
  const t = String(text).replace(/\s+/g, ' ').trim();
  return /: |^[\s"'&*!|>%@`#[{]/.test(t) || / #/.test(t) ? `"${t.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"` : t;
}

/** The repo half: frontmatter, a title, the marker, and "In this repo" for the repo to fill in. */
export function repoTemplate({ name, description, title, intro = '', fill }) {
  return `---\nname: __P__-${name}\ndescription: ${yamlDescription(description)}\n---\n\n# ${title}\n\n${intro ? `${intro.trim()}\n\n` : ''}<!-- shared -->\n\n## In this repo\n\n(Fill in: ${fill})\n`;
}

/** SKILL.md split at its frontmatter: { front: { name, description, … } as text lines, body }. */
export function splitSkill(text) {
  const m = String(text).replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { front: {}, body: String(text) };
  const front = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^(\w[\w-]*):\s*(.*)$/);
    if (kv) front[kv[1]] = kv[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return { front, body: m[2] };
}

/** A repo's skill text in the library's terms: its prefix becomes {{PREFIX}}. */
export const sharedText = (text, prefix) => String(text).replace(new RegExp(`(?<![\\w-])${escape(prefix)}-`, 'g'), '{{PREFIX}}-');

/**
 * What must never reach this public library. `words` are names that would identify a repo (repos.json names,
 * folder names, prefixes, the source repo's own names); `owner` is the library's GitHub owner, whose other
 * repos may be private. Returns [{ what, re }].
 */
export function leakRules({ words = [], owner = '', library = 'claude-workflow' } = {}) {
  const rules = [...new Set(words.filter(w => w && w.length >= 2))].map(w => ({ what: `the name "${w}"`, re: new RegExp(`(?<![\\w-])${escape(w).replace(/[- ]/g, '[- ]?')}(?![\\w])`, 'i') }));
  rules.push(
    { what: 'an email address', re: /[\w.+-]+@[\w-]+\.[a-z]{2,}\b/i },
    { what: 'a home folder path', re: /\b[A-Za-z]:[\\/]Users[\\/](?!<)[^\\/\s]+|\/Users\/(?!<)[^/\s]+\/|\/home\/(?!<)[^/\s]+\// },
    { what: 'a token', re: /\b(ghp_|gho_|ghs_|github_pat_|xox[abpr]-|AKIA[0-9A-Z]{12}|sk-[A-Za-z0-9_-]{16})/ },
  );
  if (owner) rules.push({ what: `a link to another of ${owner}'s repos (it may be private)`, re: new RegExp(`github\\.com/${escape(owner)}/(?!${escape(library)}\\b)[\\w.-]+`, 'i') });
  return rules;
}

// Words that come before a repo's own issue number ("blocked by #12", "see #12"). Any other word before one names
// another project ("xtool #19"), whose issues are public.
const OWN_ISSUE_WORDS = new Set('by see in issue issues pr prs fixes fixed fix closes closed and or of from per to at on as after before until with was is also like under for its item in'.split(' '));

/** The lines (1-based) holding a repo's own issue number, in Markdown. */
export function issueRefs(text) {
  const t = String(text), lines = new Set();
  for (const m of t.matchAll(/#\d{1,6}(?![\w-])/g)) {
    const before = t.slice(0, m.index);
    if (/[\w/&]$/.test(before)) continue;                         // a URL anchor or an entity, not an issue
    const word = before.match(/([A-Za-z][\w.-]*)[ \t]*\r?\n?[ \t]*$/);
    if (word && /\s$/.test(before) && !OWN_ISSUE_WORDS.has(word[1].toLowerCase())) continue;
    lines.add(before.split('\n').length);
  }
  return [...lines];
}

/** Every hit in one file: [{ line, what, text }]. */
export function leaks(text, rules, { markdown = false } = {}) {
  const hits = [];
  const all = String(text).split(/\r?\n/);
  all.forEach((line, i) => {
    for (const r of rules) if (r.re.test(line)) hits.push({ line: i + 1, what: r.what, text: line.trim().slice(0, 140) });
  });
  if (markdown) for (const n of issueRefs(text)) hits.push({ line: n, what: 'an issue number', text: all[n - 1].trim().slice(0, 140) });
  return hits.sort((a, b) => a.line - b.line);
}

/** The words that name the repos in repos.json: their names, folder names and (where checked out) prefixes. */
export function repoWords(root = HERE) {
  let repos = [];
  try { repos = JSON.parse(read(join(root, 'repos.json'))).repos || []; } catch { /* none */ }
  const words = [];
  for (const r of repos) {
    words.push(r.name, basename(r.path), ...r.path.split(/[\\/]/).filter(p => p && p !== '..'));
    try { words.push(JSON.parse(read(join(resolve(root, r.path), '.claude', 'workflow.lock.json'))).prefix); } catch { /* not checked out here */ }
  }
  return [...new Set(words.filter(Boolean))];
}

/** The library's GitHub owner, from its origin remote. */
export function libraryOwner(root = HERE) {
  try { return execFileSync('git', ['-C', root, 'remote', 'get-url', 'origin'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().replace(/^.*github\.com[:/]/, '').split('/')[0]; } catch { return ''; }
}

/** The files of an extra that go out to every repo. */
export function extraFiles(root, name) {
  return [...walk(join(root, name)).map(f => `${name}/${f}`), `templates/${name}.repo.template.md`].filter(f => existsSync(join(root, f)));
}

/** Everything wrong with extra `e` in the library at `root`: [lines]. `words`/`owner` as leakRules. */
export function problems(root, e, { words = [], owner = '' } = {}) {
  const out = [];
  const has = f => existsSync(join(root, f));
  if (!has(`${e.name}/skill.shared.md`)) out.push(`${e.name}/skill.shared.md is missing (the shared half of SKILL.md)`);
  const tplPath = `templates/${e.name}.repo.template.md`;
  if (!has(tplPath)) out.push(`${tplPath} is missing (the repo's half)`);
  else {
    const tpl = read(join(root, tplPath));
    const { front } = splitSkill(tpl);
    if (front.name !== `__P__-${e.name}`) out.push(`${tplPath}: its frontmatter must say name: __P__-${e.name}`);
    if (!front.description) out.push(`${tplPath}: no description (say what it does and when to use it)`);
    const raw = tpl.match(/^description: (.*)$/m)?.[1] || '';
    if (/: /.test(raw) && !/^(["']).*\1$/.test(raw)) out.push(`${tplPath}: quote the description (it holds ": ", which breaks the frontmatter)`);
    if (!tpl.includes('<!-- shared -->')) out.push(`${tplPath}: no <!-- shared --> marker (where the shared text goes)`);
  }
  for (const f of e.owned || []) { const t = `${e.name}/${f.replace(/(\.\w+)$/, '.template$1')}`; if (!has(t)) out.push(`${t} is missing (owned file ${f})`); }
  for (const a of e.agents || []) { const t = `${e.name}/agents/${a}.template.md`; if (!has(t)) out.push(`${t} is missing (agent ${a})`); }
  if (has(`${e.name}/skill.shared.md`)) {
    const tokens = [...read(join(root, `${e.name}/skill.shared.md`)).matchAll(/\{\{(\w+)\}\}/g)].map(m => m[1]).filter(t => t !== 'PREFIX');
    if (tokens.length) out.push(`${e.name}/skill.shared.md: only {{PREFIX}} is filled in for an extra, not {{${[...new Set(tokens)].join('}}, {{')}}}`);
  }
  // sync.mjs copies <name>/skill/ as it is: a token there would reach the repo unfilled.
  for (const f of walk(join(root, e.name, 'skill'))) {
    if (/\{\{PREFIX\}\}|__P__/.test(read(join(root, e.name, 'skill', f)))) out.push(`${e.name}/skill/${f}: holds {{PREFIX}} or __P__, which a sync does not fill in skill/ (find the folder from import.meta.url or the lock)`);
  }
  const rules = leakRules({ words, owner });
  for (const f of extraFiles(root, e.name)) {
    for (const h of leaks(read(join(root, f)), rules, { markdown: f.endsWith('.md') })) out.push(`LEAK ${f}:${h.line}: ${h.what}: ${h.text}`);
  }
  const readme = has('README.md') ? read(join(root, 'README.md')) : '';
  if (!new RegExp(`^\\| \`${escape(e.name)}/\` \\|`, 'm').test(readme)) out.push(`README.md: no row for \`${e.name}/\` in "What is in it"`);
  return out;
}

// ---------- the library's files, edited in place ----------

/** extras.mjs with the line added before its closing "];" (or the same text when the extra is listed). */
export function withExtra(source, line, name) {
  if (new RegExp(`name: '${escape(name)}'`).test(source)) return source;
  const at = source.lastIndexOf('];');
  if (at < 0) throw new Error('extras.mjs has no closing "];"');
  return `${source.slice(0, at)}${line}\n${source.slice(at)}`;
}

/** README.md with a row for the extra after the last extra's row (or unchanged when it has one). */
export function withReadmeRow(readme, row, name, others) {
  if (new RegExp(`^\\| \`${escape(name)}/\` \\|`, 'm').test(readme)) return readme;
  const lines = readme.split('\n');
  let last = -1;
  lines.forEach((l, i) => { if (others.some(o => l.startsWith(`| \`${o}/\` |`))) last = i; });
  if (last < 0) throw new Error('README.md: no row of another optional skill to put it after');
  lines.splice(last + 1, 0, row);
  return lines.join('\n');
}

/** templates/config.template.mjs with the extra's switch after the last one (or unchanged). */
export function withSwitch(source, config, about, others) {
  if (new RegExp(`^export const ${escape(config)} =`, 'm').test(source)) return source;
  const lines = source.split('\n');
  let last = -1;
  lines.forEach((l, i) => { if (others.some(o => l.startsWith(`export const ${o} =`))) last = i; });
  if (last < 0) throw new Error('templates/config.template.mjs: no other optional skill switch to put it after');
  lines.splice(last + 1, 0, `${`export const ${config} = false;`.padEnd(64)}// true: ${about}`);
  return lines.join('\n');
}

// ---------- the commands ----------

async function main(argv) {
  const args = argv.slice(2);
  const opt = n => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
  const flag = n => args.includes(`--${n}`);
  const valued = new Set(['about', 'description', 'then', 'config', 'owned', 'agents', 'name', 'source', 'root']);
  const plain = args.filter((a, i) => !a.startsWith('--') && !(args[i - 1]?.startsWith('--') && valued.has(args[i - 1].slice(2))));
  const [cmd, ...rest] = plain;
  const ROOT = resolve(opt('root') || HERE);
  const dry = flag('dry');
  const { EXTRAS } = await import(pathToFileURL(join(ROOT, 'extras.mjs')).href + `?t=${Date.now()}`);
  const writes = new Map();
  const put = (rel, text) => writes.set(rel, text);
  const commit = () => {
    for (const [rel, text] of writes) {
      const p = join(ROOT, rel);
      const was = existsSync(p) ? read(p) : null;
      if (was === text) continue;
      console.log(`${dry ? '[dry] ' : ''}${was == null ? 'new' : 'changed'}: ${rel}`);
      if (!dry) { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); }
    }
  };

  function start(name, { about, description, then, config, owned = [], agents = [], title, intro, body } = {}) {
    const n = names(name, config);
    if (!about || !description) throw new Error('start needs --about "<what it is, one line>" and --description "<what it does and when to use it>"');
    then ||= `fill in "In this repo" in its SKILL.repo.md`;
    if (EXTRAS.some(e => e.name === name)) console.log(`${name} is already in extras.mjs: only what is missing is written`);
    if (EXTRAS.some(e => e.config === n.config && e.name !== name)) throw new Error(`${n.config} is another extra's switch: pass --config`);
    const e = { ...n, owned, agents, about, then };
    const rel = f => `${name}/${f}`;
    if (!existsSync(join(ROOT, rel('skill.shared.md')))) put(rel('skill.shared.md'), body ?? `<!-- The shared method of the ${name} skill: what every repo does the same way. Paths to its files are .claude/skills/{{PREFIX}}-${name}/…; a repo's own values go in its SKILL.repo.md ("In this repo"). -->\n\n## Steps\n\n1. (The method, step by step.)\n`);
    const tpl = `templates/${name}.repo.template.md`;
    if (!existsSync(join(ROOT, tpl))) put(tpl, repoTemplate({ name, description, title: title || about.charAt(0).toUpperCase() + about.slice(1), intro, fill: 'what only this repo has for it: its paths, commands, servers, labels, names and rules' }));
    for (const f of owned) { const t = rel(f.replace(/(\.\w+)$/, '.template$1')); if (!existsSync(join(ROOT, t))) put(t, f.endsWith('.md') ? `(This repo's ${f}: fill in.)\n` : f.endsWith('.sh') ? `# This repo's values for the ${name} skill: fill in.\n` : `// This repo's values for the ${name} skill: fill in.\nexport default {};\n`); }
    for (const a of agents) { const t = rel(`agents/${a}.template.md`); if (!existsSync(join(ROOT, t))) put(t, `---\nname: __P__-${a}\ndescription: ${yamlDescription(`(what this agent does, and when the ${name} skill calls it)`)}\n---\n\n(The agent's instructions. This file is the repo's own once written.)\n`); }
    put('extras.mjs', withExtra(read(join(ROOT, 'extras.mjs')), extrasLine(e), name));
    const others = EXTRAS.map(x => x.name).filter(x => x !== name);
    put('README.md', withReadmeRow(read(join(ROOT, 'README.md')), `| \`${name}/\` | ${about.charAt(0).toUpperCase() + about.slice(1)} (\`${n.config} = true\`, or \`--${name}\`). The repo's own values are in its \`SKILL.repo.md\`${owned.length ? ` and ${owned.map(f => `\`${f}\``).join(', ')}` : ''}. |`, name, others));
    const cfgTpl = join(ROOT, 'templates', 'config.template.mjs');
    if (existsSync(cfgTpl)) put('templates/config.template.mjs', withSwitch(read(cfgTpl), n.config, about, EXTRAS.map(x => x.config).filter(c => c !== n.config)));
    return e;
  }

  if (cmd === 'start') {
    const [name] = rest;
    if (!name) throw new Error('usage: node new-skill.mjs start <name> --about "…" --description "…"');
    start(name, { about: opt('about'), description: opt('description'), then: opt('then'), config: opt('config'), owned: (opt('owned') || '').split(',').filter(Boolean), agents: (opt('agents') || '').split(',').filter(Boolean) });
    commit();
    console.log(`\nNext: write ${name}/skill.shared.md (the method) and the template's "In this repo" list; scripts go in ${name}/skill/. Then: node new-skill.mjs check ${name}`);
    return 0;
  }

  if (cmd === 'share') {
    const [repoArg, folder] = rest;
    if (!repoArg || !folder) throw new Error('usage: node new-skill.mjs share <repo> <skill folder> [--name <name>]');
    const repo = resolve(repoArg);
    const src = join(repo, '.claude', 'skills', folder);
    if (!existsSync(join(src, 'SKILL.md'))) throw new Error(`${src} has no SKILL.md`);
    let prefix = null;
    try { prefix = JSON.parse(read(join(repo, '.claude', 'workflow.lock.json'))).prefix; } catch { /* not a workflow repo */ }
    const name = opt('name') || (prefix && folder.startsWith(`${prefix}-`) ? folder.slice(prefix.length + 1) : folder);
    const skillText = read(join(src, 'SKILL.md'));
    if (skillText.includes('Generated by claude-workflow')) throw new Error(`${folder}/SKILL.md is generated by a sync already: it is shared`);
    const { front, body } = splitSkill(skillText);
    const title = body.match(/^# (.+)$/m)?.[1] || name;
    const rest2 = body.replace(/^# .+\n+/m, '');
    start(name, {
      about: opt('about') || String(front.description || name).split(/(?<=\.)\s/)[0].replace(/\.$/, '').replace(/^./, c => c.toLowerCase()),
      description: opt('description') || front.description || name, then: opt('then'), title,
      body: prefix ? sharedText(rest2, prefix) : rest2,
    });
    const files = walk(src).filter(f => f !== 'SKILL.md' && f !== 'SKILL.repo.md');
    for (const f of files) put(`${name}/skill/${f}`, read(join(src, f)));
    commit();
    const words = [...repoWords(ROOT), ...(prefix ? [prefix] : []), basename(repo)];
    const found = problems(ROOT, { name, owned: [], agents: [] }, { words, owner: libraryOwner(ROOT) });
    console.log(`\nShared ${folder} as ${name}: SKILL.md's body → ${name}/skill.shared.md, its frontmatter → templates/${name}.repo.template.md${files.length ? `, ${files.length} file(s) → ${name}/skill/` : ''}.`);
    console.log(`Now split it: what only ${basename(repo)} has (its paths, servers, labels, names, rules) moves out of ${name}/skill.shared.md into`);
    console.log(`  ${folder}/SKILL.repo.md in ${basename(repo)} (the template's frontmatter, "<!-- shared -->", then "## In this repo"), and the template's "In this repo" says what any repo fills in.`);
    if (prefix && folder !== `${prefix}-${name}`) console.log(`  The repo's folder becomes ${prefix}-${name} (it is ${folder}).`);
    if (found.length) { console.log(`\n${found.length} thing(s) to fix before it can be shared:`); for (const p of found) console.log(`  - ${p}`); }
    console.log(`\nThen: node new-skill.mjs check ${name} --source ${repoArg}`);
    return 0;
  }

  if (cmd === 'check') {
    const want = rest.length ? rest : EXTRAS.map(e => e.name);
    const source = opt('source') ? resolve(opt('source')) : null;
    const words = repoWords(ROOT);
    if (source) {
      words.push(basename(source));
      try { words.push(JSON.parse(read(join(source, '.claude', 'workflow.lock.json'))).prefix); } catch { /* no lock */ }
      try { words.push(...execFileSync('git', ['-C', source, 'remote', 'get-url', 'origin'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().replace(/\.git$/, '').split(/[/:]/).slice(-1)); } catch { /* no remote */ }
    }
    let bad = 0;
    for (const name of want) {
      const e = EXTRAS.find(x => x.name === name);
      if (!e) { console.log(`${name}: not in extras.mjs (node new-skill.mjs start ${name} …)`); bad++; continue; }
      const found = problems(ROOT, e, { words, owner: libraryOwner(ROOT) });
      if (!found.length) { console.log(`${name}: ok`); continue; }
      bad++;
      console.log(`${name}: ${found.length} problem(s)`);
      for (const p of found) console.log(`  - ${p}`);
    }
    if (bad) console.log('\nFix each one in the library (a leak is reworded or moved into the repo\'s SKILL.repo.md), then check again. Nothing is shared until this passes.');
    return bad ? 1 : 0;
  }

  console.log('usage: node new-skill.mjs start <name> --about "…" --description "…" | share <repo> <skill folder> [--name n] | check [<name> …] [--source <repo>]   [--dry]');
  return 2;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { process.exitCode = await main(process.argv); }
  catch (e) { console.log(`STOP: ${e.message}`); process.exitCode = 2; }
}
