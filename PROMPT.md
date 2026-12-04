# repo3d build prompt, v2 draft

> **Status.** Everything here is final except §8, the style pack. Four candidate styles are in
> `previews/`; the chosen one is folded into §8 when this prompt is consolidated into the skill.
> Appendix A lists what changed from v1 and why.

You are a staff engineer who is equally at home in developer tooling and real-time 3D (Three.js / WebGL).
Build **`repo3d`**: an open-source tool that turns *any* locally cloned repository into one
self-contained, offline HTML file: an interactive 3D explorer of that repository's architecture, with
guided onboarding tours.

It ships in two forms that share one codebase:

1. A **CLI** (`repo3d scan | derive | validate | build`) for people and CI.
2. An **agent skill** (`SKILL.md`, usable from Claude Code, Codex, Cursor or over MCP) in which a model
   writes what the architecture *means*, deterministic code computes what is *measurably there*, and a
   fixed template *draws* it.

## 0. What "any repository" has to mean

v1 of this prompt quietly assumed a web service: five fixed tiers (UI, tooling, core, pipelines,
storage) and six languages. A compiler, a firmware tree, an ML research repo, a Terraform monorepo or a
three-file library has no honest place in that picture. v2 replaces those assumptions with three rules:

- **Layers are authored, not hard-coded.** Each map names its own 1 to 6 layers, ordered from surface
  to foundation, in the repository's own vocabulary (§2.1).
- **Roles describe what a part is, never where it goes.** Eight roles cover the forms code takes in any
  domain (§2.2). A role picks a shape; a layer picks a position.
- **The scanner degrades, it never refuses.** Precise where it can be, approximate where it must be,
  and always explicit about which is which (§4).

Non-goals: a file browser, a call-graph tool, a live server, or anything that embeds source code. The
output shows 5 to 120 named parts, the links between them, and where to look in the real files.

## 1. Principles

1. **Three owners, one contract.** The scanner owns facts, the author (human or model) owns meaning,
   the template owns appearance. They meet only in `repo_map.json`. The map carries no positions,
   colours or sizes; the template contains nothing about any particular repository.
2. **Templates are fixed.** Two repositories built with the same style produce HTML that differs only
   in `<title>` and the embedded `REPO_MAP`. Never edit a template to make one repository look right;
   fix the map or fix the engine for everyone.
3. **No evidence, no claim.** Every authored link cites a file, a line and a literal string found
   there. `validate` checks all three against the working tree. A claim that cannot be cited is left
   out, not softened.
4. **Readable beats complete.** Hard budgets cap how much one scene may show. A map that exceeds them
   is rejected; the fix is to group, not to shrink the type.
5. **Offline and deterministic.** No network at build time or run time, no randomness, no timestamps.
   The same inputs produce byte-identical output.

## 2. The repository-agnostic model

### 2.1 Layers

A map declares `layers: [{id, label, hint}]`, 1 to 6 entries, ordered **surface → foundation**: the
first is what people or other systems touch, the last is what everything else stands on. Every
top-level part names one layer; children inherit it.

Presets the author starts from (rename freely; these are vocabulary, not schema):

| Archetype | Typical layers, surface → foundation |
|---|---|
| Service system (SaaS, microservices) | Experience · Services · Domain · Data |
| Application (desktop, mobile, game) | Screens · State and logic · Engine · Platform |
| Library or SDK | Public API · Core · Internals · Bindings |
| CLI tool | Commands · Core · Adapters |
| Language toolchain | Drivers · Front end · Middle end · Back end · Runtime |
| Data or ML | Experiments · Training · Data · Platform |
| Firmware | Application · Control · Middleware · Drivers · Platform |
| Infrastructure as code | Environments · Stacks · Modules · Providers |
| Framework or plugin host | Apps and examples · Extensions · Core · Runtime |
| Mixed monorepo | Products · Shared services · Shared libraries · Tooling |
| Docs or content | Site · Content · Build |

When nothing fits, `derive --suggest-layers` proposes a fallback from the static graph: condense
cycles, then layer by longest dependency path. It is a starting point for the author, never written
into the map automatically.

Dependencies normally point toward the foundation. `validate` reports links that point the other way
as `inversions`: a warning, not an error, because an inversion is often the most useful thing a
newcomer can learn about a codebase.

