#!/usr/bin/env node
// The third-party design skills of the visual-redesign method, from this folder. The list and the work are in
// visual-redesign/scripts/design-skills.{json,mjs}, which every repo with the method has too.
//
//   node design/skills.mjs --repo <path>                 every skill by step: where that repo has it, or that it is missing
//   node design/skills.mjs --repo <path> --install [a,b] bring the missing core ones, or the ones named
//   node design/skills.mjs --candidates                  skills found but not reviewed, with install commands
import { readFileSync } from 'node:fs';
import { main } from './visual-redesign/scripts/design-skills.mjs';

const args = process.argv.slice(2);
if (args.includes('--candidates')) {
  const { candidates } = JSON.parse(readFileSync(new URL('./third-party-skills.json', import.meta.url), 'utf8'));
  console.log(candidates.about + '\n');
  for (const c of candidates.items) console.log(`${c.ref}  (${c.installs})\n    ${c.fits}\n    npx skills add ${c.ref}\n`);
} else process.exitCode = await main(args);
