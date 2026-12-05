# Style previews

The studies that led to repo3d's look, kept for the record. Neumorph (number 54 of the hundred styles in
[`ui-styles.html`](ui-styles.html)) was chosen; Appendix B of [`../PROMPT.md`](../PROMPT.md) records what
was tried and dropped on the way. Atelier was later built as a second style of the real tool
(`repo3d build --style atelier`); §8A of the prompt records how it departs from the preview below.

![Neumorph: the web SaaS sample as a stack of soft trays wired with shared rails and risers](shots/neumorph.jpg)

A deliberately dense sample, 21 parts and 49 links, with one part selected. Links of one kind between
two trays share a rail under each tray and one riser between them, so the wiring stays the same size as
the link count grows; the exact route of a link lights up on focus:

![Neumorph: the dense sample with Orders selected](shots/neumorph-dense.jpg)

Dark theme: [`shots/neumorph-compiler-dark.jpg`](shots/neumorph-compiler-dark.jpg).

## The candidates

![Atelier, Blueprint, Diorama and Orrery on the same sample repository](shots/overview.jpg)

The same four on other repository types and themes: [`shots/overview-alt.jpg`](shots/overview-alt.jpg).

Open `dist/index.html` in a browser. Every file in `dist/` is self-contained and works from `file://`
with no network.

| Style | Arrangement | Character | File |
|---|---|---|---|
| **Neumorph (chosen)** | a stack of trays, one per layer; links share rails under each tray and risers between them | soft UI, one material, one accent | `dist/neumorph.html` |
| Atelier | tower of glass floor discs | architect's maquette | `dist/atelier.html` |
| Blueprint | one drafting sheet, layers as bands | technical drawing | `dist/blueprint.html` |
| Diorama | stepped terraces | clay miniature | `dist/diorama.html` |
| Orrery | concentric rings | engraved brass instrument | `dist/orrery.html` |

In each preview: switch the sample repository at the top, toggle light and dark, click a part to
inspect it, start the tour. URL hash parameters set the initial state, for example
`neumorph.html#sample=platform&select=orders` or `#sample=compiler&theme=dark&tour=2`.

## What the previews are and are not

They demonstrate look, spatial arrangement, wiring and the basic interaction model (orbit, select,
inspect, tour, themes, labels that scale with the view) on sample maps. They are not the product:
drill-down, search, the flat SVG view, the card and the test contract come with the real build in
[`../repo3d/`](../repo3d/), and §8.10 of the prompt lists which parts of the style the preview shows and
which it only specifies.

## Rebuilding

From the repository root:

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
output. `--hosted` writes the same pages to `dist-hosted/` with three.js imported from a pinned CDN URL
instead of inlined. `shoot.cjs` needs Playwright with Chromium.

```text
src/core.js, core.css      shared preview engine and chrome
src/samples.js             five sample repository maps
src/style-*.js             one file per style
vendor/                    pinned three.js bundle, hash, licence
dist/                      built single-file previews
shots/                     screenshots
ui-styles.html             100 UI style swatches (standalone page, no build step)
```