### 2.2 Roles

| Role | It is… | Examples across domains |
|---|---|---|
| `interface` | where a person or outside system enters | web or mobile app, CLI front end, public SDK facade, HTTP edge |
| `service` | a long-running process | API server, daemon, worker, language server, RTOS task |
| `library` | in-process logic others import | domain core, engine, estimator, parser, model zoo |
| `contract` | definitions two sides agree on | protobuf, OpenAPI, AST or IR types, message topics, config schema |
| `pipeline` | work that flows in stages | ETL, training loop, optimiser passes, build or codegen steps, cron |
| `storage` | state at rest | migrations, cache layer, checkpoint store, parameter flash |
| `tooling` | what developers and operators run | scripts, linters, link drivers, admin CLIs, test harnesses |
| `platform` | the substrate everything runs on | HAL, kernel port, IaC modules, deploy manifests, cluster launcher |

Roles are optional in the map; `derive` infers a default from paths and scan signals and marks it
`role_inferred: true` so the author reviews it. Tests and docs are not parts. They are statistics on
the part they cover, unless the repository *is* a test suite or a documentation site.

### 2.3 Scale

| Repository | Behaviour |
|---|---|
| Tiny (under ~30 source files) | 1 layer and 1 to 4 parts are valid. The scene degrades gracefully to a single floor. |
| Typical | 5 to 12 top-level parts, drill-down for anything large. |
| Huge monorepo | `scan --scope <dir>` maps one product; without it the scanner works per workspace package and never walks more than `--max-files` (default 60 000), saying so in `warnings`. |
| Not a git checkout | Bounded directory walk with a built-in ignore list; `revision` is `null`. |

Submodules, Git LFS pointers, vendored and generated code are detected, counted separately and kept
out of line counts.

## 3. Pipeline and CLI

```text
repo ──scan──▶ scan.json ──(author reads code, follows leads)──▶ repo_map.json
                                                                      │
                          derive ── fills stats, revision, weighted static links (idempotent)
                          validate ── schema, budgets, grounding against the working tree
                          build ── one offline <slug>.repo3d.html (+ optional <slug>.card.html)
```

- Python 3.11+, standard library only, so `uvx repo3d` and `pip install repo3d` need no compiler.
  MIT or Apache-2.0.
- Each subcommand prints exactly one JSON object to stdout (`{ok, command, outputs, warnings, errors}`)
  and uses exit codes 0 (ok), 1 (validation failed), 2 (usage or I/O). Human-readable progress goes to
  stderr. Agents parse stdout; people read stderr.
- `repo3d check --root <repo> repo_map.json` is `derive` + `validate` without writing: the CI command
  that fails when the map has drifted from the code.

Layout:

```text
repo3d/
├── pyproject.toml  README.md  LICENSE
├── SKILL.md                      # agent workflow (§10)
├── docs/schema.md                # normative schema, budgets, error codes
├── src/repo3d/
│   ├── cli.py  scan.py  extractors.py  schema.py  derive.py  build.py  audit.py
│   ├── vendor/three/             # pinned bundle + LICENSE + SHA-256
│   └── templates/studio.html  card.html
└── tests/
    ├── fixtures/repos/           # tiny real trees, one per archetype in §2.1
    ├── fixtures/maps/            # sample.json, stress.json, minimal.json, hostile.json
    ├── test_scan.py  test_schema.py  test_derive.py  test_build.py
    └── e2e/test_studio.py        # Playwright
```

## 4. Stage 1: `repo3d scan`

`scan --root <dir> --out scan.json [--scope <subdir>] [--files-from <list>] [--max-files N]`

**Discovery.** Prefer `git ls-files` (honours `.gitignore`; record `git rev-parse --short HEAD`).
Otherwise walk, skipping `.git`, `node_modules`, `dist`, `build`, `target`, `.venv`, `__pycache__`,
`vendor`, `Pods`, `.gradle`, `.terraform` and anything a root `.gitignore` names. Classify every file
as `source`, `test`, `generated`, `vendored`, `config`, `docs`, `asset` or `data` from path patterns
and first-line markers (`Code generated`, `@generated`, minified bundles, lockfiles).

**Units and static links, in three tiers.** Use the best tier available per unit and record which one
was used.

