// Everything the shared issue and sprint scripts need to know about THIS repo.
// The scripts, tests and hook are copied in by claude-workflow's sync.mjs and are not edited here;
// this file and the two SKILL.repo.md files are the repo's own.
//
// Keep private values out of the shared package: they live here. A PUBLIC repo's file must hold
// nothing private either (names of private repos, account details).

export const OWNER = 'TC6IDM';
export const REPO_NAME = 'CHANGE-ME';                          // the GitHub repository's name
export const REPO = `${OWNER}/${REPO_NAME}`;
export const NAME = REPO_NAME;                                 // what PR titles and the status line call it
export const PREFIX = '__P__';                                 // skill names: <prefix>-issues, <prefix>-sprint
export const PROJECT = '';                                     // the Project board's number (bootstrap.mjs fills it)
export const PROJECT_URL = `https://github.com/users/${OWNER}/projects/${PROJECT}`;
export const PUBLIC_BOARD = false;                             // true: nothing private may go in an issue, comment or PR
// The pinned Inbox's text is the same in every repo (inbox-rules.mjs); these two fill it in. Both optional.
//   example: a rough idea someone might type for this repo. keepOut: what must not be commented on a public repo.
export const INBOX = {};                                       // { example: 'the button does nothing on my phone', keepOut: 'no passwords or contact details' }
export const NEEDS_LIVE_TEXT = 'not yet checked on a device';  // what `finish --needs-live` tells the PR
// Commands the guard hook always denies in this repo (it already asks before commit/push and blocks force-push):
//   [{ re: String.raw`\bnpm\s+run\s+build\b`, reason: 'A 10-minute build: the owner runs it.' }]
export const GUARD_DENY = [];
// true: ask before EVERY commit and push outside a running sprint, even where a permission rule would allow it.
// false: only main, upstream and a sprint's strays ask; the owner's yes in chat plus allow rules cover the rest.
export const GUARD_ASK_ALWAYS = false;

export const DESIGN = false;                                    // true: every sync brings the visual-redesign method
// The redesign method brings the design skills it reads (design-skills.json). Leave one out here, with why: { hallmark: 'design.md is locked' }
export const DESIGN_SKILLS_SKIP = {};
export const IOS_WINDOWS = false;                               // true: every sync brings the iOS-on-Windows skill (build an iOS app with no Mac)
export const ANDROID_MAC = false;                               // true: the Android-on-a-Mac skill (set up, build and run in the emulator)
export const STORE_COMPLIANCE = false;                          // true: the App Store and Google Play checklists, with their checker agent
export const LOCALES_SKILL = false;                             // true: the translations skill (check, add and retire strings in every language), with its agent
export const RESEARCH_SKILL = false;                            // true: the overnight research run (every finding filed as an issue awaiting a decision)
export const DESIGN_PARTS_SKILL = false;                        // true: design parts to pick from (nav bars, footers, palettes, font pairings, hero media, voice) and studying a design you admire, from Hallmark v1

// What a finished issue's commit must pass: `sprint.mjs finish` runs each check whose `paths` (a pattern;
// none = always) match a changed file, and refuses while one fails. Keep them short: minutes, not the full suite.
//   [{ name: 'unit tests', paths: String.raw`^src/`, run: 'npm test', minutes: 10 }]
export const CHECKS = [];
// The label `finish --needs-device` (or --needs-live) puts on the issue, so the owed check is found after the merge;
// `work.mjs device-pass N` swaps it for the second. null: no label.
export const DEVICE_LABEL = null;                               // ['device:untested', 'fbca04', 'Built and tested; nobody has tried it on a real device yet']
export const DEVICE_CHECKED_LABEL = ['device:checked', '0e8a16', 'Seen working on a real device'];

// What blocked-sheet.mjs needs to write "What is blocked, and by what" into an issue. All optional.
export const BLOCKED = {
  issue: null,                                                  // the sheet's own issue; label it status:dashboard so it lists nothing about itself
  owner: 'the owner',
  who: { 'who:claude': 'Claude', 'who:you': 'the owner', 'who:together': 'together (a real device or an account)' },
  issues: {},                                                   // issues that stand for a step outside the code: { 12: 'the store account (#12)' }
  causes: [],                                                   // the same, read from a "Blocked by …" line: [{ re: 'app store connect', is: 'the store account (#12)' }]
  labels: {},                                                   // labels that block by themselves: { 'post-launch': 'the launch' }
  // The board's "Blocked on" field (work.mjs tidy and --issue keep it current; false switches it off), made for this
  // repo: the generic options it has a use for (a lawyer only with who:lawyer, a real device only with who:together, an
  // account step only for a step with no option of its own), and its own. Give what really blocks here its own column:
  // options: [['The store account', 'RED', 'The store account (#12).']], on: { 'the store account (#12)': 'The store account' },
  // a status label of this repo's that blocks goes in `labels` above and in `on`. generic renames one in this repo's
  // words or drops it: { device: ['A live site or the owner\'s accounts', 'who:together: …'], lawyer: false }.
  field: true,
  options: [],
  on: {},
  generic: {},
};

// Milestones, in the order a sprint works them. The key is what an issues file says after
// `milestone:`; the first value is the title on GitHub.
export const MILESTONES = {
  Now: ['Now', 'What is being worked on now.'],
  Later: ['Later', 'Ideas and research parked until the owner says otherwise.'],
};
export const MILESTONE_ORDER = Object.values(MILESTONES).map(m => m[0]);

