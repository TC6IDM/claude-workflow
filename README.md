# claude-workflow

One issues / Inbox / sprint system, and one visual-redesign method, shared by PTrainr, Ride The Bus and
EzAutoApply (TC6IDM/EzAutoApply#45, #46). Each repo keeps only its own settings; the scripts, tests, hook
and method text come from here, copied in by `sync.mjs` and pinned by a lock file, so a sprint never
depends on the network.

**This repo is public**, like EzAutoApply; PTrainr and Ride The Bus are private. So nothing in this package may hold
a private repo's data, secrets or internals: only shared scripts and method text, with each repo's own values in
that repo. The same goes for this repo's issues, PRs and commit messages (see "What may go in here").

## How the repos and this repo communicate (the whole contract)

There are two directions, and nothing else: **down** (a sync copies this package into a repo) and **up**
(a change to the shared part is made here, never in a repo's copy).

| | Where it lives | Who edits it |
|---|---|---|
| Shared scripts, tests, guard hook, SKILL text, the redesign engine and references | this repo (`issues-sprint/`, `design/`) | here only |
| The copies of those inside each repo (`.claude/skills/<prefix>-issues/*.mjs` and so on) | each repo, committed | nobody: a sync overwrites them |
| A repo's own values | `config.mjs`, `SKILL.repo.md` files, `layout.config.mjs`, its agents | that repo |
| Which version a repo has | `.claude/workflow.lock.json` (version, library commit, hash of every synced file) | `sync.mjs` |

Each repo says this in its own CLAUDE.md, under "Shared workflow library" (the text is
`templates/claude-md-section.md`, so all three say the same thing). The rules in it:

1. **Never edit a synced file in a repo.** It is overwritten by the next sync, and
   `node <this repo>/sync.mjs . --check` fails on it.
2. **A change to shared behaviour** (a script bug, a new sprint flag, a guard rule, shared SKILL text, the
   redesign method) **is made here**: edit, `npm test`, bump `VERSION`, commit and push (on the owner's standing yes,
   2026-12-24: no asking, except for a change to the guard, a hook or the permission settings), then sync **each** repo on its own branch and open a PR in each. Fixing it in one repo
   only would be lost on the next sync and the other repos would never get it.
3. **A change specific to one repo** (a label, a milestone, the Project number, the build checks a sprint
   runs, the repo's rules in the SKILL text, its sweep states) is made in that repo's `config.mjs` or
   `SKILL.repo.md` / `layout.config.mjs`. Nothing changes here.
4. **The library improves itself.** Something in a shared skill or script wrong, missing or slow: whoever meets
   it, Claude included, fixes it here without being asked, with a test, and releases it when it is ready
   ("The library improves itself" in `issues-sprint/skill-text/workflow-sync.md`: how, and what still needs a
   yes). Never patch the synced copy to get unstuck, except as a throwaway test that is reverted.
5. **Behind?** `node <this repo>/sync.mjs . --check` says whether a repo matches the library. Run it before a
   sprint on a long-idle repo.

### Changing the library, step by step

```
cd Desktop/claude-workflow
# 1. edit issues-sprint/, design/ or templates/; npm test
# 2. look at the plan (changes nothing, asks nothing):
node sync-all.mjs --dry
# 3. then all of it: tests, VERSION bump, library commit + push, and in every repo of repos.json
#    a sync branch (the open chore/claude-workflow* PR's, or a new one) in a temporary worktree,
#    sync.mjs, the repo's shared tests, a commit, a push, and the PR opened or updated:
node sync-all.mjs --message-file msg.txt --bump patch|minor [--only "PTrainr,EzAutoApply"]
```

It asks nothing, unless the change touches the guard, a hook or the permission settings: then it stops until
`--guards` is passed, and the commit guard asks the person about that. It merges
each sync PR once GitHub says it can, then brings each local checkout up to the new `main` (a fast-forward,
never a commit on the person's branch; `--no-merge` stops at the PRs). It never pushes to a repo's `main`
directly and never force-pushes. A repo whose merge
conflicts or whose tests fail is skipped and reported. In every repo the same steps are the
`<prefix>-workflow-sync` skill ("sync the workflow"), which finds this folder beside the repo. By hand,
one repo at a time, `node sync.mjs <repo>` still works (then the repo's tests, commit and PR as usual).

The shared tests (`issues-sprint/tests/`) are copied into every repo and run there against that repo's own
`config.mjs`, so a bad value in a config fails in that repo's CI-less `node --test` run, not in a sprint.

## What is in it

Two halves and the optional skills, each in its own folder, plus what they share:

```
issues-sprint/   issues, Inbox, sprint, the commit guard, their tests, their SKILL text, and an example repo part
design/          the visual-redesign method: skill text, references, sweep engine, agents, third-party skill list
ios-windows/, android-mac/, …   the optional skills, for a repo that switches one on (extras.mjs lists them; new-skill.mjs adds one)
templates/       starting files for a new repo (config, SKILL.repo.md files, the CLAUDE.md section)
sync.mjs         copies both halves into a repo; tests/ tests sync.mjs and the sweep engine
sync-all.mjs     releases the library, syncs, merges and pulls every repo in repos.json
new-skill.mjs    starts an optional skill, or brings in one a repo made, and checks it (whole, and nothing private)
.claude/skills/    for a session opened in this folder: workflow-sync (the release), setup-repo (a repo's first setup), new-skill
```


| Path | What |
|---|---|
| `issues-sprint/issues/` | `create-issues`, `sync-board`, `work`, `inbox` (+ `inbox-rules`), `watch-video`, `bootstrap` (+ `board-plan`), `blocked-sheet` (writes what is blocked, and by what, into one issue, and the board's **Blocked on** field from the same rules: generic options, the repo's own accounts and steps in `BLOCKED.options` / `BLOCKED.on`; `work.mjs tidy` keeps the field current, only changed values). The newest of the three copies (EzAutoApply's, which already had Ride The Bus's `--label`/`--external`/Fable lines and PTrainr's Inbox). |
| `issues-sprint/sprint/` | `sprint.mjs`, `others.mjs` (counts the other sprints on this computer from their state files, so each lowers its own lines, #36), `verdict.mjs` (the rules, tested on their own; `tests/sprint-flow.test.mjs` runs the commands against a stand-in for GitHub). `finish --needs-live` and `--needs-device` are the same flag. |
| `issues-sprint/hooks/` | `guard.mjs` + `guard-rules.mjs`: the commit/push/merge rule as a PreToolUse hook; force-push denied; per-repo `GUARD_DENY` and `GUARD_ASK_ALWAYS` (below). `permission.mjs` + `permission-rules.mjs`: a PermissionRequest hook that, during a sprint, asks a permission prompt on the PR, waits 15 minutes for allow/deny from someone with write access, and answers it (no answer: deny, and the sprint skips the issue on purpose). `stay-awake.mjs`: a SessionStart hook that keeps a Mac awake while a session is open. |
| `issues-sprint/tests/` | 43 tests the three repos never had (guard, Inbox, sprint verdicts, board plan, config shape). |
| `issues-sprint/skill-text/` | `workflow-sync.md`, the wholly shared `<prefix>-workflow-sync` skill (sync-all, step by step). `new-skill.md`, the wholly shared `<prefix>-new-skill` skill (below). `untangle.shared.md`, the method of the `<prefix>-untangle` skill: a read-only pass over one area that writes a decision log and logs each fix as an issue (the first step of caldoai/skills' Untangle Codebase, without its whole-repo refactor); the repo part says where the logs live and which labels and rules apply, and a repo without one gets `templates/untangle.repo.template.md` on its next sync. The shared text of the `<prefix>-issues` and `<prefix>-sprint` SKILL.md files, with `{{REPO}}`, `{{NAME}}`, `{{PREFIX}}`, `{{PROJECT_URL}}`, `{{NEEDS_LIVE_TEXT}}` filled from the repo's config. |
| `design/visual-redesign/` | The redesign method: `skill.shared.md` (the loop), `references/` (the pick page, comparison page, building, traps, audio auditions), `scripts/` (the layout sweep engine, the axe sweep, the whole-app capture, `replace.cjs`, and `picks.mjs` with `picks-page.html`: the standard page on which the owner taps a pick per question and copies the answers back). |
| `ios-windows/` | iOS on Windows, for a repo that switches it on (`IOS_WINDOWS = true`, or `--ios-windows`): check the phone and the tools, build and install with xtool in WSL, compile with no phone, run the unit tests on Linux, and the setup guide with its failure table. The repo's own values are in its `ios.config.sh`. |
| `android-mac/` | Android on a Mac (`ANDROID_MAC = true`, or `--android-mac`): `check.sh` (what is missing, with the command that fixes it), `setup.sh` (the SDK, the emulator and a phone, without Android Studio), `run.sh` (build, start the emulator, install, open) and the failure table. The repo's own values are in its `android.config.sh`. |
| `store-compliance/` | The App Store and Google Play gate (`STORE_COMPLIANCE = true`, or `--store-compliance`): the general causes each store refuses or rejects an app for, the order to check them in, and a checker agent. The app's own checks, and a scanner if the repo has copied one in under its licence, are the repo's. |
| `research/` | The overnight research run (`RESEARCH_SKILL = true`, or `--research`): map the project, brainstorm alone first, competitors, UI and code audits, and every finding filed as an issue labelled `awaiting-maintainer-decision`, with a resumable `.research/` state and ledger. `research.mjs` paces it on the sprint's budget lines (pause near the 5-hour limit, resume after the reset), checks duplicates and files the issues. The repo's local server, labels and product rules are its own. |
| `locales/` | Translations (`LOCALES_SKILL = true`, or `--locales`): `locales.mjs` checks, adds and retires strings in every language at once, and a translator agent. Where the files are is the repo's `locales.config.mjs`; the glossary is in its `SKILL.repo.md`. |
| `design-parts/` | Design parts to pick from (nav bars, footers, palettes, font pairings, hero media, voice) and studying a design you admire, from Hallmark v1 (`DESIGN_PARTS_SKILL = true`, or `--design-parts`). The repo's own values are in its `SKILL.repo.md`. |
| `design/agents/` | Starter `today-capture` and `visual-qa` agents (a repo fills in its servers and states). |
| `design/visual-redesign/scripts/design-skills.{json,mjs}` | The third-party design skills the method reads, by step, each with one exact version and its licence (claude-workflow#35). They are other people's work, so they are not in this library: `setup.mjs --design` and `sync-all.mjs` bring the core ones a repo lacks into `<prefix>-visual-redesign/skills/`, where no session lists them and only a step of the method reads them. A copy the repo already has is used and never replaced; `DESIGN_SKILLS_SKIP` in its config leaves one out. `sync.mjs` itself never fetches. |
| `design/skills.mjs`, `design/third-party-skills.json` | The same tool from this folder (`node design/skills.mjs --repo <path> [--install]`), and the unreviewed candidates (`--candidates`). |
| `templates/` | Starting `config.mjs`, the `SKILL.repo.md` files (issues, sprint, untangle), the design repo part, and the CLAUDE.md section. |
| `issues-sprint/examples/ezautoapply/` | EzAutoApply's repo-owned SKILL parts, as split from its old SKILL.md files. |
| `.claude/skills/workflow-sync/` | The release (`sync-all.mjs`) as a skill for a Claude session opened in this folder: "sync all" here does what each repo's `<prefix>-workflow-sync` does from inside a repo. Not synced into the repos. |
| `.claude/skills/setup-repo/` | "Adding a repo" as a skill for a session opened in this folder. Not synced into the repos. |
| `new-skill.mjs`, `.claude/skills/new-skill/` | A new optional skill (claude-workflow#29), from this folder or from any repo as `<prefix>-new-skill`: `start <name>` writes the extra's folder, its repo template, its `extras.mjs` line, README row and config switch; `share <repo> <skill folder>` brings in a skill a repo made (its body as the shared text, the repo's prefix as `{{PREFIX}}`, its files in `<name>/skill/`), and the split into shared and repo halves follows; `check [<name>]` stops on anything missing and on every leak (a repo name, folder or prefix from `repos.json`, an email, a home path, a token, a repo's own issue number, a link to another of the owner's repos). `tests/extras.test.mjs` runs the check on every extra. It never commits: the release is `workflow-sync`. |
| `tests/` | `sync` and the layout sweep (it plants defects in fixture pages and checks the sweep reports them). `npm test`. |

## Adding a repo

Open Claude Code in this folder and say "set up <repo>": the `setup-repo` skill does these steps, asks for the
choices once, and stops for a yes before it writes to GitHub and before it commits. By hand:

1. In the repo, make a branch (a worktree beside the checkout keeps the owner's own branch untouched).
2. `node setup.mjs <repo> --prefix <short name> [--design] [--<optional skill> …] [--dry]` (one flag per extra in `extras.mjs`: `--ios-windows`, `--research`, …): the scripts (`sync.mjs --init`), the hooks and
   status line merged into `.claude/settings.json`, the CLAUDE.md section, starter issue forms and the board-tidy
   workflow, and the shared tests. It prints what is left.
3. Fill in `config.mjs` (see `templates/config.template.mjs` and the three repos' own), then
   `node setup.mjs <repo> --github`: labels, milestones, the board copied from the template board (every view,
   column and field), the repo linked, the Inbox pinned, then `board-sync.mjs`.
4. Do the BY HAND list it prints (Auto-add workflow, the `PROJECT_TOKEN` secret, any view's grouping and sort):
   Claude in Chrome, or by hand. The token is a classic one with the `repo`, `project`, `read:org` and
   `read:discussion` scopes; one token can serve every repo. Adding a scope later is "Update token", not
   "Regenerate", which changes its value. Then commit and open the PR, under the repo's own rules.
5. Add the repo to `repos.json`, so `sync-all.mjs` keeps its scripts and its board in step.

**Keeping boards in step.** The template board (`BOARD.template`, the main repo's) is the source of truth for the
views. Refine a view there, then `sync-all.mjs` (or `board-sync.mjs` in one repo) mirrors it everywhere: views
added, layouts, filters (milestones mapped to each repo's own) and the columns shown updated, missing fields made.
**Each board is made for its repo** (the owner, 2026-12-20): a template view whose filter is about a label the repo does not have is left out by itself (PTrainr's "Pre-business"), Who values the repo does not have leave a view's filter, and `BOARD.views` adds the repo's own views (made and kept beside the template's; their grouping is a BY HAND step). A repo pins its own filter with `BOARD.viewFilters` and leaves a view out with `BOARD.dropViews`.
Grouping, sorting and new Status columns on a board in use can't be set through GitHub's API: they come back as BY
HAND lines with each view's link (for the **Blocked on** view: View options → Column by → Blocked on). The **Blocked on**
field itself is filled by `work.mjs tidy` (claude-workflow#27): every open issue under what it waits for, worked out
by `blocked-sheet.mjs`'s rules, with the options rewritten to the repo's own list when they differ (the field is wholly
derived, so nothing typed by hand is lost). The options are the repo's: the generic ones it has a use for (a lawyer only with `who:lawyer`, a real device only
with `who:together`, an account step only for a step without a column of its own), renamed in its words with
`BLOCKED.generic`, and its own blockers in `BLOCKED.options` with the reasons standing for them mapped in `BLOCKED.on`
(a status label of its own that blocks goes in `BLOCKED.labels` too); `BLOCKED.field = false` switches it off.

**Claude's memory lives in each repo** (the owner, 2026-12-23): `docs/claude-memory/<login>/`, one folder per person,
so another computer gets it with a pull. Setup and sync write its README where it is missing; each computer then
points `autoMemoryDirectory` at its folder (that README has the steps). Nothing private goes in, least of all in a public repo.

**What a sync adds to a repo set up earlier.** The board-tidy workflow and `docs/claude-memory/README.md` when the repo has none, and, with the
redesign method, starting `capture.config.mjs` and `capture.steps.js`: from then on they are the repo's own.
`settings.json` is never touched by a sync, so a new hook (`stay-awake.mjs`) is switched on by running
`setup.mjs <repo>` again: it adds only what is missing.

`config.mjs` exports (see `templates/config.template.mjs`): `OWNER REPO_NAME REPO NAME PREFIX PROJECT
PROJECT_URL PUBLIC_BOARD INBOX NEEDS_LIVE_TEXT DESIGN` (each optional skill's switch, `extras.mjs`'s `config`) `CHECKS DEVICE_LABEL DEVICE_CHECKED_LABEL BLOCKED MILESTONES MILESTONE_ORDER PLATFORM LABELS LINKED_REPOS
linkedRepoOf BOARD boardFields`. A config from before an option was added works without it. `CHECKS` (what a commit must pass before
`finish`) and `DEVICE_LABEL` (an owed check on a real device stays findable after the merge) are worth filling in. The guard's two options:

- `GUARD_DENY = [{ re: '<regex source>', reason }]`: commands always denied (Ride The Bus: the 40-minute
  math build and the 10-minute production build).
- `GUARD_ASK_ALWAYS = true`: ask before **every** commit and push outside a sprint, even where a permission
  rule would allow it (Ride The Bus and PTrainr). `false`: only main, upstream and a sprint's strays ask, and
  the owner's yes in chat plus allow rules cover the rest (EzAutoApply).

## Where the repos are (2026-11-19; `repos.json` holds the paths for sync-all)

| Repo | Prefix | Design | Guard | Branch / PR |
|---|---|---|---|---|
| EzAutoApply (public) | `ezaa` | not installed (its UI is a side panel; add `--design` when a redesign starts) | main/upstream ask | a `chore/claude-workflow` PR |
| Ride The Bus (private repo) | `rtb` | yes (`rtb-visual-redesign`; sweep config = the old `layout-audit.mjs` walker) | ask always, builds denied | a `chore/claude-workflow` PR |
| PTrainr (private, repo `PTrainer`) | `ptrainr` | yes (`ptrainr-visual-redesign`, renamed from `ptrainr-redesign`; its walker is `layout.config.mjs`) | ask always | a `chore/claude-workflow` PR |
| Multi-MP3 (public) | `mmp` | not installed (its UI was redesigned in October; add `--design` when the next redesign starts) | ask always, full-library downloads denied | a `chore/claude-workflow-setup` PR |
| Portfolio (public, repo `TC6IDM.github.io`) | `site` | not installed (it has its own `site-design` skill; the third-party skills are brought into its `.claude/skills/`, which it keeps out of git) | ask always | a `chore/claude-workflow` PR |

## What may go in here

This repo is public. Never put in it, or in its issues, PRs, comments or commit messages: a secret or token,
personal details, or anything from a private repo that is not already public (its users, data, licence or
store evidence, credentials, internals). Describe a problem by its shape ("a sticky bar leaves a strip under
it") and keep the evidence in the repo it came from. Each repo's own values (labels, milestones, board number,
the checks a sprint runs, its sweep states) live in that repo's `config.mjs`, `SKILL.repo.md` and
`layout.config.mjs`, never here. If a shared script ever needs to print something repo-private, it must come
from that repo's config, not from this package.

## What differed between the three copies (#46, first box)

- `work`, `watch-video`, `create-issues`, `sync-board`: the same apart from repo names, paths and CRLF.
  PTrainr's `create-issues` and `sync-board` had the milestone, label and board-field tables written into the
  script (now PTrainr's `config.mjs`); Ride The Bus's and EzAutoApply's read `config.mjs`. EzAutoApply added
  cross-references (`#key` in a body is numbered after creation).
- `inbox`: PTrainr's was newest (refuses a comment already logged; `--add`); Ride The Bus's lacked it;
  EzAutoApply took PTrainr's and moved the pure part into `inbox-rules.mjs` (tested).
- `sprint`: Ride The Bus added `--label`, `--external` and the Fable lines; EzAutoApply added linked repos,
  autocompact, wind-down, usage per issue, `verdict.mjs` (tested), and the Inbox line in `budget`. The
  `--needs-device` flag of Ride The Bus and PTrainr is kept as an alias of `--needs-live`.
- `guard`: PTrainr had none; Ride The Bus's denied builds and asked on every commit and push; EzAutoApply's
  has the pure `guard-rules.mjs` (tested) with linked checkouts (`cd <dir> &&`, `git -C <dir>`),
  main-and-upstream-ask, force-push deny. All three behaviours are kept, through `GUARD_DENY` and
  `GUARD_ASK_ALWAYS`.
- Redesign: Ride The Bus's skill was the base; PTrainr's added the ranked audit page, the Day/Night toggle,
  the numbered suggested moves, the axe sweep, the dialog and sticky-bar checks, `replace.cjs`, and its
  traps. The two `layout-audit.mjs` scripts became one engine (`layout-core.mjs` + `layout-sweep.mjs`) and a
  per-repo `layout.config.mjs` holding the states and the noise list.

## Not done yet

- Bootstrapping a **new** repo's labels, milestones and board is `bootstrap.mjs` as EzAutoApply has it; it
  was not re-run against a live board here. The "each finished issue records how much usage it took" line of
  #45 is in `sprint.mjs` (`finish` writes it).
- The linked-repos section of the sprint SKILL text is still in EzAutoApply's repo part, not the shared text.
- `design/third-party-skills.json` candidates are unreviewed; none are installed. A pinned design skill is moved to a newer version by hand, after reading the whole difference.
- The ported sweeps were run on a subset of states against the real apps (Ride The Bus intro/board/hold/
  takeover on desktop; PTrainr sign-in, trainer dashboard and two dialogs on phone, plus axe). A full run in
  each repo is the next check.