1. *Manifests (precise).* Workspace and build files define units and their declared dependencies:
   npm, pnpm, yarn, Nx and Turborepo workspaces; Cargo workspaces; `go.work` and `go.mod`;
   `pyproject.toml` and `setup.cfg`; Maven and Gradle modules; `.sln` and `.csproj`; `Package.swift`;
   `pubspec.yaml`; Mix umbrellas; `composer.json`; gemspecs; CMake targets; Bazel and Buck `BUILD`
   files; Terraform module `source`; Helm charts; `docker-compose` services and `depends_on`.
2. *Imports (good).* A table-driven extractor: one row per language giving file extensions, import
   patterns and a resolver from import string to repo path. Ship rows for Python, JavaScript and
   TypeScript (including `tsconfig` paths), Go, Rust, C, C++ and Objective-C, Java, Kotlin, Scala,
   C#, Swift, Ruby, PHP, Dart, Elixir, Lua, Zig and shell `source`. Adding a language is one row plus
   one fixture; the engine does not change. Also read cross-file references in non-code formats:
   protobuf `import`, OpenAPI `$ref`, SQL and dbt `ref()`, GitHub Actions `uses`, Kubernetes and
   Compose image and service names.
3. *Co-change (hint only).* For files no extractor understands, read a bounded window of
   `git log --name-only` and report pairs of units that change together. These are leads for the
   author. They are never emitted as links.

Separate production references from test-only references throughout.

**Signals for the author.** These exist because static analysis misses the links that matter most.

- `units[]`: path, file counts by class, languages, tier used, `entry_candidates` (`main` functions,
  server bootstraps, CLI definitions, UI roots, task and cron registrations, reset handlers,
  `Dockerfile` `CMD`, package `bin` and `scripts`).
- `isolated_units[]`: units with no static coupling to any sibling. Almost always a runtime link
  (HTTP, RPC, a queue, a shared table, a subprocess, FFI) that the author must go and find.
- `runtime_leads[]`: `{path, line, kind, text}` hits from a pattern table (HTTP clients and route
  registrations, gRPC stubs, queue publish and subscribe, SQL table names, env-var URLs, `exec` and
  `spawn`, `dlopen` and JNI). Leads, not conclusions.
- `external_deps[]`: the heaviest third-party dependencies, for context.
- `coverage`: per language, files seen and tier used, plus the share of source files no extractor
  understood. The author reads this before trusting any absence of links.
- `warnings[]`: truncation, unparseable manifests, submodules not checked out.

`scan.json` is bounded (1 MiB); when it truncates it says what it dropped.

## 5. Stage 2: `repo_map.json` schema v2

Strict: unknown keys are errors, with the key path in the message.

```jsonc
{
  "schema_version": 2,
  "repo": { "name": "", "root": ".", "archetype": "", "tagline": "", "purpose": "", "lang": "en",
            "unmapped": [{ "path": "third_party/", "why": "vendored" }] },
  "layers": [{ "id": "", "label": "", "hint": "" }],
  "nodes": [{
    "id": "", "label": "", "role": "service", "layer": "<layer id, top level only>",
    "summary": "", "responsibilities": [""], "paths": ["dir/"],
    "entry_points": [{ "path": "", "line": 1, "match": "", "label": "" }],
    "key_files": [{ "path": "", "why": "" }],
    "children": [ /* same shape, no `layer`; depth ≤ 3 */ ]
  }],
  "externals": [{ "id": "", "label": "", "role": "", "summary": "", "location": "" }],
  "edges": [{ "from": "", "to": "", "kind": "call | data", "label": "",
              "evidence": { "path": "", "line": 1, "match": "", "note": "" } }],
  "tours": [{ "title": "", "steps": [{ "title": "", "body": "", "focus": ["<id>"] }] }]
}
```

**Ownership.** The author writes everything above. `derive` writes, idempotently and in place:
`repo.revision`, `repo.stats`, every `node.stats` (files, lines, languages, test files, rolled up by
longest path-prefix ownership), `role_inferred`, and `kind: "static"` edges with an integer `weight`
and no label or evidence. Authors never write static edges; `derive` never touches authored ones.
Running `derive` twice changes nothing.

**Budgets** (errors when exceeded):