// The parts of the repo; the board's "Platform" field mirrors these (sync-board.mjs).
export const PLATFORM = {
  'platform:app': 'App',
  'platform:tooling': 'Tooling',
};

export const LABELS = {
  'type:epic': ['3e4b9e', 'A group: one parent with sub-issues (usually one per part)'],
  'type:feature': ['a2eeef', 'Something new'],
  'type:bug': ['d73a4a', 'Something is broken or wrong'],
  'type:task': ['c5def5', 'Work that is neither a feature nor a bug (setup, checks, accounts)'],
  'type:research': ['d4c5f9', 'Find out and recommend; no product change yet'],
  'type:decision': ['fbca04', 'The owner has to decide before work can start'],
  'platform:app': ['1d76db', 'The product itself'],
  'platform:tooling': ['6e7781', 'scripts/, .claude/ skills, agents and hooks, CI'],
  'P0': ['b60205', 'Broken now'],
  'P1': ['d93f0b', 'Next up'],
  'P2': ['fbca04', 'Soon'],
  'P3': ['0e8a16', 'Nice to have / later'],
  'size:S': ['bfdadc', 'About one working session'],
  'size:M': ['7fb7be', 'Two or three sessions'],
  'size:L': ['3f8f9a', 'A week or more of sessions'],
  'who:you': ['f9d0c4', 'Waits on the owner (a decision, an account, money)'],
  'who:claude': ['c2e0c6', 'Claude can do it without help'],
  'who:together': ['fef2c0', "Needs both: a real device, the owner's accounts"],
  'status:blocked': ['444444', 'Waiting on another issue or an account'],
  'status:needs-decision': ['f7c6c7', 'Cannot start until the owner decides'],
  'needs:watched-session': ['5319e7', 'Edits .claude/ or CLAUDE.md: Claude Code asks before writing, so only with someone watching'],
  'inbox': ['ffffff', 'The pinned Inbox issue: raw ideas waiting to be turned into issues'],
  'area:devx': ['ededed', 'Developer tools, tests, CI, Claude skills'],
  'area:docs': ['ededed', 'CLAUDE.md, README, plans'],
};

// Other repos one sprint works with this one: an issue stays on this board, its label says where the
// code goes. The sprint never touches `path` (the owner's own checkout, often mid-edit): it adds a
// worktree beside it on the sprint's branch and opens that repo's own PR.
//   { 'other-repo': { path: '../other-repo', repo: `${OWNER}/other-repo`, remote: 'origin', base: 'main', label: 'repo:other-repo' } }
export const LINKED_REPOS = {};

/** The linked repo an issue's labels send it to, or null for this repo. */
export function linkedRepoOf(labels) {
  const names = labels.map(l => (typeof l === 'string' ? l : l.name));
  return Object.keys(LINKED_REPOS).find(k => names.includes(LINKED_REPOS[k].label)) ?? null;
}

// How bootstrap.mjs makes and checks the board. The board is a copy of a template board
// (copyProjectV2 brings the views' grouping and sort, which the API can't set), then its options
// and filters are tuned to this repo.
export const BOARD = {
  title: REPO_NAME,
  template: { owner: OWNER, number: 2 },
  status: ['Todo', 'Awaiting decision', 'Ready', 'In Progress', 'In Review', 'Done'],
  options: {
    Priority: ['P0', 'P1', 'P2', 'P3'],
    Size: ['S', 'M', 'L'],
    Who: Object.keys(LABELS).filter(l => l.startsWith('who:')).map(l => l.slice(4)),
    Platform: [...Object.values(PLATFORM), 'Several', 'None'],
    Kind: ['Epic', 'Feature', 'Bug', 'Task', 'Research', 'Decision'],
  },
  // The views come from the template board (board-sync.mjs mirrors it; milestones in its filters map to
  // this repo's). Pin a view's filter here only on purpose: { 'Needs you': 'who:you -kind:Epic is:open' }.
  viewFilters: {},
  dropViews: [],                                 // template views this repo does not want (one about a label it lacks is left out by itself)
  // This repo's own views, made and kept by board-sync.mjs beside the template's: { name, layout: 'TABLE' | 'BOARD',
  // filter, fields, columns: 'Status' (a board's columns), group: 'Milestone' (a table's), sort: [['Priority', 'ASC']] }.
  // Grouping and sort are a BY HAND step (the API can't set them). E.g. { name: 'Stake', layout: 'BOARD', filter: 'label:platform:stake is:open' }.
  views: [],
};

// Board fields filled from labels by sync-board.mjs.
export function boardFields(labels) {
  const platforms = labels.filter(l => PLATFORM[l]);
  const kind = labels.includes('type:epic') ? 'Epic' : labels.find(l => l.startsWith('type:'))?.slice(5);
  return {
    Priority: labels.find(l => /^P[0-3]$/.test(l)),
    Size: labels.find(l => l.startsWith('size:'))?.slice(5),
    Who: labels.find(l => l.startsWith('who:'))?.slice(4),
    Platform: platforms.length === 1 ? PLATFORM[platforms[0]] : platforms.length ? 'Several' : 'None',
    Kind: kind && kind[0].toUpperCase() + kind.slice(1),
  };
}
