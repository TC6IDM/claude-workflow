---
name: setup-repo
description: 'Set up a new or existing repo with the whole workflow, from this folder: look the repo over, propose its config (labels, milestones, checks, guard rules, optional skills) for one answer, install the scripts, hooks, CLAUDE.md section and .github files, make its GitHub labels, milestones, Project board and Inbox, do or hand over the browser steps, and open the PR. Use when working in claude-workflow and asked to "set up <repo>", "add a repo", "bring the workflow into <repo>", "onboard this project", or to finish a setup that was left half done.'
---

# Set up a repo with the workflow

`setup.mjs` does the mechanical part and is safe to run again: each step changes only what is missing.
This skill is the rest: the choices, the order, and where to stop for a yes. Run the commands from this
folder. `<repo>` below is the path of the target's checkout or worktree.

**Two yeses are needed, each asked once:** one before anything is written to GitHub (step 4), one before the
commit, push and PR (step 6). The target's own rules (its CLAUDE.md) also bind. Its commit guard does not run in
a session opened here, so nothing but this skill asks: never commit, push or run `--github` without that yes.

## 1. Find the repo and look it over

- **Which repo:** the one the person named. Look beside this folder first. Not checked out? Offer
  `gh repo clone`. No GitHub repo yet? Ask before creating one, and whether it is private.
- `git pull` here first, so the repo gets the current version.
- **Already set up?** `.claude/workflow.lock.json` in it means yes: this run only finishes what is missing. Keep
  its `config.mjs`; go through step 2 only for values still missing. Only behind on version? That is the
  `workflow-sync` skill.
- **Where to work:** a branch `chore/claude-workflow-setup` from `origin/<default branch>`. If the checkout is
  dirty or on another branch, leave it alone and use a worktree beside it.
- **Read:** README, CLAUDE.md, the package or build files, CI, `.claude/`, `.github/`, and
  `gh repo view`, `gh label list`, `gh issue list`, the milestones (`gh api repos/<owner>/<name>/milestones`) and
  open Projects. The scripts expect `main` as the default branch: another name is a question for step 2.

## 2. Propose the config, ask once

Show one short table with a recommendation for each line, then ask for one answer to all of it. Ask only what the
repo does not already say.

| Choice | How to pick it |
|---|---|
| Prefix and display name | 2 to 7 lowercase letters, not the prefix of a repo in `repos.json` |
| `PLATFORM` and its labels | the repo's real parts (app, API, site…), plus Tooling |
| `area:` labels | the areas its issues and folders already name; reuse existing labels |
| `MILESTONES` | the open ones it has, or Now and Later |
| `CHECKS` | its own quick test, lint or type-check commands, minutes not the full suite |
| `GUARD_DENY` | commands that are slow or dangerous there (a long build, a deploy) |
| `GUARD_ASK_ALWAYS` | `true` when the person wants to be asked before every commit and push |
| `PUBLIC_BOARD` | `true` for a public repo |
| `DEVICE_LABEL`, `NEEDS_LIVE_TEXT` | only when something can be checked only on a device or a live site |
| Optional skills | `--design` (it has a UI worth redesigning), and one `--<name>` per extra in `extras.mjs` (its `about` says what it is: `--ios-windows`, `--android-mac`, `--store-compliance`, `--locales`, `--research`, …): only what fits |
| `repos.json` here | whether later releases should reach it (step 7) |

A **public** target's `config.mjs` must hold nothing private: no private repo names, no account details.

## 3. Install the files

```
node setup.mjs <repo> --prefix <p> [--design] [--<optional skill> …] --dry
node setup.mjs <repo> --prefix <p> [the same flags]
```

The first real run writes `.claude/skills/<p>-issues/config.mjs` and the `SKILL.repo.md` files from the templates.
Fill them in from step 2 (`REPO_NAME` too; leave `PROJECT` empty, the next step writes it; set the switch of each
optional skill to `true`), then **run the same command again**: the generated `SKILL.md` files take their values
from the config.