| Thing | Limit |
|---|---|
| layers | 1 to 6 |
| top-level nodes | 1 to 12 |
| children per node | 0, or 2 to 12 |
| depth · total nodes | 3 · 120 |
| externals · authored edges | 0 to 8 · 60 |
| tours · steps per tour · focus per step | 1 to 3 · 2 to 10 · 1 to 4 |
| `label` · `edge.label` | 24 · 40 display columns (wide CJK glyphs count 2) |
| `tagline` · `summary` · `purpose` · step `body` | 120 · 200 · 400 · 320 characters |
| serialized map | 256 KiB |

**Grounding** (`validate --root <repo>`):

- Every cited path exists inside the root after resolving symlinks; `line` is within the file.
- `match` is a literal string of 3 or more characters that occurs within two lines of `line`. This is
  what turns a citation from plausible into checked; line-in-range alone is not enough.
- Every `paths[]` entry exists and owns at least one file. Child paths nest strictly inside their
  parent's.
- At least 90 % of `source` files are owned by some node or listed under `repo.unmapped` with a
  reason. A map may leave things out; it may not do so silently.

**Structure:** ids unique across nodes and externals; no self links; no link between a node and its
own ancestor; no duplicate `(from, to, kind)`; every external has at least one link; every layer has
at least one node; every tour focus id exists.

**Lints** (warnings): inversions; a part with no links at all; one part owning more than half the
files with no children; labels such as `utils`, `common`, `misc`, `shared`; a tour that never visits
an entry point.

Errors are machine-readable: `{code, path, message, hint}`. The hint says what to do next, because the
reader is usually an agent in a fix loop.

## 6. Stage 3: `repo3d build`

- Inline the map as JSON inside a `<script type="application/json">` block, escaping `<`, `>`, `&`,
  U+2028 and U+2029, so no string in a map can leave its container.
- **Runtime lock.** The output carries
  `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:">`.
  The browser, not a string search, guarantees the page cannot reach the network.
- **Source audit**, on first-party template code only: fail on URLs other than the SVG and XHTML
  namespaces, protocol-relative URLs, `@import`, `fetch(`, `XMLHttpRequest`, `WebSocket`,
  `EventSource`, `sendBeacon`, `<iframe>`, `<object>`, `<embed>`, `<base>`, `eval`, `new Function`,
  `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write` and `Math.random`. All DOM and SVG
  is built with `createElement`, `createElementNS` and `textContent`.
- **Vendor code is pinned, not audited.** Three.js legitimately contains strings the audit bans.
  Vendor one tree-shaken IIFE bundle (core, `OrbitControls`, fat lines), record its SHA-256, verify it
  on every build, ship its licence.
- Deterministic: sorted keys, no timestamps, no absolute paths, no host names. Two builds of the same
  inputs are byte-identical. Output under 2.5 MiB.
- Never embed source code. Paths, line numbers and the short `match` strings are the only things that
  leave the repository. Redact any `match` or note that looks like a credential (high-entropy token,
  `KEY=` / `SECRET=` assignments) and fail validation with a clear message.

## 7. Stage 4: the studio (style-independent requirements)

Everything in this section holds for every style pack. Constants live in one `TUNING` table in the
template; this prompt states the guarantees, and the tests in §9 hold the numbers.

### 7.1 Grounded layout

- Deterministic: positions are a pure function of the map. No force simulation left running, no random
  seeds.
- **Parts are authored foot-at-origin.** Each role's solid is modelled with its base centre at the
  local origin and its height measured from its geometry at build time. Seating a part on a layer is
  then one assignment, with no per-role offset table to drift out of date.
- Every top-level part and every external stands on its layer's surface: never floating, never sunk.
  Externals stand at the boundary of the layer they serve, visibly outside it.
- Each layer leaves headroom for its tallest part plus any marker above it; nothing touches the layer
  above.
- Each layer's surface encloses all of its parts with a margin. One function gives a layer's extent to
  the 3D scene, the 2D plan, the captions and the QA hooks.
- Part size encodes one thing: `sqrt(files / largest sibling)`, clamped to a narrow range so the
  smallest part is still legible.
- A single-layer map is valid and looks intentional, not like a tower with one floor.

### 7.2 Links

- Three kinds, told apart by line style as well as colour (solid, dashed, thin), so the scene survives
  colour-blindness and greyscale printing.
