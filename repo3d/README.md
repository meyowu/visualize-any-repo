# repo3d

repo3d turns a code repository into one offline HTML page: a 3D stack of layers with the
repository's parts on them, the links between parts wired as rails, and guided tours. You (or an
agent) write a small JSON map of the architecture; every link in it cites a real line of code, and
the tool checks those citations against the tree before it builds the page.

![The Excalidraw example: four layers, from the apps down to geometry, with the services the app talks to](examples/excalidraw/screenshot.jpg)

The map behind this picture and three more, for Poetry, Typst and SGLang, are in [`examples/`](examples/).

The same map can be drawn in a second style, **Atelier**: each layer a glass floor in a tower, its parts
standing on a ring, the wiring hung around the rims. Choose it with `repo3d build --style atelier`;
Neumorph, above, is the default.

![The Excalidraw example in the Atelier style: four glass floors in a tower, wired around their rims](examples/excalidraw/screenshot-atelier.jpg)

A map can carry its text in more than one language (`translations` in [`docs/schema.md`](docs/schema.md)).
The page then has a language switch, and opens in the reader's browser language when the map has it.

## Install and run

Python 3.9 or later; no dependencies.

    pip install -e .                       # then: repo3d --help
    PYTHONPATH=src python3 -m repo3d --help   # or run from source, in this directory

## Commands

Each prints one JSON object (`{ok, command, outputs, warnings, errors}`) and exits 0 (ok), 1 (a check
failed) or 2 (usage or I/O).

| Command | What it does | Example |
|---|---|---|
| `scan` | Facts about a tree: units, static links, runtime leads, coverage | `repo3d scan --root ../some-repo --out scan.json` |
| `derive` | Writes revision, stats, inferred roles and static edges into a map; `--suggest-layers` proposes layers | `repo3d derive --root ../some-repo repo_map.json` |
| `validate` | Schema, budgets and structure; with `--root`, checks every citation and the coverage | `repo3d validate --root ../some-repo repo_map.json` |
| `check` | `derive` and `validate` without writing; fails when the map has drifted from the code | `repo3d check --root ../some-repo repo_map.json` |
| `build` | Writes `<slug>.repo3d.html`, one self-contained page (`--card` adds a summary card, `--style atelier` picks the second look) | `repo3d build repo_map.json --out site/` |

## Pipeline

    repository ──scan──▶ scan.json                facts, never meaning
                             │
                             ▼  read by you or an agent, who writes
                       repo_map.json              layers, parts, cited links, tours
                             │
                 derive ─────┤                    + revision, stats, static edges
          validate --root ───┤                    errors to fix, lints to read
                             │
                  build ─────▶ <slug>.repo3d.html  one offline file, three.js inlined

The workflow for writing a good map, with the common errors and how to fix them, is in
[`SKILL.md`](SKILL.md). The map format, budgets, error codes and `scan.json` are specified in
[`docs/schema.md`](docs/schema.md). The full specification of the tool is [`../PROMPT.md`](../PROMPT.md).

## Tests

    python3 -m pytest -q                                      # scanner, schema, derive, build, CLI
    node --test --test-concurrency=1 tests/e2e/*.test.cjs     # the built pages in headless Chromium
    R3_STYLE=atelier node --test --test-concurrency=1 tests/e2e/*.test.cjs   # the same, in Atelier

The second suite needs Node.js and the `playwright` package with a Chromium build. It draws every page
in one style, Neumorph unless `R3_STYLE` names another; tests of what only one style promises are
skipped in the others.

## Licence

MIT; see [`LICENSE`](LICENSE). The bundled three.js is MIT as well
([`src/repo3d/vendor/three/LICENSE`](src/repo3d/vendor/three/LICENSE)).
