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

/** The CLAUDE.md section's slots for a repo: with or without the visual-redesign method. */
export function sectionTokens({ prefix, design = false, where = 'https://github.com/TC6IDM/claude-workflow, public', privacy } = {}) {
  return {
    PREFIX: prefix,
    WHERE: where,
    PRIVACY: privacy || 'claude-workflow is public: nothing about this repo\'s users, secrets, data or private details goes into it (files, issues, PRs or commit messages). This repo\'s own values stay in its config.mjs and SKILL.repo.md files. Describe a problem by its shape.',
    DESIGN_LIST: design ? ', and the visual-redesign method (its references, sweep scripts)' : '',
    DESIGN_FILES: design ? `, \`.claude/skills/${prefix}-visual-redesign/{references,scripts}\` except \`scripts/layout.config.mjs\`` : '',
    DESIGN_OWN: design ? `, \`.claude/skills/${prefix}-visual-redesign/SKILL.repo.md\`, \`.../scripts/layout.config.mjs\` (how this repo reaches each state for the layout sweep) and the \`${prefix}-today-capture\` / \`${prefix}-visual-qa\` agents` : '',
  };
}

export const SECTION_HEADING = '## Shared workflow library (claude-workflow)';

/** CLAUDE.md with the section added when it has none: { text, added }. */
export function withSection(claudeMd, section) {
  if (claudeMd && claudeMd.includes(SECTION_HEADING)) return { text: claudeMd, added: false };
  const head = claudeMd ? claudeMd.trimEnd() + '\n\n' : '# CLAUDE.md\n\n';
  return { text: head + section.trimEnd() + '\n', added: true };
}