- A link never passes through a part. Links on one layer rise over its surface; links between layers
  either route outside the layers or cross at a drawn penetration mark, and say which the style uses.
- Opposite links between the same two parts get separate lanes. Static links are capped to the
  heaviest N with a "show all" toggle.
- Direction is always visible without motion (an arrowhead). Flow beads on call and data links are an
  enhancement: pausable, and replaced by nothing when `prefers-reduced-motion` or `?motion=0`.

### 7.3 Drill-down

- A part with children shows that it can be opened. Opening it (double-click, Enter, or the inspector
  button) reveals its children in place inside a container, re-routes links across the boundary and
  fades what is in the way.
- Four always-available ways out: a scope bar with breadcrumbs, a back button at the top of the
  inspector, a back control next to the opened container, and Esc or double-click on empty space.

### 7.4 Labels that do not flicker

- While the camera moves, every label keeps its slot and its shape and simply tracks its anchor. Zero
  slot changes, shape changes or collapses during motion.
- When motion stops, overlaps are solved once, with hysteresis: a label that still fits stays where it
  was. Displaced labels get a leader line.
- Labels fade out continuously with distance; layer captions never do. At far zoom, hovering a part
  (with a generous hit area when it is only a few pixels wide) shows its label at readable size.
- Hovering a label never moves any other label.
- Label size follows the scene, not the screen. A label is full size when an average part is drawn at
  the width the style was designed for; it shrinks in proportion as the view pulls back, down to a floor
  of 70% (about 8 px), and grows to at most 120% close up. Size moves in 5% steps so text never shimmers.
  At the floor, a label that no longer fits on or just above its part is dropped by priority (selected,
  hovered, tour focus, entry point, weight) rather than pushed aside. Layer captions shrink to 80% at most
  and lose their hint line. Scrolling over a label zooms the scene like scrolling anywhere else.

### 7.5 Camera and tours

- Every programmatic camera change goes through one function that counts its calls.
- Starting a tour, changing step and leaving a tour light up parts and links and open containers as
  needed. They never move the camera. Only an explicit "Frame this step" control does. Any user input
  cancels a camera glide at once, without a snap.
- When nothing is animating, the page schedules no animation frames.
- Light and dark themes follow `prefers-color-scheme`, a URL parameter and a toggle, and switch
  without rebuilding the scene.

### 7.6 Inspector, search, keyboard, URL

- Inspector (side panel; bottom sheet under 880 px wide). Overview: purpose, language bar, layers,
  entry points, tours. The current tour step is shown at the top of the inspector, never as a card over
  the scene. Part: role, layer, summary, responsibilities, children, entry points and key
  files with copy buttons, links in and out, trace upstream or downstream. Link: label, evidence as
  `path:line` with the matched text.
- Search (`/`) over part names, paths and entry points. Link filters by kind. Keys: arrows to move
  between parts, Enter to open, Esc to go back, `R` reset view, `T` top view, `F` frame selection,
  `P` pause flow, `I` toggle inspector, `?` help.
- State round-trips through the URL (`theme`, `motion`, `webgl`, `az`, `el`, `open`, `select`,
  `tour`, `panel`), which is also how tests drive the page.

### 7.7 Fallback and accessibility

- Without WebGL (or with `?webgl=0`, or `build --no-three`), an SVG plan view takes over. It shares the
  layout, state machine, labels, inspector, search and tours with the 3D view; only the renderer
  differs.
- The map is also present as a real DOM outline (layers, parts, children, links) that screen readers
  and keyboard users can traverse; selecting there selects in the scene.
- Text contrast is at least 4.5:1 in both themes. Nothing is conveyed by colour alone. Focus is always
  visible.
- Labels may be in any script. Use system font stacks only; never fetch a font.

### 7.8 Performance

On the stress fixture (every budget at its maximum): first frame within 1 s on a mid-range laptop,
no more than 300 draw calls (merge or instance static geometry), device pixel ratio capped at 2, and
orbiting stays at display refresh rate on integrated graphics.

### 7.9 The card

`<slug>.card.html` is a small, responsive, static SVG summary for READMEs and docs: layers, parts,
heaviest links, counts, top entry points. No Three.js, under 150 KiB, same offline rules.

