// design-skills.mjs (claude-workflow#35): the list is whole, a missing skill is named and brought at its exact
// commit with its licence, and a copy a repo already has is never touched. Offline: the "upstream" is a local repo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readList, stepsOf, wanted } from '../design/visual-redesign/scripts/design-skills.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TOOL = join(ROOT, 'design/visual-redesign/scripts/design-skills.mjs');
const tool = (repo, ...a) => spawnSync(process.execPath, [TOOL, '--repo', repo, ...a], { encoding: 'utf8' });
const put = (root, rel, text) => { const p = join(root, rel); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, text); };
const drop = (...dirs) => dirs.forEach(d => rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

test('the list: one exact version, a licence and a step for each, and why for the ones never brought unasked', () => {
  const list = readList();
  assert.equal(new Set(list.map(s => s.skill)).size, list.length, 'no skill twice');
  for (const s of list) {
    assert.match(s.skill, /^[a-z0-9-]+$/);
    assert.ok(['core', 'optional', 'by-hand'].includes(s.group), s.skill);
    assert.ok(stepsOf(s).length && stepsOf(s).every(n => /^[0-9]$/.test(n)), `${s.skill}: ${s.step}`);
    assert.ok(s.use, s.skill);
    if (s.group === 'by-hand') assert.ok(s.why, `${s.skill} says why`);
    if (s.group !== 'optional' || s.commit) {
      assert.match(s.commit, /^[0-9a-f]{40}$/, s.skill);
      assert.match(s.source, /^[\w.-]+\/[\w.-]+$/, s.skill);
      assert.ok(s.path && !s.path.includes('..') && s.licence, s.skill);
    }
  }
});

test('the method names every core skill, and its steps call the tool', () => {
  const text = readFileSync(join(ROOT, 'design/visual-redesign/skill.shared.md'), 'utf8');
  for (const s of readList().filter(x => x.group !== 'optional')) assert.ok(text.includes(`**${s.skill}**`), s.skill);
  assert.match(text, /design-skills\.mjs --check/);
  for (const n of [2, 3, 7, 8]) assert.ok(text.includes(`design-skills.mjs --step ${n}`), `step ${n}`);
});

test('only and leaveOut are files or whole folders', () => {
  assert.ok(wanted({}, 'a/b.md'));
  assert.ok(!wanted({ leaveOut: ['scripts/'] }, 'scripts/x.mjs'));
  assert.ok(wanted({ leaveOut: ['scripts/'] }, 'scripts.md'));
  assert.ok(wanted({ only: ['SKILL.md', 'references/'] }, 'references/a.md'));
  assert.ok(!wanted({ only: ['SKILL.md', 'references/'] }, 'docs/a.md'));
});

test('missing ones are named, brought at the listed commit with their licence, and nothing there is replaced', () => {
  const up = mkdtempSync(join(tmpdir(), 'up-')), repo = mkdtempSync(join(tmpdir(), 'ds-'));
  const git = (...a) => execFileSync('git', ['-C', up, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...a], { encoding: 'utf8' }).trim();
  try {
    git('init', '-q');
    git('config', 'uploadpack.allowAnySHA1InWant', 'true');
    git('config', 'uploadpack.allowFilter', 'true');
    put(up, 'LICENSE', 'MIT, them\n');
    put(up, 'skills/one/SKILL.md', '---\r\nname: one\r\n---\r\nfirst\r\n');
    put(up, 'skills/one/scripts/run.mjs', 'no\n');
    put(up, 'skills/two/SKILL.md', 'two\n');
    put(up, 'skills/four/SKILL.md', 'four\n');
    git('add', '-A'); git('commit', '-q', '-m', 'a');
    const commit = git('rev-parse', 'HEAD');
    put(up, 'skills/one/SKILL.md', 'changed later\n');
    git('add', '-A'); git('commit', '-q', '-m', 'b');

    const url = up.replace(/\\/g, '/');
    const base = { url, source: 'them/skills', commit, licence: 'MIT', step: '2', use: 'x' };
    const list = join(repo, 'list.json');
    writeFileSync(list, JSON.stringify({ skills: [
      { ...base, skill: 'one', group: 'core', path: 'skills/one', leaveOut: ['scripts/'] },
      { ...base, skill: 'two', group: 'core', path: 'skills/two' },
      { ...base, skill: 'three', group: 'core', path: 'skills/three' },
      { ...base, skill: 'four', group: 'by-hand', path: 'skills/four', why: 'runs a program' },
    ] }));
    put(repo, '.claude/skills/x-visual-redesign/SKILL.md', 'm\n');
    put(repo, '.claude/skills/two/SKILL.md', 'mine\n');
    const own = join(repo, '.claude/skills/x-visual-redesign/skills');

    let r = tool(repo, '--list', list, '--check');
    assert.equal(r.status, 1);
    assert.match(r.stdout, /missing: one, three\./, 'the repo\'s own copy counts');
    tool(repo, '--list', list, '--install', '--dry');
    assert.ok(!existsSync(own), '--dry writes nothing');

    r = tool(repo, '--list', list, '--install');
    assert.equal(r.status, 1, 'one of them is not upstream');
    assert.match(r.stdout, /brought one: 1 file/);
    assert.match(r.stdout, /FAILED three: no skills\/three\/SKILL\.md/);
    assert.equal(readFileSync(join(own, 'one/SKILL.md'), 'utf8'), '---\nname: one\n---\nfirst\n', 'the listed commit, not the newest');
    assert.equal(readFileSync(join(own, 'one/LICENSE'), 'utf8'), 'MIT, them\n');
    assert.equal(JSON.parse(readFileSync(join(own, 'one/UPSTREAM.json'), 'utf8')).commit, commit);
    assert.ok(!existsSync(join(own, 'one/scripts')), 'what the list leaves out stays out');
    assert.ok(!existsSync(join(own, 'three')), 'never half a skill');
    assert.ok(!existsSync(join(own, 'four')), 'a by-hand one is never brought unasked');
    assert.ok(!existsSync(join(own, 'two')) && readFileSync(join(repo, '.claude/skills/two/SKILL.md'), 'utf8') === 'mine\n');

    assert.equal(tool(repo, '--list', list, '--install', 'four').status, 0);
    assert.ok(existsSync(join(own, 'four/SKILL.md')), 'named, it comes');
    assert.match(tool(repo, '--list', list, '--step', '2').stdout, /read \.claude\/skills\/x-visual-redesign\/skills\/one\/SKILL\.md/);

    put(repo, '.claude/skills/x-issues/config.mjs', "export const DESIGN_SKILLS_SKIP = { three: 'not for us' };\n");
    assert.equal(tool(repo, '--list', list, '--check').status, 0);
    assert.match(tool(repo, '--list', list).stdout, /left out here: not for us/);
    assert.equal(tool(repo, '--lst', list).status, 2, 'an unknown flag stops');
  } finally { drop(up, repo); }
});

test('a repo without the method says where to put them', () => {
  const repo = mkdtempSync(join(tmpdir(), 'ds-'));
  try {
    const r = tool(repo, '--install');
    assert.equal(r.status, 2);
    assert.match(r.stdout, /--into/);
  } finally { drop(repo); }
});
