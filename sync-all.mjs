#!/usr/bin/env node
// One command: release the library and bring every repo up to it, on the owner's standing yes (2026-12-24: "improve it,
// and then push changes, merge changes, sync whenever you feel ready").
//
//   node sync-all.mjs [--message-file msg.txt] [--bump patch|minor] [--only "PTrainr,EzAutoApply"] [--no-merge] [--guards] [--dry]
//
// 1. The library: its tests must pass. Uncommitted changes need --message-file (the whole commit
//    message, trailers included); --bump raises VERSION first. Commits on main and pushes.
// 2. Each repo in repos.json, in a worktree of its own (the person's checkout is never touched):
//    - an open sync PR (head chore/claude-workflow*) is updated: its branch, main merged in;
//      otherwise a new branch chore/claude-workflow-<version> from origin/main;
//    - sync.mjs, then the repo's shared tests (`node --test .claude/tests/*.test.mjs`);
//    - with the redesign method, the third-party design skills it reads that the repo lacks (design-skills.mjs
//      --install, claude-workflow#35); one that will not come is reported and holds nothing up;
//    - one commit, a push, and the PR opened or its title and description brought up to date
//      (every library change since the repo's main last synced).
//    A repo already at this version, or one whose tests fail or whose merge conflicts, is left
//    alone and reported (a failed one keeps its worktree for a look).
// 3. Each repo's Project board is brought to the template board's views (board-sync.mjs,
//    claude-workflow#20); what GitHub's API can't do is listed under BY HAND. --no-board skips it.
// 4. Each sync PR is merged (a merge commit, then its branch deleted) once GitHub says it can be
//    (setup-lib.mjs mergeVerdict); one that conflicts or that branch protection blocks stays open.
// 5. Every repo's checkout (already-current ones too) is brought up to the new main
//    (setup-lib.mjs checkoutPlan): main and a branch with nothing of its own fast-forward; a branch
//    with its own commits keeps them and only the local main ref moves. Never a commit on it.
//    --no-merge stops after 3 (the PRs left for the person, no pulls). claude-workflow#30.
// Never: a direct push to a repo's main, a force-push, a commit on a person's branch. Repo-owned
// files (config.mjs, SKILL.repo.md, settings.json) are never changed; a release that needs one says so.
// A merge to main may deploy a repo whose main deploys; the plan says so.
//
// A change to the guard, a hook or the permission settings (setup-lib.mjs guardFiles) stops here without --guards,
// and the commit guard (hooks/guard-rules.mjs) asks the person about that flag. --dry prints the plan and changes nothing.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, rmSync, mkdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeVerdict, checkoutPlan, guardFiles } from './setup-lib.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url)).replace(/[\\/]$/, '');
const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const flag = name => args.includes(`--${name}`);
const dry = flag('dry');
const merging = !flag('no-merge');
const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const run = (cmd, list, cwd = HERE, extra = {}) => execFileSync(cmd, list, { cwd, encoding: 'utf8', timeout: 10 * 60000, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'], ...extra }).trim();
const git = (list, cwd = HERE) => run('git', list, cwd);
const gh = (list, cwd = HERE) => run('gh', list, cwd, { timeout: 120000 });
const say = line => console.log(line);
const fail = line => { console.log(`STOP: ${line}`); process.exit(1); };

// ---------- 1. the library ----------
if (git(['branch', '--show-current']) !== 'main') fail('the library is not on main');
say('library: running its tests…');
try { run(process.execPath, ['--test', 'tests/*.test.mjs']); } catch (e) { fail(`the library's tests fail:\n${String(e.stdout || e.message).split('\n').filter(l => /✖|fail/.test(l)).slice(0, 15).join('\n')}`); }
git(['fetch', '-q', 'origin', 'main']);
const dirty = git(['status', '--porcelain']);
const touched = [...git(['diff', '--name-only', 'origin/main']).split('\n'), ...git(['ls-files', '--others', '--exclude-standard']).split('\n')].filter(Boolean);
const guards = guardFiles(touched);
if (guards.length && !flag('guards')) {
  const line = `this changes what Claude may do without asking, so it needs the owner's yes and --guards:\n${guards.join('\n')}`;
  if (dry) say(`library: ${line}`); else fail(line);
}
if (dirty) {
  const file = opt('message-file');
  if (!file) fail(`the library has uncommitted changes; pass --message-file with the commit message:\n${dirty}`);
  const bump = opt('bump');
  if (bump) {
    const [maj, min, pat] = readFileSync(join(HERE, 'VERSION'), 'utf8').trim().split('.').map(Number);
    const next = bump === 'minor' ? `${maj}.${min + 1}.0` : bump === 'patch' ? `${maj}.${min}.${pat + 1}` : null;
    if (!next) fail('--bump is patch or minor');
    if (!dry) writeFileSync(join(HERE, 'VERSION'), `${next}\n`);
    say(`library: VERSION ${maj}.${min}.${pat} → ${next}`);
  }
  if (dry) say('library: would commit and push to main');
  else { git(['add', '-A']); git(['commit', '-q', '-F', resolve(file)]); }
}
const ahead = Number(git(['rev-list', '--count', 'origin/main..HEAD']));
if (ahead && !dry) { git(['push', '-q', 'origin', 'main']); say(`library: pushed ${ahead} commit(s)`); }
const VERSION = readFileSync(join(HERE, 'VERSION'), 'utf8').trim();
const COMMIT = git(['rev-parse', '--short', 'HEAD']);
const LIB = git(['remote', 'get-url', 'origin']).replace(/^.*github\.com[:/]/, '').replace(/\.git$/, '');
const headMessage = git(['log', '-1', '--format=%B']);
const trailers = headMessage.split('\n').filter(l => /^Co-Authored-By:/i.test(l));
say(`library: ${VERSION} at ${COMMIT}${dry ? ' (dry run: nothing below changes)' : ''}`);

// ---------- 2. each repo ----------
const { repos } = JSON.parse(readFileSync(join(HERE, 'repos.json'), 'utf8'));
const only = opt('only') ? opt('only').split(',').map(s => s.trim().toLowerCase()) : null;
const results = [];
const boards = [];
const prs = [];      // the sync PRs this run leaves open, to merge in step 4
const selected = repos.filter(r => !only || only.includes(r.name.toLowerCase()));
for (const r of selected) {
  const home = resolve(HERE, r.path);
  const tag = r.name;
  if (!existsSync(join(home, '.git'))) { results.push([tag, 'skipped: no checkout at ' + home]); continue; }
  const slug = git(['remote', 'get-url', 'origin'], home).replace(/^.*github\.com[:/]/, '').replace(/\.git$/, '');
  git(['fetch', '-q', 'origin', 'main'], home);
  // What the repo's main last synced, for the PR's list of changes.
  let was = null;
  try { was = JSON.parse(git(['show', 'origin/main:.claude/workflow.lock.json'], home)); } catch { /* a first sync */ }
  // A dry run with library changes waiting has not made their commit yet: every repo would still get a PR.
  if (!(dry && dirty) && was?.version === VERSION && String(was.commit).replace(/\+dirty$/, '') === COMMIT) { results.push([tag, `already at ${VERSION} on main`]); continue; }
  const open = JSON.parse(gh(['pr', 'list', '--repo', slug, '--state', 'open', '--json', 'number,headRefName,url', '--limit', '50']))
    .find(p => p.headRefName.startsWith('chore/claude-workflow'));
  const branch = open ? open.headRefName : `chore/claude-workflow-${VERSION}`;
  if (dry) { results.push([tag, open ? `would update ${slug}#${open.number} (${branch})` : `would open a PR from ${branch}`]); continue; }
  const dir = join(tmpdir(), 'claude-workflow-sync', tag.replace(/\W+/g, '-'));
  if (existsSync(dir)) { try { git(['worktree', 'remove', '--force', dir], home); } catch { rmSync(dir, { recursive: true, force: true }); } }
  git(['worktree', 'prune'], home);
  mkdirSync(join(tmpdir(), 'claude-workflow-sync'), { recursive: true });
  try {
    if (open) { git(['fetch', '-q', 'origin', branch], home); git(['worktree', 'add', '-q', '-B', branch, dir, `origin/${branch}`], home); }
    else git(['worktree', 'add', '-q', '-B', branch, dir, 'origin/main'], home);
  } catch (e) { results.push([tag, `skipped: could not make a worktree for ${branch} (${String(e.stderr || e.message).split('\n')[0]})`]); continue; }
  const drop = () => { try { git(['worktree', 'remove', '--force', dir], home); } catch { /* left for a look */ } };
  if (open) {
    try { git(['merge', '-q', '--no-edit', 'origin/main'], dir); }
    catch { try { git(['merge', '--abort'], dir); } catch { /* nothing to abort */ } drop(); results.push([tag, `skipped: merging main into ${branch} conflicts; resolve it by hand`]); continue; }
  }
  try { run(process.execPath, [join(HERE, 'sync.mjs'), dir]); }
  catch (e) { results.push([tag, `FAILED sync.mjs (worktree kept at ${dir}): ${String(e.stdout || e.message).split('\n').slice(-3).join(' ')}`]); continue; }
  const skillsIn = join(dir, '.claude', 'skills');
  const method = existsSync(skillsIn) ? readdirSync(skillsIn).find(d => existsSync(join(skillsIn, d, 'scripts', 'design-skills.mjs'))) : null;
  if (method) {
    let said;
    try { said = run(process.execPath, [join(skillsIn, method, 'scripts', 'design-skills.mjs'), '--install'], dir, { timeout: 20 * 60000 }); }
    catch (e) { said = String(e.stdout || e.message).trim(); }
    for (const l of said.split('\n').filter(x => /^(brought|FAILED|left alone)/.test(x))) say(`${tag}: design skill ${l}`);
  }
  try { run(process.execPath, ['--test', '.claude/tests/*.test.mjs'], dir); }
  catch (e) { results.push([tag, `FAILED its tests (worktree kept at ${dir}): ${String(e.stdout || '').split('\n').filter(l => /✖/.test(l)).slice(0, 5).join(' | ')}`]); continue; }
  // The board, whatever the files say: a board can lag even when the scripts are current.
  if (!flag('no-board')) {
    const issuesDir = readdirSync(join(dir, '.claude', 'skills')).find(d => d.endsWith('-issues'));
    const script = issuesDir && join(dir, '.claude', 'skills', issuesDir, 'board-sync.mjs');
    if (script && existsSync(script)) {
      try { boards.push([tag, run(process.execPath, [script], dir, { timeout: 5 * 60000 })]); }
      catch (e) { boards.push([tag, `board-sync failed: ${String(e.stdout || e.stderr || e.message).trim().split('\n').slice(-2).join(' ')}`]); }
    }
  }
  // What is staged is what changed: git status also lists a file whose only difference is its line endings
  // (autocrlf on Windows), and committing that found nothing to commit and stopped the whole run.
  git(['add', '-A'], dir);
  const changed = git(['diff', '--cached', '--name-only'], dir);
  const unpushed = open ? Number(git(['rev-list', '--count', `origin/${branch}..HEAD`], dir)) : 0;
  if (!changed && !unpushed) {
    drop();
    if (open) { prs.push({ tag, slug, number: open.number, url: open.url, branch, home, how: `${slug}#${open.number} already carried ${VERSION}` }); continue; }
    results.push([tag, 'nothing to change']); continue;
  }
  const since = String(was?.commit || '').replace(/\+dirty$/, '');
  let log = '';
  try { log = git(['log', '--no-merges', '--format=- %s', since ? `${since}..HEAD` : '-5']); } catch { log = git(['log', '--no-merges', '--format=- %s', '-5']); }
  if (changed) {
    const msg = [`Sync claude-workflow ${VERSION}`, '', `${LIB}@${COMMIT}. Library changes since this repo's main last synced:`, log, ...(trailers.length ? ['', ...trailers] : [])].join('\n');
    const file = join(tmpdir(), 'claude-workflow-sync', `${tag.replace(/\W+/g, '-')}-msg.txt`);
    writeFileSync(file, msg);
    git(['commit', '-q', '-F', file], dir);
  }
  git(['push', '-q', '-u', 'origin', branch], dir);
  const title = `Sync claude-workflow ${VERSION}: ${headMessage.split('\n')[0].replace(/^\d+\.\d+\.\d+:\s*/, '')}`.slice(0, 200);
  const body = [`Syncs claude-workflow ${VERSION} (${LIB}@${COMMIT}).`, '', `Library changes since this repo's \`main\` last synced${since ? ` (${since})` : ''}:`, log, '',
    '`node --test ".claude/tests/*.test.mjs"` passes. Made by `sync-all.mjs`; repo-owned files (config.mjs, SKILL.repo.md, settings.json) are untouched.',
    '', 'Anyone running sprints needs to pull `main` after this merges.', ...(trailers.length ? ['', '🤖 Generated with [Claude Code](https://claude.com/claude-code)'] : [])].join('\n');
  const bodyFile = join(tmpdir(), 'claude-workflow-sync', `${tag.replace(/\W+/g, '-')}-pr.md`);
  writeFileSync(bodyFile, body);
  let url;
  if (open) { gh(['pr', 'edit', String(open.number), '--repo', slug, '--title', title, '--body-file', bodyFile]); url = open.url; }
  else url = gh(['pr', 'create', '--repo', slug, '--base', 'main', '--head', branch, '--title', title, '--body-file', bodyFile]);
  drop();
  prs.push({ tag, slug, number: open ? open.number : Number(String(url).trim().split('/').pop()), url: String(url).trim(), branch, home, how: open ? 'updated' : 'opened' });
}

// ---------- 4. merge each sync PR ----------
for (const p of prs) {
  if (!merging) { results.push([p.tag, `${p.how} ${p.url} (left open: --no-merge)`]); continue; }
  let verdict = 'wait';
  for (let i = 0; i < 20 && verdict === 'wait'; i++) {
    if (i) sleep(3000);
    try { verdict = mergeVerdict(JSON.parse(gh(['pr', 'view', String(p.number), '--repo', p.slug, '--json', 'mergeable,mergeStateStatus']))); } catch { verdict = 'wait'; }
  }
  if (verdict !== 'merge') { results.push([p.tag, `${p.how} ${p.url}, left OPEN: ${verdict === 'wait' ? 'GitHub never said it can merge' : verdict}`]); continue; }
  try { gh(['pr', 'merge', String(p.number), '--repo', p.slug, '--merge']); }
  catch (e) { results.push([p.tag, `${p.how} ${p.url}, left OPEN: the merge failed (${String(e.stderr || e.message).trim().split('\n')[0]})`]); continue; }
  try { gh(['api', '-X', 'DELETE', `repos/${p.slug}/git/refs/heads/${p.branch}`]); } catch { /* the repo deletes merged branches itself */ }
  try { git(['branch', '-D', p.branch], p.home); } catch { /* not in the checkout */ }
  results.push([p.tag, `${p.how} and MERGED ${p.url}`]);
}

// ---------- 5. bring every checkout up to its new main ----------
const locals = [];
if (merging) for (const r of selected) {
  const home = resolve(HERE, r.path);
  if (!existsSync(join(home, '.git'))) continue;
  try {
    git(['fetch', '-q', 'origin', 'main'], home);
    const branch = git(['branch', '--show-current'], home);
    const count = range => Number(git(['rev-list', '--count', range], home));
    const plan = checkoutPlan({ branch, ahead: branch ? count('origin/main..HEAD') : 0, behind: branch ? count('HEAD..origin/main') : 0 });
    if (dry) { locals.push([r.name, `would: ${plan.say}`]); continue; }
    if (plan.act === 'ff') git(['merge', '--ff-only', '-q', 'origin/main'], home);
    if (plan.act === 'main-ref' || (plan.act === 'ff' && branch !== 'main')) {
      try { git(['fetch', '-q', 'origin', 'main:main'], home); }
      catch (e) { locals.push([r.name, `${plan.say}; local main NOT moved (${String(e.stderr || e.message).trim().split('\n')[0]})`]); continue; }
    }
    locals.push([r.name, plan.say]);
  } catch (e) {
    locals.push([r.name, `NOT pulled: ${String(e.stderr || e.message).trim().split('\n')[0]} (uncommitted changes in files main changes? commit or stash, then pull)`]);
  }
}

say('');
for (const [tag, what] of results) say(`${tag}: ${what}`);
if (dry && merging) say('\nThen (not in a dry run): each sync PR merged with a merge commit (a merge to main may deploy that repo), and each checkout brought up:');
else if (locals.length) say('\nCheckouts:');
for (const [tag, what] of locals) say(`${tag}: ${what}`);
if (boards.length) {
  say('\nBoards (template → each repo; BY HAND lines need a browser: Claude in Chrome, or the person):');
  for (const [tag, what] of boards) say(`\n${tag}:\n${what}`);
}
if (results.some(([, w]) => w.startsWith('FAILED'))) process.exit(3);
