// The optional skills: each is a folder of this library, installed as <prefix>-<name> in a repo that switches it on
// (`--<name>` once, or `export const <config> = true` in its config.mjs; the lock file remembers it).
//   skill/            copied as it is on every sync
//   skill.shared.md   the shared half of SKILL.md; templates/<name>.repo.template.md is the repo's half
//   owned             files written once from <name>/<file>.template.<ext>, then the repo's own
//   agents            agents written once from <name>/agents/<agent>.template.md, then the repo's own
// To add one: the folder, its repo template, and a line here.
export const EXTRAS = [
  { name: 'ios-windows', config: 'IOS_WINDOWS', lock: 'iosWindows', owned: ['ios.config.sh'], agents: [], about: 'iOS on Windows (build, test and install an iOS app with no Mac)', then: 'fill in ios.config.sh, then run its check.ps1' },
  { name: 'android-mac', config: 'ANDROID_MAC', lock: 'androidMac', owned: ['android.config.sh'], agents: [], about: 'Android on a Mac (set up, build and run in the emulator)', then: 'fill in android.config.sh, then run its check.sh' },
  { name: 'store-compliance', config: 'STORE_COMPLIANCE', lock: 'storeCompliance', owned: [], agents: ['store-compliance-checker'], about: 'the App Store and Google Play checklists and their checker agent', then: 'fill in the table in its SKILL.repo.md' },
  { name: 'research', config: 'RESEARCH_SKILL', lock: 'research', owned: [], agents: [], about: 'overnight research (map, brainstorm, competitors, UI and code audits, every finding filed as an issue awaiting a decision), paced by the 5-hour limit', then: 'fill in "In this repo" in its SKILL.repo.md (local server, labels, product rules)' },
  { name: 'locales', config: 'LOCALES_SKILL', lock: 'locales', owned: ['locales.config.mjs'], agents: ['locale-translator'], about: 'translations (check, add and retire strings in every language) and the translator agent', then: 'fill in locales.config.mjs and the glossary in its SKILL.repo.md' },
  { name: 'design-parts', config: 'DESIGN_PARTS_SKILL', lock: 'designParts', owned: [], agents: [], about: 'design parts to pick from (nav bars, footers, palettes, font pairings, hero media, voice) and studying a design you admire, from Hallmark v1', then: 'say in its SKILL.repo.md whether the design is locked, and where design.md is' },
];
