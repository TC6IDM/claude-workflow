import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mergeSettings, fill, sectionTokens, withSection, SECTION_HEADING } from '../setup-lib.mjs';

const template = JSON.parse(fill(readFileSync(new URL('../templates/settings.template.json', import.meta.url), 'utf8'), { PREFIX: 'demo' }));

test('mergeSettings adds the workflow hooks and keeps everything the repo had', () => {
  const mine = { permissions: { allow: ['Bash(ls)'] }, hooks: { PostToolUse: [{ matcher: 'Edit', hooks: [{ type: 'command', command: 'node lint.mjs' }] }] }, statusLine: { type: 'command', command: 'mine' } };
  const { settings, added } = mergeSettings(mine, template);
  assert.deepEqual(settings.permissions, mine.permissions);
  assert.equal(settings.statusLine.command, 'mine', 'an existing status line is kept');
  assert.ok(settings.hooks.PostToolUse.some(e => e.hooks[0].command === 'node lint.mjs'));
  assert.ok(settings.hooks.PreToolUse.some(e => /guard\.mjs/.test(e.hooks[0].command)));
  assert.ok(added.length >= 6);
  assert.deepEqual(mergeSettings(settings, template).added, [], 'a second run adds nothing');
});

test('the settings template names only this repo\'s prefix', () => {
  assert.ok(!JSON.stringify(template).includes('{{'), 'every slot filled');
  assert.ok(JSON.stringify(template).includes('demo-sprint/sprint.mjs'));
});

test('the CLAUDE.md section fills every slot, with and without the design method, and is added once', () => {
  const tpl = readFileSync(new URL('../templates/claude-md-section.md', import.meta.url), 'utf8');
  for (const design of [false, true]) assert.ok(!fill(tpl, sectionTokens({ prefix: 'demo', design })).includes('{{'));
  const section = fill(tpl, sectionTokens({ prefix: 'demo' }));
  const once = withSection('# Repo\n\nRules.', section);
  assert.ok(once.added && once.text.includes(SECTION_HEADING));
  assert.equal(withSection(once.text, section).added, false);
  assert.throws(() => fill('{{NOPE}}', {}), /NOPE/);
});

test('the template config lists every board column the Ready rules use', async () => {
  const text = readFileSync(new URL('../templates/config.template.mjs', import.meta.url), 'utf8');
  const status = text.match(/status: \[([^\]]+)\]/)[1];
  for (const column of ['Todo', 'Ready', 'Awaiting decision', 'In Progress', 'In Review', 'Done']) assert.ok(status.includes(`'${column}'`), column);
});