Then read the diff:
- `.claude/settings.json`: the repo's own hooks, permissions and status line are still there.
- `CLAUDE.md`: only the section was added. A rule of the repo's that contradicts it (how commits are asked for,
  where the to-do list lives) is a question, not something to rewrite.
- `.github/`: existing files untouched.
- `docs/claude-memory/README.md` is there: every repo keeps Claude's memory in itself, one folder per person (the
  owner, 2026-12-23). Do its "Once per computer" steps for this one: make the person's folder, read over what the
  old folder holds with them before copying it (a **public** repo shows it to everyone), and add
  `autoMemoryDirectory` to `.claude/settings.local.json`, which must be in `.gitignore`.
- The shared tests pass.

## 4. GitHub: labels, milestones, the board, the Inbox

```
node setup.mjs <repo> --github --dry
```

In a dry run on a repo with no board yet, `board-sync.mjs failed: config.mjs has no PROJECT` is expected. A view of
the template board that belongs to its own product goes in `BOARD.dropViews`.

Show in a few lines what it would create, and ask for the yes. Then run it without `--dry`. It copies the template
board with its views, columns and fields, links the repo, writes `PROJECT` into `config.mjs` and pins an Inbox.
`gh` complaining about a missing scope: the person types `gh auth refresh -s project,read:org,read:discussion`.

Then run `node setup.mjs <repo>` once more (the generated files now name the board) and, in the repo,
`node .claude/skills/<p>-issues/sync-board.mjs` (the open issues join the board, with fields filled from labels).
**The Inbox reads like every other repo's.** Its title and text come from `inboxIssue` (`inbox-rules.mjs`); set the
repo's `INBOX` example and `keepOut` in `config.mjs` before this step. A repo that already had an Inbox:
`node .claude/skills/<p>-issues/inbox.mjs format --dry`, show the person the change, then run it without `--dry`.
Existing issues keep their labels. Offer to label them in the new format; don't do it unasked.

## 5. What needs a browser, and the token

The run ends with a **BY HAND** list. Always on it: the board's **Auto-add to project** workflow, on for this repo
with the filter `is:issue is:open`.

- **Claude in Chrome in this session** (`mcp__claude-in-chrome__*` tools): do the steps, one link at a time. Only in
  the page: changing a Status field's options through the API can clear every card's status. Never rename or
  delete an option.
- **Not here:** write the person a prompt to paste into a session that has it (VS Code with the Claude in Chrome
  extension: `/chrome` shows whether it is connected, and the prompt starts with `@browser`). Put in it every link,
  every value to set, the rules above, and a read-only check at the end. A session in Code Mode has no browser
  tools: exit, set `CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=0`, start `claude --chrome`.
- **`PROJECT_TOKEN` is the person's, always:** never create, open, read or paste a token. Give them the link
  https://github.com/settings/tokens/new?scopes=repo,project,read:org,read:discussion&description=board-tidy and the
  command for their own terminal, `gh secret set PROJECT_TOKEN -R <owner>/<name>`, which asks for the value. One
  token can serve every repo if they kept its value; never "Regenerate" one in use, which breaks the others.
  Without the secret the board-tidy workflow says so and passes.

## 6. Commit and open the PR

Show `git status` and a short summary, then ask for the yes: one commit on the branch, a push, and a PR into the
default branch. Use the attribution lines this session asks for. Before it: the shared tests
(`node --test ".claude/tests/*.test.mjs"` in the repo) and `node sync.mjs <repo> --check` both pass. Merging is the
person's. Remove a worktree you made once the branch is pushed.

## 7. Keep it in step

`repos.json` here lists the repos `sync-all.mjs` releases to. **This library is public, so a name in that file is
public too:** for a private repo, ask for that by itself. With a yes, add its name and relative path, and a row in
the README's "Where the repos are"; both go out with the next release (the `workflow-sync` skill). Left out, the
repo still updates by hand: `node sync.mjs <repo>`.

## 8. Report

The PR and board links, what was set up, each step left and whose it is, and how to start: "log an issue…",
"go through the inbox", `/<p>-sprint` (`/loop /<p>-sprint keep going` to wait out resets). The commands exist in a
session opened in the repo once the PR is merged, or on its branch. Never report a step as done that was not.
