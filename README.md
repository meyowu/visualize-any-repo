# visualize-any-repo

Working repository for **repo3d**: a skill and CLI that turns any code repository into one offline,
interactive 3D architecture explorer with guided tours.

## Where things stand

1. **Prompt, v2** — [`PROMPT.md`](PROMPT.md). The build prompt rewritten so it holds for any
   repository (authored layers, eight position-free roles, a scanner that degrades instead of
   refusing, citations that are checked against the code). Appendix A lists every change from v1.
2. **Style candidates** — [`previews/`](previews/). Five style packs drawn by one shared engine from
   the same five sample maps (a web SaaS, a compiler, an ML research repo, flight-controller firmware,
   and a deliberately dense monorepo with 49 links that shows what each arrangement does under load).
   The newest, Neumorph, is catalogue style 54 taken to a full 3D preview.
3. **UI style catalogue** — [`previews/ui-styles.html`](previews/ui-styles.html). One hundred interface
   styles as flat swatches (colour, type, radius, stroke, shadow, material; no 3D parts), for choosing
   the look of the chrome separately from the spatial arrangement. Click cards to collect numbers.
4. **Next** — pick a UI style and an arrangement; both are then written into §8 of the prompt and the
   whole thing is consolidated into the skill.

## Looking at the styles

![Neumorph: the web SaaS sample as a stack of soft trays wired with shared rails and risers](previews/shots/neumorph.jpg)

The dense sample, 21 parts and 49 links, with one part selected. Links of one kind between two trays
share a rail and a riser, so the wiring stays the same size as the link count grows; the exact route of
a link lights up on focus:

![Neumorph: the dense sample with Orders selected](previews/shots/neumorph-dense.jpg)

The first four candidates on the same sample repository:

![Atelier, Blueprint, Diorama and Orrery on the same sample repository](previews/shots/overview.jpg)

The same four on other repository types and themes: [`previews/shots/overview-alt.jpg`](previews/shots/overview-alt.jpg).

Open `previews/dist/index.html` in a browser. Every file in `previews/dist/` is self-contained and
works from `file://` with no network.

| Style | Arrangement | Character | File |
|---|---|---|---|
| Neumorph | a stack of trays, one per layer; links share rails under each tray and risers between them | soft UI, one material, one accent | `previews/dist/neumorph.html` |
| Atelier | tower of glass floor discs | architect's maquette | `previews/dist/atelier.html` |
| Blueprint | one drafting sheet, layers as bands | technical drawing | `previews/dist/blueprint.html` |
| Diorama | stepped terraces | clay miniature | `previews/dist/diorama.html` |
| Orrery | concentric rings | engraved brass instrument | `previews/dist/orrery.html` |

In each preview: switch the sample repository at the top, toggle light and dark, click a part to
inspect it, start the tour. URL hash parameters set the initial state, for example
`atelier.html#sample=compiler&theme=dark&select=sema` or `#sample=firmware&tour=2`.

Still images are in [`previews/shots/`](previews/shots/).

## Rebuilding

```bash
python3 previews/build.py
```

```bash
node previews/shoot.cjs atelier "sample=saas" shots/atelier.png 1440 900 2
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

They demonstrate look, spatial arrangement and the basic interaction model (orbit, select, inspect,
tour, themes) on real map data. They do not yet implement the full specification in `PROMPT.md`:
drill-down, search, the SVG fallback, distance-based label fading and the test contract come with
the real build.

```text
previews/
├── src/core.js, core.css      shared engine and chrome
├── src/samples.js             five sample repo maps (schema v2 shape)
├── src/style-*.js             one file per style pack
├── vendor/                    pinned three.js bundle, hash, licence
├── dist/                      built single-file previews
├── shots/                     screenshots
└── ui-styles.html             100 UI style swatches (standalone page, no build step)
```
