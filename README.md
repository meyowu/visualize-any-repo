# visualize-any-repo

Working repository for **repo3d**: a skill and CLI that turns any code repository into one offline,
interactive 3D architecture explorer with guided tours.

## Where things stand

1. **repo3d is built** — [`repo3d/`](repo3d/README.md): the CLI (`scan`, `derive`, `validate`, `check`,
   `build`; Python standard library only) and the studio page it builds. Both test suites run in this
   repository; see [`repo3d/README.md`](repo3d/README.md).
2. **It has been run on three real repositories** — Poetry, Typst and Excalidraw, mapped end to end with
   the agent workflow and checked against their code: [`repo3d/examples/`](repo3d/examples/README.md).
3. **It is installable as a skill** — [`.claude/skills/repo3d/`](.claude/skills/repo3d/SKILL.md) carries
   the workflow and the tool itself, so it works on any repository. See
   [Installing the skill](#installing-the-skill).
4. **The specification** — [`PROMPT.md`](PROMPT.md), the build prompt the tool was built from. §8
   specifies the look; Appendix B records what was tried and dropped on the way to it.
5. **Kept for the record** — the style previews in [`previews/`](previews/): the chosen Neumorph and four
   earlier candidates, and the catalogue of one hundred interface styles,
   [`previews/ui-styles.html`](previews/ui-styles.html), from which Neumorph (number 54) was picked.

![Excalidraw mapped by repo3d: four trays, parts on raised keys, links wired as buses](repo3d/examples/excalidraw/screenshot.jpg)

## Installing the skill

- **In this repository.** Claude Code loads `.claude/skills/repo3d/` by itself in any session opened on
  a branch that contains it. Type `/repo3d`, or ask for a repository to be visualised.
- **In your account, for every repository.** Build the package and add `repo3d.skill` to your skills:

```bash
python3 tools/pack_skill.py --pack dist
```

Everything in the skill folder is generated from `repo3d/` (its `SKILL.md`, the package, the schema and
one example map); nothing there is edited by hand. After changing `repo3d/`, refresh it, and check it in
CI:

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
PROMPT.md                      the build prompt (the specification repo3d was built from)
repo3d/                        the tool: CLI, studio templates, tests, examples, its own SKILL.md
.claude/skills/repo3d/         the installable skill, generated from repo3d/
tools/pack_skill.py            regenerates the skill folder and writes repo3d.skill
previews/
├── src/core.js, core.css      shared engine and chrome
├── src/samples.js             five sample repo maps (schema v2 shape)
├── src/style-*.js             one file per style pack
├── vendor/                    pinned three.js bundle, hash, licence
├── dist/                      built single-file previews
├── shots/                     screenshots
└── ui-styles.html             100 UI style swatches (standalone page, no build step)
```
