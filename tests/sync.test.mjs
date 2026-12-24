// sync.mjs: the shared files land, the repo's own files are never touched, --check sees drift,
// and the shared tests pass in a repo that has only a config.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const sync = (repo, ...a) => spawnSync(process.execPath, [join(ROOT, 'sync.mjs'), repo, ...a], { encoding: 'utf8' });

function freshRepo() {
  const repo = mkdtempSync(join(tmpdir(), 'cw-'));
  mkdirSync(join(repo, '.claude'), { recursive: true });
  return repo;
}

test('--init writes the repo-owned files, a second sync renders both SKILL.md files', () => {
  const repo = freshRepo();
  try {
    assert.equal(sync(repo, '--prefix', 'demo').status, 2, 'no config yet: asks for --init');
    const init = sync(repo, '--prefix', 'demo', '--init');
    assert.equal(init.status, 0, init.stderr + init.stdout);
    for (const f of ['demo-issues/config.mjs', 'demo-issues/SKILL.repo.md', 'demo-sprint/SKILL.repo.md']) {
      assert.ok(existsSync(join(repo, '.claude/skills', f)), f);
    }
    const second = sync(repo);
    assert.equal(second.status, 0, second.stderr + second.stdout);
    const skill = readFileSync(join(repo, '.claude/skills/demo-sprint/SKILL.md'), 'utf8');
    assert.match(skill, /^---\nname: demo-sprint/);
    assert.ok(!/\{\{\w+\}\}/.test(skill), 'every {{token}} is filled');
    assert.match(skill, /\/demo-sprint/);
    const release = readFileSync(join(repo, '.claude/skills/demo-workflow-sync/SKILL.md'), 'utf8');
    assert.match(release, /^---\nname: demo-workflow-sync\n/);
    assert.ok(!/\{\{\w+\}\}/.test(release), 'the workflow-sync skill has every {{token}} filled');
    assert.match(release, /sync-all\.mjs --dry/);
    // Every generated SKILL.md's description must be valid YAML: an unquoted one with ": " in it breaks the
    // frontmatter, and the skill list shows the next line instead (0.10.0's workflow-sync did).
    const make = readFileSync(join(repo, '.claude/skills/demo-new-skill/SKILL.md'), 'utf8');
    assert.match(make, /^---\nname: demo-new-skill\n/);
    assert.ok(!/\{\{\w+\}\}/.test(make.replace(/`[^`]*\{\{PREFIX\}\}[^`]*`/g, '')), 'the new-skill skill has every {{token}} filled outside code');
    assert.match(make, /new-skill\.mjs check/);
    for (const s of ['demo-issues', 'demo-sprint', 'demo-workflow-sync', 'demo-untangle', 'demo-new-skill']) {
      const desc = readFileSync(join(repo, '.claude/skills', s, 'SKILL.md'), 'utf8').match(/^description: (.*)$/m)?.[1] ?? '';
      assert.ok(/^(["']).*\1$/.test(desc) || !/: /.test(desc), `${s}: quote a description that holds ": "`);
    }
    // The untangle pass: its repo part comes from the template, the skill around the shared method.
    const untangle = readFileSync(join(repo, '.claude/skills/demo-untangle/SKILL.md'), 'utf8');
    assert.match(untangle, /^---\nname: demo-untangle\n/);
    assert.ok(!/\{\{\w+\}\}/.test(untangle), 'the untangle skill has every {{token}} filled');
    assert.match(untangle, /should these change together\?/);
    assert.match(untangle, /## In this repo/, 'the repo part follows the shared method');
    assert.match(untangle, /demo-issues\/work\.mjs/);
    assert.ok(existsSync(join(repo, '.claude/workflow.lock.json')));
    // Every shared skill says it improves itself, and the one that releases says how (the owner, 2026-12-24).
    for (const s of ['demo-issues', 'demo-sprint', 'demo-untangle', 'demo-new-skill']) {
      assert.match(readFileSync(join(repo, '.claude/skills', s, 'SKILL.md'), 'utf8'), /## Improve this skill as you use it\n\n.*`demo-workflow-sync` skill/, s);
    }
    assert.match(release, /## The library improves itself[\s\S]*Still needs the person's yes first/);
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('the skills for a session opened in the library have a name and a description Claude Code can read', () => {
  for (const s of ['workflow-sync', 'setup-repo', 'new-skill']) {
    const text = readFileSync(join(ROOT, '.claude/skills', s, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
    assert.match(text, new RegExp(`^---\\nname: ${s}\\ndescription: '[^'\\n]+'\\n---\\n`), s);
  }
});

test('the repo\'s own files survive a sync, and --check notices an edited shared file', () => {
  const repo = freshRepo();
  try {
    sync(repo, '--prefix', 'demo', '--init'); sync(repo);
    const cfg = join(repo, '.claude/skills/demo-issues/config.mjs');
    writeFileSync(cfg, readFileSync(cfg, 'utf8') + '\n// mine\n');
    assert.equal(sync(repo, '--check').status, 0, 'in sync');
    assert.equal(sync(repo).status, 0);
    assert.match(readFileSync(cfg, 'utf8'), /\/\/ mine/);
    // The untangle repo part is the repo's: a sync keeps it and renders the skill from it.
    const part = join(repo, '.claude/skills/demo-untangle/SKILL.repo.md');
    writeFileSync(part, readFileSync(part, 'utf8') + '\n**Decision logs:** docs/mine/\n');
    assert.equal(sync(repo).status, 0);
    assert.match(readFileSync(part, 'utf8'), /docs\/mine/);
    assert.match(readFileSync(join(repo, '.claude/skills/demo-untangle/SKILL.md'), 'utf8'), /docs\/mine/);
    const lock = JSON.parse(readFileSync(join(repo, '.claude/workflow.lock.json'), 'utf8'));
    assert.ok(!lock.files['.claude/skills/demo-untangle/SKILL.repo.md'], 'the repo part is not in the lock');
    assert.ok(lock.files['.claude/skills/demo-untangle/SKILL.md'], 'the generated skill is');

    const work = join(repo, '.claude/skills/demo-issues/work.mjs');
    writeFileSync(work, readFileSync(work, 'utf8') + '\n// hand edit\n');
    const check = sync(repo, '--check');
    assert.equal(check.status, 1);
    assert.match(check.stdout, /work\.mjs/);
    assert.match(sync(repo).stdout, /note: .*work\.mjs had been edited/);
    assert.ok(!/hand edit/.test(readFileSync(work, 'utf8')), 'a sync puts the package copy back');
    // Behind the package, not edited here: an ordinary update says nothing about edits.
    const at = join(repo, '.claude/workflow.lock.json'), now = JSON.parse(readFileSync(at, 'utf8')), rel = '.claude/skills/demo-issues/work.mjs';
    writeFileSync(work, '// an older version\n');
    now.files[rel] = createHash('sha256').update('// an older version\n').digest('hex').slice(0, 16);
    writeFileSync(at, JSON.stringify(now));
    const update = sync(repo).stdout;
    assert.match(update, /changed: .*work\.mjs/);
    assert.doesNotMatch(update, /had been edited/);
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('the shared tests pass in a repo that only has the template config', () => {
  const repo = freshRepo();
  try {
    // A child of node --test reports to the parent, not its own stdout, unless the context is cleared.
    const ownRun = { ...process.env }; delete ownRun.NODE_TEST_CONTEXT;
    sync(repo, '--prefix', 'demo', '--init'); sync(repo);
    const r = spawnSync(process.execPath, ['--test', '.claude/tests/*.test.mjs'], { encoding: 'utf8', cwd: repo, env: ownRun });
    assert.equal(r.status, 0, r.stdout.slice(-1500));
    assert.match(r.stdout, /ℹ pass [1-9]/, 'the shared tests ran');
    assert.match(r.stdout, /ℹ fail 0/);
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('--design installs the visual-redesign method; the repo\'s sweep config and agents survive a sync', () => {
  const repo = freshRepo();
  try {
    assert.equal(sync(repo, '--prefix', 'demo', '--init', '--design').status, 0);
    assert.equal(sync(repo, '--design').status, 0);
    const base = join(repo, '.claude/skills/demo-visual-redesign');
    for (const f of ['SKILL.md', 'references/traps.md', 'references/pick-page.md', 'scripts/picks.mjs', 'scripts/picks-page.html', 'scripts/layout-sweep.mjs', 'scripts/layout-core.mjs', 'scripts/axe-sweep.mjs', 'scripts/layout.config.mjs']) assert.ok(existsSync(join(base, f)), f);
    assert.ok(existsSync(join(repo, '.claude/agents/demo-visual-qa.md')));
    const skill = readFileSync(join(base, 'SKILL.md'), 'utf8');
    assert.ok(!/\{\{\w+\}\}/.test(skill));
    assert.match(skill, /## The loop/);
    assert.match(skill, /## In this repo/);

    const cfg = join(base, 'scripts/layout.config.mjs');
    writeFileSync(cfg, readFileSync(cfg, 'utf8') + '\n// mine\n');
    const agent = join(repo, '.claude/agents/demo-visual-qa.md');
    writeFileSync(agent, readFileSync(agent, 'utf8') + '\nmine\n');
    assert.equal(sync(repo).status, 0, 'design stays on from the lock');
    assert.match(readFileSync(cfg, 'utf8'), /\/\/ mine/);
    assert.match(readFileSync(agent, 'utf8'), /\nmine\n/);
    assert.equal(sync(repo, '--check').status, 0);
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('the board-tidy workflow arrives on a sync when the repo has none, and is the repo\'s own after', () => {
  const repo = freshRepo();
  try {
    sync(repo, '--prefix', 'demo', '--init'); sync(repo);
    const tidy = join(repo, '.github/workflows/board-tidy.yml');
    const text = readFileSync(tidy, 'utf8');
    assert.match(text, /demo-issues\/work\.mjs tidy/);
    assert.ok(!/\{\{PREFIX\}\}/.test(text));
    assert.match(text, /secrets\.PROJECT_TOKEN/, "GitHub's own braces stay");
    for (const scope of ['repo', 'project', 'read:org', 'read:discussion']) assert.ok(text.includes(`\`${scope}\``), scope);
    writeFileSync(tidy, 'name: mine\n');
    assert.equal(sync(repo).status, 0);
    assert.equal(readFileSync(tidy, 'utf8'), 'name: mine\n');
    assert.equal(sync(repo, '--check').status, 0, 'its own copy is not drift');
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('the memory page arrives on a sync when the repo has none, and is the repo\'s own after', () => {
  const repo = freshRepo();
  try {
    sync(repo, '--prefix', 'demo', '--init'); sync(repo);
    const page = join(repo, 'docs/claude-memory/README.md');
    assert.match(readFileSync(page, 'utf8'), /autoMemoryDirectory/);
    writeFileSync(page, 'our own words\n');
    assert.equal(sync(repo).status, 0);
    assert.equal(readFileSync(page, 'utf8'), 'our own words\n');
    assert.equal(sync(repo, '--check').status, 0, 'its own copy is not drift');
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('iOS on Windows comes only when switched on, and the repo\'s settings survive a sync', () => {
  const repo = freshRepo();
  try {
    sync(repo, '--prefix', 'demo', '--init'); sync(repo);
    const base = join(repo, '.claude/skills/demo-ios-windows');
    assert.ok(!existsSync(base), 'off by default');
    assert.equal(sync(repo, '--ios-windows').status, 0);
    for (const f of ['SKILL.md', 'SKILL.repo.md', 'ios.config.sh', 'common.sh', 'check.ps1', 'check.sh', 'build.sh', 'compile.sh', 'test.sh', '.gitattributes', 'references/ios-on-windows.md']) assert.ok(existsSync(join(base, f)), f);
    const skill = readFileSync(join(base, 'SKILL.md'), 'utf8');
    assert.match(skill, /^---\nname: demo-ios-windows\n/);
    assert.ok(!/\{\{\w+\}\}|__P__/.test(skill));
    assert.match(skill, /## In this repo/);
    const cfg = join(base, 'ios.config.sh');
    writeFileSync(cfg, readFileSync(cfg, 'utf8').replace('APP_NAME="CHANGE-ME"', 'APP_NAME="Demo"'));
    assert.equal(sync(repo).status, 0, 'stays on from the lock');
    assert.match(readFileSync(cfg, 'utf8'), /APP_NAME="Demo"/);
    assert.equal(sync(repo, '--check').status, 0);
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('the whole-app capture: shared scripts land, the repo\'s steps survive a sync', () => {
  const repo = freshRepo();
  try {
    sync(repo, '--prefix', 'demo', '--init', '--design'); sync(repo, '--design');
    const dir = join(repo, '.claude/skills/demo-visual-redesign/scripts');
    for (const f of ['capture-gen.mjs', 'capture-core.js', 'capture-run.sh', 'capture.config.mjs', 'capture.steps.js']) assert.ok(existsSync(join(dir, f)), f);
    const steps = join(dir, 'capture.steps.js');
    writeFileSync(steps, readFileSync(steps, 'utf8') + '// mine\n');
    assert.equal(sync(repo).status, 0);
    assert.match(readFileSync(steps, 'utf8'), /\/\/ mine/);
    assert.equal(sync(repo, '--check').status, 0);
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

import { EXTRAS } from '../extras.mjs';

test('every optional skill installs, is remembered, and never replaces what the repo wrote', () => {
  const repo = freshRepo();
  try {
    sync(repo, '--prefix', 'demo', '--init');
    // A skill the repo already has under that name stays, and the sync says what to do.
    const own = join(repo, '.claude/skills/demo-locales/SKILL.md');
    mkdirSync(join(own, '..'), { recursive: true });
    writeFileSync(own, '---\nname: demo-locales\n---\nOurs.\n');
    const r = sync(repo, ...EXTRAS.map(e => `--${e.name}`));
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.match(r.stdout, /locales: left alone/);
    assert.match(readFileSync(own, 'utf8'), /Ours\.$/m);
    rmSync(own);
    assert.equal(sync(repo).status, 0, 'no flag: the lock remembers');
    const lock = JSON.parse(readFileSync(join(repo, '.claude/workflow.lock.json'), 'utf8'));
    for (const e of EXTRAS) {
      const dir = join(repo, '.claude/skills', `demo-${e.name}`);
      const skill = readFileSync(join(dir, 'SKILL.md'), 'utf8');
      assert.match(skill, new RegExp(`^---\\nname: demo-${e.name}\\n`));
      assert.ok(!/\{\{\w+\}\}|__P__/.test(skill), `${e.name}: every token is filled`);
      assert.match(skill, /Generated by claude-workflow/);
      assert.match(skill, /## In this repo/);
      for (const p of [...e.owned.map(f => join(dir, f)), ...e.agents.map(a => join(repo, '.claude/agents', `demo-${a}.md`))]) {
        assert.ok(existsSync(p), p);
        assert.ok(!Object.keys(lock.files).some(f => p.replace(/\\/g, '/').endsWith(f)), `${p} is the repo's own`);
        assert.ok(!/__P__/.test(readFileSync(p, 'utf8')));
        writeFileSync(p, `${readFileSync(p, 'utf8')}\n# ours\n`);
      }
    }
    assert.equal(sync(repo).status, 0);
    for (const e of EXTRAS) for (const f of e.owned) assert.match(readFileSync(join(repo, '.claude/skills', `demo-${e.name}`, f), 'utf8'), /# ours/);
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('locales: a gap, a lost placeholder and a missing plural are named, and nothing half-done is written', () => {
  const repo = freshRepo();
  try {
    sync(repo, '--prefix', 'demo', '--init'); sync(repo, '--locales');
    const dir = join(repo, 'locales'), tool = join(repo, '.claude/skills/demo-locales/locales.mjs');
    mkdirSync(dir);
    const put = (code, v) => writeFileSync(join(dir, `${code}.json`), JSON.stringify(v, null, 2) + '\n');
    const get = code => JSON.parse(readFileSync(join(dir, `${code}.json`), 'utf8'));
    const run = (...a) => { const r = spawnSync(process.execPath, [tool, ...a], { encoding: 'utf8' }); return { status: r.status, out: r.stdout + r.stderr }; };
    put('en', { Hello: 'Hello', 'Hi {name}': 'Hi {name}', days: { one: '{n} day', other: '{n} days' } });
    put('de', { Hello: 'Hallo', Old: 'Alt' });
    put('pl', { Hello: 'Cześć' });
    let r = run('check');
    assert.equal(r.status, 1);
    assert.match(r.out, /de: "Hi \{name\}" is missing/);
    assert.match(r.out, /de: "Old" is not in en\.json/);
    assert.deepEqual(Object.keys(JSON.parse(run('missing', 'pl').out)), ['Hi {name}', 'days']);
    const add = { 'Hi {name}': { de: 'Hallo {name}', pl: 'Cześć' }, days: { de: { one: '{n} Tag', other: '{n} Tage' }, pl: { one: '{n} dzień', other: '{n} dni' } }, __retire: ['Old'] };
    const from = join(repo, 'add.json'), write = v => writeFileSync(from, JSON.stringify(v));
    write(add);
    r = run('apply', from);
    assert.equal(r.status, 2);
    assert.match(r.out, /nothing written/);
    assert.match(r.out, /pl: "Hi \{name\}" has placeholders \{\}/);
    assert.match(r.out, /pl: "days" lacks the plural form\(s\) few, many/);
    assert.deepEqual(get('de'), { Hello: 'Hallo', Old: 'Alt' }, 'untouched');
    add['Hi {name}'].pl = 'Cześć {name}'; Object.assign(add.days.pl, { few: '{n} dni', many: '{n} dni' });
    write(add);
    assert.equal(run('apply', from).status, 0);
    assert.deepEqual(Object.keys(get('de')), ['Hello', 'Hi {name}', 'days'], "the source's order, the old key gone");
    assert.equal(run('check').status, 0);
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('a repo\'s CLAUDE.md gets the standing yes in its two sentences, and nothing else moves', async () => {
  const { standingYes, guardFiles } = await import('../setup-lib.mjs');
  const old = '# X\n- **To change it**: the skill releases it, behind **one** yes for the whole run (the commit guard asks once; in auto mode the yes is given in chat). Lost otherwise.\n- **Found a problem in the shared part from here?** Say so to the owner (or log it) with the output.\n- Behind? Run it.\n';
  const now = standingYes(old, 'demo');
  assert.match(now, /releases it, on the owner's standing yes, without asking \(2026-12-24\)\. Lost otherwise\.\n- \*\*Something in a shared skill/);
  assert.match(now, /`demo-workflow-sync` skill/);
  assert.ok(now.startsWith('# X\n') && now.endsWith('\n- Behind? Run it.\n'));
  assert.equal(standingYes(now, 'demo'), now, 'a second sync changes nothing');
  assert.match(standingYes('behind one yes for the whole run (the commit guard asks once; merging deploys).', 'p'), /\(2026-12-24\) \(merging deploys\)\.$/, 'the repo\'s own words stay');
  assert.match(standingYes('- Found a problem in the shared part from here? Say so to the owner (or log it).', 'p'), /^- Something in a shared skill/, 'a repo that writes without bold');
  // What a release may not change on the standing yes.
  assert.deepEqual(guardFiles(['README.md', 'issues-sprint/hooks/guard-rules.mjs', 'issues-sprint/sprint/sprint.mjs', 'templates/settings.template.json']), ['issues-sprint/hooks/guard-rules.mjs', 'templates/settings.template.json']);
});

test('sync-all merges a sync PR only when GitHub says it can, and never commits on a person\'s branch', async () => {
  const { mergeVerdict, checkoutPlan } = await import('../setup-lib.mjs');
  assert.equal(mergeVerdict({ mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN' }), 'merge');
  assert.equal(mergeVerdict({ mergeable: 'MERGEABLE', mergeStateStatus: 'UNSTABLE' }), 'merge', 'pending checks that are not required');
  assert.equal(mergeVerdict({ mergeable: 'UNKNOWN', mergeStateStatus: 'UNKNOWN' }), 'wait');
  assert.equal(mergeVerdict({ mergeable: 'CONFLICTING', mergeStateStatus: 'DIRTY' }), 'conflicts');
  assert.equal(mergeVerdict({ mergeable: 'MERGEABLE', mergeStateStatus: 'BLOCKED' }), 'blocked (blocked)');
  assert.equal(mergeVerdict({ mergeable: 'MERGEABLE', mergeStateStatus: 'BEHIND' }), 'blocked (behind)');
  assert.equal(mergeVerdict({ mergeable: 'MERGEABLE', mergeStateStatus: 'DRAFT' }), 'blocked (draft)');
  assert.equal(mergeVerdict(), 'wait');

  assert.equal(checkoutPlan({ branch: 'main', behind: 3 }).act, 'ff');
  assert.equal(checkoutPlan({ branch: 'main' }).act, 'none');
  assert.equal(checkoutPlan({ branch: 'main', ahead: 1, behind: 3 }).act, 'none', 'local main commits are never moved');
  assert.equal(checkoutPlan({ branch: 'feature', behind: 2 }).act, 'ff', 'a branch with nothing of its own follows main');
  const own = checkoutPlan({ branch: 'feature', ahead: 2, behind: 5 });
  assert.equal(own.act, 'main-ref', 'a branch with its own commits is never merged into');
  assert.match(own.say, /feature/);
  assert.equal(checkoutPlan({ branch: '' }).act, 'none');
});
