# visualize-any-repo

Working repository for **repo3d**: a skill and CLI that turns any code repository into one offline,
interactive 3D architecture explorer with guided tours.

## Where things stand

1. **The build prompt is final** — [`PROMPT.md`](PROMPT.md). It holds for any repository (authored
   layers, eight position-free roles, a scanner that degrades instead of refusing, citations that are
   checked against the code) and it now fixes the look: §8 specifies the chosen style, tokens to
   geometry. Appendix A lists every change from v1; Appendix B records what was tried and dropped on the
   way to the style.
2. **The chosen style is Neumorph** — one soft material, one accent, layers as a stack of trays, links
   wired as buses. Its reference implementation is [`previews/src/style-neumorph.js`](previews/src/style-neumorph.js);
   the built page is `previews/dist/neumorph.html`.
3. **Kept for the record** — the four earlier candidates (Atelier, Blueprint, Diorama, Orrery) and the
   catalogue of one hundred interface styles, [`previews/ui-styles.html`](previews/ui-styles.html), from
   which Neumorph (number 54) was picked. They are not part of the specification.
4. **It is installable as a skill** — [`.claude/skills/repo3d/`](.claude/skills/repo3d/SKILL.md) carries
   the prompt, the reference implementation of the look and the pinned three.js bundle. See
   [Installing the skill](#installing-the-skill).
5. **Next** — invoke the skill to build `repo3d` itself. The tool does not exist yet; the skill says so
   and asks before it starts.

## Installing the skill

- **In this repository.** Claude Code loads `.claude/skills/repo3d/` by itself in any session opened on
  a branch that contains it. Type `/repo3d`, or ask for a repository to be visualised.
- **In your account, for every repository.** Build the package and add `repo3d.skill` to your skills:

```bash
python3 tools/pack_skill.py --pack dist
```

`SKILL.md` in the skill folder is written by hand. Everything else there is a copy of a file that has its
home elsewhere in this repository (`PROMPT.md`, `previews/`); after changing those, refresh the copies:

```bash
python3 tools/pack_skill.py
```

```bash
python3 tools/pack_skill.py --check
```

## The style

![Neumorph: the web SaaS sample as a stack of soft trays wired with shared rails and risers](previews/shots/neumorph.jpg)

A deliberately dense sample, 21 parts and 49 links, with one part selected. Links of one kind between
two trays share a rail under each tray and one riser between them, so the wiring stays the same size as
the link count grows; the exact route of a link lights up on focus:

![Neumorph: the dense sample with Orders selected](previews/shots/neumorph-dense.jpg)

Dark theme: [`previews/shots/neumorph-compiler-dark.jpg`](previews/shots/neumorph-compiler-dark.jpg).

## The candidates that were not chosen

![Atelier, Blueprint, Diorama and Orrery on the same sample repository](previews/shots/overview.jpg)

The same four on other repository types and themes: [`previews/shots/overview-alt.jpg`](previews/shots/overview-alt.jpg).

## Looking at the previews

Open `previews/dist/index.html` in a browser. Every file in `previews/dist/` is self-contained and
works from `file://` with no network.

| Style | Arrangement | Character | File |
|---|---|---|---|
| **Neumorph (chosen)** | a stack of trays, one per layer; links share rails under each tray and risers between them | soft UI, one material, one accent | `previews/dist/neumorph.html` |
| Atelier | tower of glass floor discs | architect's maquette | `previews/dist/atelier.html` |
| Blueprint | one drafting sheet, layers as bands | technical drawing | `previews/dist/blueprint.html` |
| Diorama | stepped terraces | clay miniature | `previews/dist/diorama.html` |
| Orrery | concentric rings | engraved brass instrument | `previews/dist/orrery.html` |

In each preview: switch the sample repository at the top, toggle light and dark, click a part to
inspect it, start the tour. URL hash parameters set the initial state, for example
`neumorph.html#sample=platform&select=orders` or `#sample=compiler&theme=dark&tour=2`.

Still images are in [`previews/shots/`](previews/shots/).

## Rebuilding

```bash
python3 previews/build.py
```

```bash
node previews/shoot.cjs neumorph "sample=platform&select=orders" shots/neumorph-dense.jpg 1440 900 2
```

```bash
python3 previews/build.py --hosted
```

`build.py` needs only the Python standard library. It audits first-party code for network and
randomness, verifies the vendored three.js bundle against its SHA-256, and writes deterministic
output. `--hosted` writes the same pages to `previews/dist-hosted/` with three.js imported from a pinned
CDN URL instead of inlined, for hosts that want libraries loaded rather than pasted. `shoot.cjs` needs
Playwright with Chromium.

## What the previews are and are not

They demonstrate look, spatial arrangement, wiring and the basic interaction model (orbit, select,
inspect, tour, themes, labels that scale with the view) on map data. They are not the product:
drill-down, search, the flat SVG view, the card and the test contract come with the real build, and
§8.10 of the prompt lists exactly which parts of the style the reference shows and which it only
specifies.

```text
PROMPT.md                      the build prompt (the skill's specification)
.claude/skills/repo3d/         the installable skill: SKILL.md plus copies of the prompt and the reference
tools/pack_skill.py            refreshes those copies and writes repo3d.skill
previews/
├── src/core.js, core.css      shared engine and chrome
├── src/samples.js             five sample repo maps (schema v2 shape)
├── src/style-*.js             one file per style pack
├── vendor/                    pinned three.js bundle, hash, licence
├── dist/                      built single-file previews
├── shots/                     screenshots
└── ui-styles.html             100 UI style swatches (standalone page, no build step)
```
