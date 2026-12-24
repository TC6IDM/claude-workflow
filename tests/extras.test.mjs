// Every optional skill (extras.mjs) is whole and holds nothing private, and new-skill.mjs starts and shares one
// that passes the same check (claude-workflow#29).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { EXTRAS } from '../extras.mjs';
import { problems, leakRules, leaks, issueRefs, repoWords, libraryOwner, names, yamlDescription, sharedText, splitSkill, withExtra } from '../new-skill.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const run = (...a) => spawnSync(process.execPath, [join(ROOT, 'new-skill.mjs'), ...a], { encoding: 'utf8' });

test('every optional skill is whole, and nothing private is in it', () => {
  const words = repoWords(ROOT), owner = libraryOwner(ROOT);
  assert.ok(words.length >= 4, 'repos.json names the repos the check looks for');
  for (const e of EXTRAS) assert.deepEqual(problems(ROOT, e, { words, owner }), [], `${e.name}: node new-skill.mjs check ${e.name}`);
});

test('the leak rules find names, addresses, paths, tokens, own issue numbers and private links', () => {
  const rules = leakRules({ words: ['Some App', 'sa'], owner: 'someone' });
  const hit = t => leaks(t, rules, { markdown: true }).map(h => h.what);
  assert.deepEqual(hit('the some-app server'), ['the name "Some App"']);
  assert.deepEqual(hit('.claude/skills/sa-sprint'), ['the name "sa"']);
  assert.deepEqual(hit('a salad'), [], 'a prefix inside a word is not a hit');
  assert.deepEqual(hit('write to a@b.io'), ['an email address']);
  assert.deepEqual(hit('C:\\Users\\pat\\x and /Users/<you>/y'), ['a home folder path'], 'a placeholder is fine');
  assert.deepEqual(hit('token ghp_0123456789'), ['a token']);
  assert.deepEqual(hit('https://github.com/someone/private-thing and https://github.com/someone/claude-workflow'), ["a link to another of someone's repos (it may be private)"]);
  assert.deepEqual(issueRefs('Blocked by #12.\n(#4) and see #5\nxtool #19, colour #333, [a](x/issues/1#issuecomment-2)\nxtool\n#20 too'), [1, 2]);
});

test('names, descriptions and shared text are made the way a sync reads them', () => {
  assert.deepEqual(names('field-notes'), { name: 'field-notes', config: 'FIELD_NOTES_SKILL', lock: 'fieldNotes' });
  assert.throws(() => names('Field Notes'));
  assert.equal(yamlDescription('Plain words. Use when asked'), 'Plain words. Use when asked');
  assert.equal(yamlDescription('Two parts: one "quoted"'), '"Two parts: one \\"quoted\\""');
  assert.equal(sharedText('run .claude/skills/ab-x/run.sh, not tab-x', 'ab'), 'run .claude/skills/{{PREFIX}}-x/run.sh, not tab-x');
  assert.deepEqual(splitSkill('---\nname: ab-x\ndescription: "Does x: well"\n---\n# X\nbody').front, { name: 'ab-x', description: 'Does x: well' });
  const src = "export const EXTRAS = [\n  { name: 'a' },\n];\n";
  assert.equal(withExtra(src, "  { name: 'b' },", 'b'), "export const EXTRAS = [\n  { name: 'a' },\n  { name: 'b' },\n];\n");
  assert.equal(withExtra(src, "  { name: 'a' },", 'a'), src, 'listed already: unchanged');
});

/** A scratch copy of the library with no repos to leak from, plus a repo that made a skill of its own. */
function scratch() {
  const dir = mkdtempSync(join(tmpdir(), 'cw-new-skill-'));
  const lib = join(dir, 'lib');
  for (const f of ['extras.mjs', 'README.md', 'new-skill.mjs', 'sync.mjs', 'setup-lib.mjs', 'VERSION', 'templates', 'issues-sprint', 'design', ...EXTRAS.map(e => e.name)]) cpSync(join(ROOT, f), join(lib, f), { recursive: true });
  writeFileSync(join(lib, 'repos.json'), JSON.stringify({ repos: [{ name: 'Sample Shop', path: '../sample-shop' }] }));
  const repo = join(dir, 'sample-shop');
  const skill = join(repo, '.claude', 'skills', 'ss-field-notes');
  mkdirSync(join(skill, 'scripts'), { recursive: true });
  writeFileSync(join(repo, '.claude', 'workflow.lock.json'), JSON.stringify({ prefix: 'ss' }));
  writeFileSync(join(skill, 'SKILL.md'), '---\nname: ss-field-notes\ndescription: "Field notes: write what was seen. Use when asked to take notes."\n---\n\n# Field notes\n\nRun `node .claude/skills/ss-field-notes/scripts/notes.mjs`.\nFor Sample Shop, ask on #12 first.\n');
  writeFileSync(join(skill, 'scripts', 'notes.mjs'), 'console.log("notes");\n');
  return { dir, lib, repo, done: () => rmSync(dir, { recursive: true, force: true }) };
}

