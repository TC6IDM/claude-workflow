// The whole-app capture: the plan of runs, and a generated script really photographs a page and
// logs a step that fails. The browser half is skipped when no Playwright loads (as the sweep's is).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { plan, script } from '../design/visual-redesign/scripts/capture-gen.mjs';
import { loadPlaywright } from '../design/visual-redesign/scripts/layout-sweep.mjs';

const here = f => readFileSync(new URL(`../design/visual-redesign/scripts/${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cfg = { SIZES: { desktop: [[800, 600]], mobile: [[320, 568]] }, ROLES: ['visitor', 'owner'], THEMES: { light: 'day', dark: 'night' }, EXTRA: [{ locale: 'ar', theme: 'light', dir: 'arabic' }] };

test('the plan is every theme, role and device class, and the extras only when asked', () => {
  assert.equal(plan(cfg).length, 8);
  assert.equal(plan(cfg, { extra: true }).length, 12);
  assert.deepEqual(plan(cfg, { themes: ['dark'], roles: ['owner'] }).map(r => `${r.dir}-${r.role}-${r.cls}`), ['night-owner-desktop', 'night-owner-mobile']);
});

test('the template steps make a script that parses, with every slot filled', () => {
  const src = script(here('capture-core.js'), here('capture.steps.template.js'), plan(cfg)[0], { base: 'http://127.0.0.1:1', out: '/x' });
  assert.ok(!/__(CFG|STEPS)__/.test(src));
  assert.equal(typeof new Function(`return (${src})`)(), 'function');
});

const guess = [process.env.PLAYWRIGHT_MODULE, join(homedir(), 'Desktop/EzAutoApply/extension/node_modules/playwright')].filter(Boolean).find(existsSync);
if (guess) process.env.PLAYWRIGHT_MODULE = guess;
let pw = null;
try { pw = loadPlaywright(); } catch { /* skipped below */ }
const browserOk = pw && await pw.chromium.launch().then(b => b.close().then(() => true), () => false);

(browserOk ? test : test.skip)('a run photographs each step, sets storage before the paint, and logs a failed step', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cap-'));
  const server = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<h1>hi</h1><button id="b" onclick="document.title=localStorage.theme">b</button>'); });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const browser = await pw.chromium.launch();
  try {
    const steps = "({ async each(h) { await h.step('home', () => h.open('/')); await h.step('press', () => h.click('#b'), false); await h.step('gone', () => h.click('#none')); await h.step('theme', async () => { if (await h.page.title() !== 'dark') throw new Error('no theme'); }); } })";
    const run = { role: 'visitor', theme: 'dark', cls: 'desktop', locale: null, sizes: [[800, 600]], dir: 'night' };
    const src = script(here('capture-core.js'), steps, run, { base: `http://127.0.0.1:${server.address().port}`, out: dir.replace(/\\/g, '/'), storage: { theme: 'dark' } });
    const log = await new Function(`return (${src})`)()(await browser.newPage());
    assert.match(log, /ok 800x600 home/);
    assert.match(log, /ok 800x600 theme/);
    assert.match(log, /FAIL 800x600 gone: .*missing #none/);
    assert.ok(existsSync(join(dir, '800x600', 'visitor-press.jpg')));
  } finally { await browser.close(); server.close(); rmSync(dir, { recursive: true, force: true }); }
});
