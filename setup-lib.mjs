// Pure helpers for setup.mjs (claude-workflow#20), tested in tests/setup.test.mjs.

/** True when a hook entry runs the same command as one already in `list`. */
const commands = entry => (entry.hooks || []).map(h => h.command).filter(Boolean);
const sameEntry = (a, b) => (a.matcher || '') === (b.matcher || '') && commands(a).join('\n') === commands(b).join('\n');

/**
 * settings.json with the workflow's hooks and status line added. Everything already there stays:
 * the repo's own hooks, permissions, plugins and an existing status line. An entry is added only
 * when no entry with the same matcher runs the same command. Returns { settings, added: [lines] }.
 */
export function mergeSettings(existing = {}, template = {}) {
  const settings = JSON.parse(JSON.stringify(existing || {}));
  const added = [];
  for (const [event, entries] of Object.entries(template.hooks || {})) {
    settings.hooks ??= {};
    settings.hooks[event] ??= [];
    for (const entry of entries) {
      const mine = commands(entry);
      const have = settings.hooks[event].some(e => sameEntry(e, entry) || mine.every(c => commands(e).includes(c) && (e.matcher || '') === (entry.matcher || '')));
      if (!have) { settings.hooks[event].push(entry); added.push(`hook ${event}${entry.matcher ? ` (${entry.matcher})` : ''}: ${mine.join(', ')}`); }
    }
  }
  if (template.statusLine && !settings.statusLine) { settings.statusLine = template.statusLine; added.push('statusLine'); }
  return { settings, added };
}

/** Fills {{TOKEN}} slots; an unknown token is an error, so a template change can't ship a hole. */
export function fill(text, tokens) {
  return text.replace(/\{\{(\w+)\}\}/g, (m, k) => {
    if (tokens[k] == null) throw new Error(`no value for {{${k}}}`);
    return tokens[k];
  });
}

/** The CLAUDE.md section's slots for a repo: with or without the visual-redesign method, and the optional skills it has (`extras`, from extras.mjs). */
export function sectionTokens({ prefix, design = false, extras = [], where = 'https://github.com/TC6IDM/claude-workflow, public', privacy } = {}) {
  return {
    PREFIX: prefix,
    WHERE: where,
    PRIVACY: privacy || 'claude-workflow is public: nothing about this repo\'s users, secrets, data or private details goes into it (files, issues, PRs or commit messages). This repo\'s own values stay in its config.mjs and SKILL.repo.md files. Describe a problem by its shape.',
    DESIGN_LIST: `${design ? ', the visual-redesign method (its references, sweep and capture scripts)' : ''}${extras.map(e => `, ${e.about}`).join('')}`,
    DESIGN_FILES: `${design ? `, \`.claude/skills/${prefix}-visual-redesign/{references,scripts}\` except \`scripts/layout.config.mjs\`, \`scripts/capture.config.mjs\` and \`scripts/capture.steps.js\`` : ''}${extras.map(e => `, \`.claude/skills/${prefix}-${e.name}/\`${e.owned.length ? ` except ${e.owned.map(f => `\`${f}\``).join(', ')}` : ''}`).join('')}`,
    DESIGN_OWN: `${extras.map(e => `, \`.claude/skills/${prefix}-${e.name}/SKILL.repo.md\`${e.owned.map(f => ` and \`${f}\``).join('')}${e.agents.map(a => ` and the \`${prefix}-${a}\` agent`).join('')}`).join('')}${design ? `, \`.claude/skills/${prefix}-visual-redesign/SKILL.repo.md\`, \`.../scripts/layout.config.mjs\`, \`capture.config.mjs\` and \`capture.steps.js\` (how this repo reaches each state for the sweep and the capture) and the \`${prefix}-today-capture\` / \`${prefix}-visual-qa\` agents` : ''}`,
  };
}

export const SECTION_HEADING = '## Shared workflow library (claude-workflow)';

/** CLAUDE.md with the section added when it has none: { text, added }. */
export function withSection(claudeMd, section) {
  if (claudeMd && claudeMd.includes(SECTION_HEADING)) return { text: claudeMd, added: false };
  const head = claudeMd ? claudeMd.trimEnd() + '\n\n' : '# CLAUDE.md\n\n';
  return { text: head + section.trimEnd() + '\n', added: true };
}


// The files that say what Claude may do without asking. A release that changes one needs --guards, and the
// commit guard asks the owner about it; every other improvement goes out on the standing yes (2026-12-24).
export const guardFiles = files => files.filter(f => /^(issues-sprint\/hooks\/|templates\/settings\.template\.json$)/.test(f));

// A repo's CLAUDE.md is its own, but its "Shared workflow library" section said to ask before improving the
// library. This brings those two sentences up to the standing yes, and leaves every other word alone.
export function standingYes(claudeMd, prefix) {
  return claudeMd
    .replace(/behind (?:\*\*)?one(?:\*\*)? yes for the whole run \(the commit guard asks once(?:; in auto mode the yes is given in chat)?(\)|; )/,
      (m, end) => `on the owner's standing yes, without asking (2026-12-24)${end === ')' ? '' : ' ('}`)
    .replace(/^- (\*\*)?Found a problem in the shared part from here\?(\*\*)? Say so to the owner .*$/m,
      (m, b = '') => `- ${b}Something in a shared skill or script wrong, missing or slow?${b} Fix it in \`claude-workflow\` yourself, without being asked, and release it when it is ready. How, and what still needs a yes (anything that loosens a guard, a permission or a "never"): the \`${prefix}-workflow-sync\` skill, "The library improves itself". Never patch the synced copy here except as a throwaway test, and revert it.`);
}

// sync-all.mjs, after the PRs (claude-workflow#30). GitHub's answer for a sync PR -> what to do with it:
// 'merge', 'wait' (still computing), 'conflicts', or 'blocked (<why>)'. Pending or failing checks that
// branch protection does not require (UNSTABLE) do not hold a merge: the repo's shared tests passed in the run.
export function mergeVerdict({ mergeable, mergeStateStatus } = {}) {
  if (mergeable === 'CONFLICTING' || mergeStateStatus === 'DIRTY') return 'conflicts';
  if (mergeable !== 'MERGEABLE' || !mergeStateStatus || mergeStateStatus === 'UNKNOWN') return 'wait';
  if (['CLEAN', 'UNSTABLE', 'HAS_HOOKS'].includes(mergeStateStatus)) return 'merge';
  return `blocked (${String(mergeStateStatus).toLowerCase()})`;
}

// What sync-all.mjs does with a person's checkout once main has moved. ahead/behind are counted against
// origin/main. Never a commit on their branch: a fast-forward ('ff'), the local main ref moved ('main-ref'),
// or nothing, each with the line the summary prints.
export function checkoutPlan({ branch, ahead = 0, behind = 0 } = {}) {
  if (!branch) return { act: 'none', say: 'detached HEAD: left alone' };
  if (branch === 'main') {
    if (ahead > 0) return { act: 'none', say: `local main has ${ahead} commit(s) that origin lacks: left alone` };
    return behind ? { act: 'ff', say: `main pulled (${behind} commit(s))` } : { act: 'none', say: 'main already current' };
  }
  if (!ahead) {
    return behind ? { act: 'ff', say: `${branch} had no commits of its own: fast-forwarded to main (${behind} commit(s))` }
      : { act: 'main-ref', say: `${branch} is at main` };
  }
  return { act: 'main-ref', say: `on ${branch} (${ahead} commit(s) of its own): local main updated; ${branch} takes the change when main is merged into it` };
}