test('start writes an extra that passes the check and a sync installs', () => {
  const s = scratch();
  try {
    const r = run('start', 'pocket-guide', '--about', 'a pocket guide to the app', '--description', 'A pocket guide: what each screen is for. Use when asked for the guide.', '--owned', 'guide.config.mjs', '--agents', 'guide-writer', '--root', s.lib);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    for (const f of ['pocket-guide/skill.shared.md', 'templates/pocket-guide.repo.template.md', 'pocket-guide/guide.config.template.mjs', 'pocket-guide/agents/guide-writer.template.md']) assert.ok(existsSync(join(s.lib, f)), f);
    assert.match(readFileSync(join(s.lib, 'extras.mjs'), 'utf8'), /name: 'pocket-guide', config: 'POCKET_GUIDE_SKILL', lock: 'pocketGuide', owned: \['guide.config.mjs'\], agents: \['guide-writer'\]/);
    assert.match(readFileSync(join(s.lib, 'README.md'), 'utf8'), /^\| `pocket-guide\/` \|/m);
    assert.match(readFileSync(join(s.lib, 'templates/config.template.mjs'), 'utf8'), /^export const POCKET_GUIDE_SKILL = false;/m);
    const check = run('check', 'pocket-guide', '--root', s.lib);
    assert.equal(check.status, 0, check.stdout);
    assert.equal(run('start', 'pocket-guide', '--about', 'x', '--description', 'y', '--root', s.lib).status, 0, 'run again: only what is missing');
    assert.equal((readFileSync(join(s.lib, 'extras.mjs'), 'utf8').match(/pocket-guide/g) || []).length, 1, 'listed once');
    // A repo that switches it on gets the skill, its owned file and its agent.
    const repo = join(s.dir, 'demo');
    mkdirSync(join(repo, '.claude'), { recursive: true });
    const sync = (...a) => spawnSync(process.execPath, [join(s.lib, 'sync.mjs'), repo, ...a], { encoding: 'utf8' });
    assert.equal(sync('--prefix', 'demo', '--init').status, 0);
    const on = sync('--pocket-guide');
    assert.equal(on.status, 0, on.stdout + on.stderr);
    const md = readFileSync(join(repo, '.claude/skills/demo-pocket-guide/SKILL.md'), 'utf8');
    assert.match(md, /^---\nname: demo-pocket-guide\ndescription: "A pocket guide: what each screen is for/);
    assert.match(md, /Generated by claude-workflow/);
    assert.ok(existsSync(join(repo, '.claude/skills/demo-pocket-guide/guide.config.mjs')));
    assert.ok(existsSync(join(repo, '.claude/agents/demo-guide-writer.md')));
  } finally { s.done(); }
});

test('share brings a repo\'s skill in, prefix as {{PREFIX}}, and the check stops on what is still the repo\'s', () => {
  const s = scratch();
  try {
    const r = run('share', s.repo, 'ss-field-notes', '--root', s.lib);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const shared = readFileSync(join(s.lib, 'field-notes/skill.shared.md'), 'utf8');
    assert.match(shared, /node \.claude\/skills\/\{\{PREFIX\}\}-field-notes\/scripts\/notes\.mjs/);
    assert.ok(existsSync(join(s.lib, 'field-notes/skill/scripts/notes.mjs')));
    assert.match(readFileSync(join(s.lib, 'templates/field-notes.repo.template.md'), 'utf8'), /^---\nname: __P__-field-notes\ndescription: "Field notes: write what was seen/);
    assert.match(r.stdout, /LEAK field-notes\/skill\.shared\.md:\d+: the name "Sample Shop"/);
    assert.match(r.stdout, /an issue number/);
    const check = run('check', 'field-notes', '--source', s.repo, '--root', s.lib);
    assert.equal(check.status, 1, 'a leak stops it');
    // Moved into the repo's own half, it passes.
    writeFileSync(join(s.lib, 'field-notes/skill.shared.md'), shared.replace(/^For Sample Shop.*$/m, 'Ask the owner first ("In this repo" says where).'));
    const again = run('check', 'field-notes', '--source', s.repo, '--root', s.lib);
    assert.equal(again.status, 0, again.stdout);
  } finally { s.done(); }
});
