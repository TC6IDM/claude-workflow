---
name: new-skill
description: 'Start a new optional skill in this library, or share one a repo made, so every repo can switch it on: the shared text and scripts, the repo template, the extras.mjs line and README row, a test and a leak check (this library is public), then the release. Use when working in claude-workflow and asked to "make a skill", "add a skill to the library", "share this skill from <repo>", or "every repo should have this skill".'
---

# A new optional skill, from this folder

This folder is the library. The method is the same one every repo has as `<prefix>-new-skill`: follow
`issues-sprint/skill-text/new-skill.md` from its step 1, with `<library>` = this folder and "the repo" = the repo the
skill comes from, if any (its path from `repos.json`). In that text `{{PREFIX}}` and `{{NAME}}` stand for that repo's
prefix and name, and `{{!PREFIX}}` is the token `{{PREFIX}}` itself. The helper is `node new-skill.mjs start | share | check`.

- **Nothing private comes in:** this library is public. `node new-skill.mjs check <name> --source <repo>` must pass,
  and `npm test` with it.
- Moving a repo's skill here needs the owner's yes, asked on its own. The repo's side (its `SKILL.repo.md`, the switch in
  its `config.mjs`, old files removed) is a change in that repo, on a branch, under its rules.
- This skill never commits or pushes. The release is the `workflow-sync` skill (`sync-all.mjs`, one yes).