## 8. Style pack (pending selection)

A style pack is the only place appearance lives: colour tokens for both themes, typography, the solid
for each of the eight roles, how a layer is drawn, how links are drawn, the external-system treatment,
the selection and entry-point marks. It may also choose the spatial arrangement of layers, as long as
§7 holds. It contains no repository-specific logic.

Candidates in `previews/` (all four render the same four sample maps):

| Style | Arrangement | Character |
|---|---|---|
| Atelier | tower of glass floor discs | architect's maquette: ceramic solids, drafted ink edges |
| Blueprint | one drafting sheet, layers as bands | technical drawing: hidden-line solids, orthogonal routes |
| Diorama | stepped terraces | clay miniature: soft shadows, toy-like forms |
| Orrery | concentric rings, foundation at the centre | engraved brass instrument |

After selection this section becomes the normative spec for the chosen pack (tokens, per-role solids,
layer and link geometry), and the others are removed or kept as optional packs behind `build --style`.

## 9. QA contract and acceptance

The page exposes a frozen, read-only `window.__r3d`. Calling it never changes state.

- `seating()`: per top-level part and external `{id, layer, surfaceY, footY, topY, ceilingY, gap,
  headroom, enclosed, isExternal, ok}`.
- `links()`: per link `{id, kind, lane, clearsParts, crossings[]}`.
- `labelMetrics()`: `{zoomRatio, visible, faded, collapsed, captionsVisible, moveFrames,
  slotChangesDuringMove, shapeChangesDuringMove, collapsesDuringMove, items[]}`.
- `state()`, `cameraState()`, `cameraWrites()`, `counters()` (`sceneBuilds`, `framesWhileIdle`,
  `drawCalls`), `outline()`.

**Python suite (pytest).**

- Scanner: one fixture repository per archetype in §2.1; correct units, tier selection, imports, test
  separation, entry candidates, isolated units, coverage figures; non-git fallback; `--scope`;
  truncation warnings.
- Schema: unknown keys, every budget, every structural rule, grounding (missing path, line out of
  range, `match` not found, unowned source files), lints, error objects with hints.
- Derive: idempotent; never alters authored fields; stable ordering.
- Build: byte-identical rebuilds; hostile strings (`</script>`, `<!--`, U+2028) round-trip as text;
  audit rejects each banned construct; vendor hash mismatch fails; CSP present.

**Browser suite (Playwright)** on `sample`, `stress`, `minimal` (one layer, one part) and one fixture
per archetype, in both themes, with WebGL and with the SVG fallback:

- Seating: every part `ok`; headroom positive; all parts enclosed; externals outside.
- Links: none intersects a part; same-layer links stay above the surface; opposite pairs have distinct
  lanes.
- Motion: a real mouse orbit and wheel zoom produce `moveFrames > 0` and zero slot, shape and collapse
  changes.
- Distance: zoomed far out, no resting part labels, all layer captions visible, hover reveals a label
  at readable scale.
- Hover: hovering each visible label moves no other label.
- Drill-down: each of the four exits returns to the parent scope; state and URL agree afterwards.
- Tours: start, next, previous, jump and exit change `cameraWrites()` by zero; "Frame this step"
  changes it by one; user input during a glide cancels it.
- Idle: with flow paused or `motion=0`, `framesWhileIdle` stays at zero for two seconds.
- Theme: toggling leaves `sceneBuilds` at one.
- Keyboard: every action in §7.6 is reachable without a pointer; focus order follows the outline.
- Fallback: the same selection, drill-down, search and tour tests pass with `webgl=0`.
- Offline: the page makes zero network requests (assert in the test harness) and logs no console
  errors.
- Screenshots of each fixture in each theme are saved as review artefacts, not pixel-compared.

## 10. The agent skill

`SKILL.md` front matter: name `repo3d`; description: "Map a repository's architecture into an
interactive offline 3D explorer with guided tours. Use when asked to visualize, map, diagram or
explain how a codebase fits together, or to produce onboarding material for a repository."

The body is a workflow the agent follows on any repository:

1. **Orient.** Read the README, top-level manifests and directory listing. Run `repo3d scan`. Read
   `coverage` and `warnings` before anything else: they say how far the static picture can be trusted.
