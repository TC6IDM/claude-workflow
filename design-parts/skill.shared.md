Parts to build a look from, and a way to learn from one you admire. Taken from Hallmark v1 (MIT, see
`.claude/skills/{{PREFIX}}-design-parts/LICENSE`): what its version 2 no longer has, rewritten shorter, with its bugs fixed and
what version 2 reversed taken out.

## First

1. **The repo's design wins.** Read its `design.md` (or whatever "In this repo" names) before opening a file here. If the
   design is locked, take only what fits inside it: how a part behaves, never its colours, faces or shapes.
2. **Then open only the file the task needs.** They stand alone.

| Asked for | Open (in `.claude/skills/{{PREFIX}}-design-parts/references/`) |
|---|---|
| "study this", a screenshot or link to learn from, "make it feel like…" | `study.md` |
| a `design.md` for a project with none, checking pages against one, how parts fold on a phone | `system.md` |
| colours from a mood, five measured palettes, fonts that go together, the name's face | `palette-and-type.md` |
| a nav for a marketing or docs page: three parts, mega menu, pill, bar into pill, banner, search | `nav.md` |
| a footer with a voice, a newsletter form, a running line, a bar that stays | `footers.md` |
| product film in a hero, encoding it, an oversized headline, logos | `hero-and-media.md` |
| an SVG drawing or diagram, which motion library, a 3D budget | `svg-and-motion.md` |
| a game, an event, something fun; two pages that look alike | `playful.md` |
| finding a voice for the words | `voice.md` |

## Using a part

- The code is a start, not a paste: rename the stand-in tokens (`--paper`, `--accent`, `--gutter`…) to the repo's.
- Pick a part for what the page holds. Each file says when not to use it; that line counts more than the code.
- Look at the result in a browser, on a phone and wide, light and dark, with reduced motion, and by keyboard.
- One showy part to a page.

## Left out on purpose

Hallmark v2 dropped these for looking machine-made, so they don't come back through here: small capital labels over every
section, long dashes and arrows in interface text, drawn or tilted browser frames, spotlights that follow the pointer,
pictures that grow on hover, invented customers and quotes. Its themes are still in Hallmark itself
(github.com/nutlope/hallmark), rewritten; take them from there.
