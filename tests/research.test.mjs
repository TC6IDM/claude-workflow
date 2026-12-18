import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { parseBudget, flag } from '../research/skill/research.mjs';
import { EXTRAS } from '../extras.mjs';

test('parseBudget reads the verdict and the 5-hour reset', () => {
  const b = parseBudget('WRAP: 5-hour 95% (resets 05:50 PM, in 41m) · weekly 49% (resets 05:00 PM, in 23h51) · lines');
  assert.equal(b.verdict, 'WRAP');
  assert.equal(b.five.pct, 95);
  assert.equal(b.binding, '5-hour');
  assert.equal(b.resumeInSeconds, 41 * 60 + 60);
});

test('parseBudget binds to the weekly limit from 98%', () => {
  const b = parseBudget('STOP: 5-hour 10% (resets 11:30 PM, in 4h52) · weekly 99% (resets 05:00 PM, in 1h05) · lines');
  assert.equal(b.binding, 'weekly');
  assert.equal(b.resumeInSeconds, 65 * 60 + 60);
});

test('an unreadable line is UNKNOWN with no resume time', () => {
  const b = parseBudget('no sprint script here');
  assert.equal(b.verdict, 'UNKNOWN');
  assert.equal(b.resumeInSeconds, null);
});

test('research is an extra with its shared text and repo template', () => {
  const e = EXTRAS.find(x => x.name === 'research');
  assert.ok(e, 'listed in extras.mjs');
  const here = new URL('..', import.meta.url);
  assert.ok(existsSync(new URL('research/skill.shared.md', here)));
  assert.ok(existsSync(new URL('research/skill/research.mjs', here)));
  const tpl = readFileSync(new URL('templates/research.repo.template.md', here), 'utf8');
  assert.match(tpl, /name: __P__-research/);
  assert.match(tpl, /<!-- shared -->/);
  const shared = readFileSync(new URL('research/skill.shared.md', here), 'utf8');
  assert.doesNotMatch(shared, /\.claude\/skills\/[a-z]+-research\//, 'paths use {{PREFIX}}, never a repo of its own');
});

test('a flag is read only when it is there (coverage printed nothing without --top)', () => {
  assert.equal(flag(['web/src', 'server'], '--top', 30), 30);
  assert.equal(flag(['web/src', '--top', '300'], '--top', 30), '300');
  assert.equal(flag(['--since'], '--since', 72), 72, 'a flag with no value falls back');
});

test('the shared text keeps the owner\'s standards', () => {
  const shared = readFileSync(new URL('../research/skill.shared.md', import.meta.url), 'utf8');
  assert.match(shared, /wait --once/, 'a paused run wakes the chat in chunks of at most 55 minutes');
  assert.doesNotMatch(shared, /impact ≥3 becomes a finding/, 'every idea is logged, impact sets the severity');
  assert.match(shared, /[Mm]ake the mock-ups/, 'a look question offers mock-ups first');
  assert.match(shared, /COVERAGE\.md/, 'the coverage gate');
});