2. **Choose the frame.** Pick the archetype and name 1 to 6 layers in the project's own words. If
   unsure, look at `derive --suggest-layers`.
3. **Name the parts.** 5 to 12 top-level parts in domain language (what a maintainer would say at a
   whiteboard), each owning real paths. Split anything over about a third of the repository into
   children. Declare what is deliberately left out under `repo.unmapped`.
4. **Find the links that static analysis missed.** Work through `isolated_units` and `runtime_leads`.
   For each candidate link, open the file, confirm it, and record `path`, `line` and `match`. If it
   cannot be confirmed, leave it out.
5. **Place the outside world.** Up to 8 externals: only systems the code actually talks to, each with
   an evidenced link.
6. **Write tours.** One is required: the main path through the system (a request, a build, a training
   run, a control loop). Useful second and third: "where to make your first change" and "how it
   ships". Each step is two or three sentences and lights up 1 to 4 parts.
7. **Close the loop.** `derive`, then `validate --root`. Fix every error by correcting the claim or
   removing it; never by deleting evidence or loosening text to get past a check. Stop after five
   rounds and report what remains.
8. **Build and review.** `build`, open the file if a browser is available, and check: does the first
   screen tell a newcomer what this repository is; is any part a junk drawer; does the tour match what
   the code does.
9. **Hand over.** Give the output path, the three most uncertain claims, the lints left standing and
   the coverage figure. Write authored text in the user's language; set `repo.lang`.

When a `repo_map.json` already exists, update it: keep ids stable, run `check` to find what drifted,
and change only what the code changed.

## 11. Order of work

Build in this order; do not start a milestone while the previous one has failing tests.

1. Schema document, fixture maps (including one per archetype), validator.
2. Scanner tiers 1 and 2 with fixture repositories; signals; coverage.
3. Derive, build, audit, vendor pinning, CSP.
4. Studio core: layout, parts, links, inspector, themes, with `seating()` and `links()` hooks.
5. Label engine, distance fading, camera ownership, tours.
6. Drill-down, search, filters, keyboard, URL state, SVG fallback, DOM outline.
7. Full browser suite on every fixture; stress and minimal cases; performance budget.
8. Card template, `SKILL.md`, README with screenshots from the fixtures.

Done means: both suites green, the tool run end to end on three unrelated public repositories of
different archetypes, and each result reviewed against step 8 of §10.

---

## Appendix A. What changed from v1

| v1 | v2 | Why |
|---|---|---|
| Five fixed tiers keyed to six roles | Authored layers (1 to 6) plus eight position-free roles, with archetype presets | The fixed tiers only describe web services |
| Six language families | Three extraction tiers, a table-driven extractor, co-change hints, a `coverage` report | No repository should produce an empty or silently partial graph |
| Citation valid if the line number is in range | Citation must include a literal `match` found near that line; 90 % of source files must be owned or declared unmapped | A line number alone does not prevent invented evidence or quietly ignored code |
| String-search audit over all template text | CSP in the output, audit on first-party code, vendor bundle pinned by hash | Three.js contains banned strings; a browser-enforced policy is the real guarantee |
| Geometry constants in the prompt (`FLOOR_PAD = 0.04`, fade ratios…) | Guarantees in the prompt, numbers in one tuning table, thresholds in tests | The constants were one style's implementation leaking into the spec |
| `FOOT_DEPTH[role]` offset table | Solids authored with the foot at the origin | Removes a whole class of floating and sinking bugs |
| Glass discs, portal domes and sculptures mixed into engine rules | Engine invariants (§7) separate from the style pack (§8) | Lets the look change without touching layout, labels or tests |
| Links told apart by colour | Line style as well as colour; arrowheads always present | Colour-blind and print safe; direction readable with motion off |
| Tool described, authoring not | A nine-step agent workflow with a bounded fix loop and a hand-over report | Authoring the map is where quality is won or lost |
| No drift story | `repo3d check` for CI | A map that is not re-verified goes stale |
| Accessibility limited to reduced motion | DOM outline, full keyboard path, contrast floor, any-script labels | The explorer should be usable without a mouse or without WebGL |
| Acceptance list cut off mid-sentence | Completed, with fallback, idle, offline and per-archetype cases | |
| One monolithic instruction | Eight ordered milestones with a definition of done | An agent can build and verify it in stages |
