// The pick page: the data is checked, the copied answer reads back exactly, the published copy holds every
// picture, and a page nobody could click on is caught. The browser tests skip when no Playwright loads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir, homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { load, problems, filesOf, parsePicks, records, pack, drive } from '../design/visual-redesign/scripts/picks.mjs';
import { loadPlaywright } from '../design/visual-redesign/scripts/layout-sweep.mjs';

const CLI = fileURLToPath(new URL('../design/visual-redesign/scripts/picks.mjs', import.meta.url));
const guess = [process.env.PLAYWRIGHT_MODULE, join(homedir(), 'Desktop/EzAutoApply/extension/node_modules/playwright')].filter(Boolean).find(existsSync);
if (guess) process.env.PLAYWRIGHT_MODULE = guess;
let pw = null; try { pw = loadPlaywright(); } catch { /* skipped below */ }
const browserOk = pw && await pw.chromium.launch({ channel: 'chrome' }).catch(() => pw.chromium.launch()).then(b => b.close().then(() => true), () => false);
const inBrowser = browserOk ? test : test.skip;

const DOT = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64'); // a 1 x 1 WebP
const DATA = `const PAGE = { title: 'Picks', intro: 'Choose.', key: 'k', issues: 'https://example.com/issues/' };
const TABS = [
  { id: 'one', name: 'One', items: [
    { id: '12', name: 'Save | button', ask: 'Where?', today: 'Below.', views: [{ key: 'desk', name: 'Desktop' }, { key: 'phone', name: 'Phone' }], only: { phone: ['today', 'a'] },
      options: [{ key: 'a', name: 'Docked', text: 'Above the bar.', pick: true }, { key: 'b', name: 'In the title', text: 'Beside it.' }], why: 'The thumb.', risk: 'Covers a row.', extra: { name: 'The buzz', options: ['on press', 'on save'], pick: 'on save' } },
    { id: 'X2', name: 'New badge', ask: 'Add it?', skip: true, options: [{ key: 'a', name: 'Add', text: 'A badge.' }], why: 'It repeats.' } ] },
  { id: 'two', name: 'Two', items: [{ id: '13', name: 'Title', ask: 'Size?', today: 'Small.', options: [{ key: 'a', name: 'Large', text: 'Larger.', pick: true }], why: 'Read it.' }] },
];
`;
function round(data = DATA) {
  const dir = mkdtempSync(join(tmpdir(), 'cw-picks-'));
  assert.equal(spawnSync(process.execPath, [CLI, 'new', dir]).status, 0);
  writeFileSync(join(dir, 'data.js'), data);
  for (const f of filesOf(load(dir).TABS).keys()) { mkdirSync(join(dir, 'kit'), { recursive: true }); writeFileSync(join(dir, f), DOT); }
  return dir;
}
const done = dir => rmSync(dir, { recursive: true, force: true });

test('the sample a new round starts from is valid, and a second "new" keeps the questions', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cw-picks-'));
  try {
    spawnSync(process.execPath, [CLI, 'new', dir]); assert.deepEqual(problems(load(dir)), []);
    writeFileSync(join(dir, 'data.js'), DATA); spawnSync(process.execPath, [CLI, 'new', dir]);
    assert.equal(readFileSync(join(dir, 'data.js'), 'utf8'), DATA);
  } finally { done(dir); }
});

test('a question with no today, two recommendations or a repeated id is refused', () => {
  const bad = DATA.replace("today: 'Small.', ", '').replace("text: 'Beside it.' }", "text: 'Beside it.', pick: true }").replace("id: 'X2'", "id: '12'");
  const { PAGE, TABS } = new Function(bad + ';return { PAGE, TABS }')();
  const said = problems({ PAGE, TABS }).join('\n');
  for (const re of [/13: no "today"/, /12: more than one recommended/, /12: asked twice/]) assert.match(said, re);
});

test('the files follow the views each option is shown in', () => {
  const { TABS } = new Function(DATA + ';return { PAGE, TABS }')();
  assert.deepEqual([...filesOf(TABS).keys()].sort(), ['kit/12-a-desk.webp', 'kit/12-a-phone.webp', 'kit/12-b-desk.webp', 'kit/12-today-desk.webp', 'kit/12-today-phone.webp', 'kit/13-a.webp', 'kit/13-today.webp', 'kit/X2-a.webp']);
  const moving = filesOf([{ id: 't', items: [{ id: '1', today: 'x', todayFile: 'today.html', views: [{ key: 'v', kind: 'video' }, { key: 's', kind: 'sound' }, { key: 'l', kind: 'live' }], options: [] }] }]);
  assert.deepEqual([...moving.keys()], ['kit/1-today-v.mp4', 'kit/1-today-v-still.webp', 'kit/1-today-s.mp3', 'kit/1-today-s-wave.webp', 'today.html']);
});

test('the pasted answer reads back: a note with brackets, an extra answer, no pick, skip', () => {
  const p = parsePicks('My picks:\r\n#12 B; The buzz: on press (smaller, not (too) small)\r\nX2 skip\r\n#13 (no pick) (videos first)\r\nNot picked: #13\r\n');
  assert.deepEqual(Object.fromEntries(p), { 12: { pick: 'b', extra: 'on press', note: 'smaller, not (too) small' }, X2: { pick: 'skip', extra: '', note: '' }, 13: { pick: null, extra: '', note: 'videos first' } });
});

test('the records quote the note, name what was passed over, and never call an open question decided', () => {
  const data = new Function(DATA + ';return { PAGE, TABS }')();
  const { comments, table } = records(data, parsePicks('#12 B; The buzz: on press (bigger)\nX2 skip\n#13 (no pick) (videos first)'), '2026-01-02');
  assert.match(comments[12], /^Decided: B In the title\. Beside it\./); assert.match(comments[12], /The owner: "bigger"/); assert.match(comments[12], /The buzz: on press\./);
  assert.match(comments[12], /Passed over: A Docked \(Claude's pick\); today's\./);
  assert.match(comments.X2, /^Decided: skipped/); assert.match(comments[13], /^Not picked yet\./); assert.doesNotMatch(comments[13], /Decided/);
  assert.match(table, /\| #12 Save \\\| button \| \*\*B In the title\*\* \| A Docked \(mine\); today's \|/); assert.match(table, /\*\*skipped\*\* \(mine\)/);
  assert.throws(() => records(data, parsePicks('#13 C'), '2026-01-02'), /no option C/);
});

test('the published copy packs every still once and stays under the upload limit', () => {
  const dir = round(), out = join(dir, 'out');
  try {
    const { files, perTab } = pack(dir, out);
    assert.deepEqual(files, ['index.html', 'data.js', 'pack-one.js', 'pack-two.js']); for (const f of files) assert.ok(existsSync(join(out, f)), f);
    assert.equal(Object.values(perTab).flatMap(Object.keys).length, 8);
    assert.match(readFileSync(join(out, 'index.html'), 'utf8'), /<title>Picks<\/title>/); assert.equal(load(out).PAGE.packed, true);
  } finally { done(dir); }
});

inBrowser('the page works by real clicks on desktop and phone, as files and as the published copy', async () => {
  const dir = round(), out = join(dir, 'out');
  try { pack(dir, out); assert.deepEqual(await Promise.all([drive(dir), drive(out)]), [[], []]); } finally { done(dir); }
});

inBrowser('something invisible lying over the page, a missing picture and a live mock-up out of its box are reported', async () => {
  const a = round(), b = round(), c = round(DATA.replace("today: 'Small.', ", "today: 'Small.', views: [{ key: 'l', name: 'Live', kind: 'live' }], todayFile: '13-today.html', "));
  try {
    const f = join(a, 'index.html'); writeFileSync(f, readFileSync(f, 'utf8').replace('.pick input[type=radio]{', '.pick input{'));
    rmSync(join(b, 'kit/13-a.webp'));
    assert.deepEqual(await drive(c), [], 'a live mock-up fills its box');
    const g = join(c, 'index.html'); writeFileSync(g, readFileSync(g, 'utf8').replace('.live iframe{position:absolute;left:0;top:0;', '.live iframe{'));
    const [over, gone, off] = await Promise.all([drive(a).catch(e => [e.message]), drive(b), drive(c)]);
    assert.match(over.join('\n'), /intercepts pointer events/); assert.match(gone.join('\n'), /does not load[\s\S]*13-a\.webp/);
    assert.match(off.join('\n'), /a live mock-up does not fill its box/);
  } finally { done(a); done(b); done(c); }
});
