# repo3d build prompt, v2

> **Status: final.** The look is chosen: **Neumorph**, a stack of soft trays wired with shared rails and
> risers. §8 is its specification and `previews/` holds the reference implementation. Appendix A lists
> what changed from v1 and why; Appendix B records the design decisions behind §8.

**Contents.** §0 what "any repository" means · §1 principles · §2 the model: layers, roles, scale ·
§3 pipeline and CLI · §4 `scan` · §5 `repo_map.json` schema, budgets, grounding · §6 `build` ·
§7 the studio: layout, links, drill-down, labels, camera and tours, inspector, fallback, performance,
card · §8 the style: character, tokens, light, the stack, parts, wiring, focus, chrome, open parts and
the flat view, reference implementation · §9 QA contract and acceptance · §10 the agent skill ·
§11 order of work · Appendix A changes from v1 · Appendix B decisions behind the style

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
2. **Templates are fixed.** Two repositories produce HTML that differs only in `<title>` and the
   embedded `REPO_MAP`. Never edit a template to make one repository look right;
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

When nothing fits, `derive --suggest-layers` proposes a fallback from the static graph: break cycles
by setting aside their lightest links (and report what was set aside), then layer by longest
dependency path. Real code is full of cycles; condensing them alone collapses everything into one layer. It is a starting point for the author, never written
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
│   └── templates/                # shell.html, engine.js, style.js (the only file that knows the look),
│                                 # studio.css, card.html
└── tests/
    ├── fixtures/repos/           # tiny real trees, one per archetype in §2.1
    ├── fixtures/maps/            # sample.json, stress.json (every budget at its maximum, links
    │                             # spread over every pair of layers), minimal.json, hostile.json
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
- Every `paths[]` entry exists and owns at least one file. A child's paths lie strictly inside its
  parent's, except that a child may own one of a multi-path parent's paths whole.
- At least 90 % of `source` files are owned by some node or listed under `repo.unmapped` with a
  reason. A map may leave things out; it may not do so silently.

**Structure:** ids unique across nodes and externals; no self links; no link between a node and its
own ancestor; no duplicate `(from, to, kind)`; every external has at least one link; every layer has
at least one node; every tour focus id exists.

**Lints** (warnings): inversions; a part with no links at all; one part owning more than half the
files with no children; labels such as `utils`, `common`, `misc`, `shared`; a tour that never visits
an entry point; a layer with more than six top-level parts (it is drawn on two shelves, §8.4, and usually
wants to be two layers).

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

Everything in this section holds whatever the style. Constants live in one `TUNING` table in the
template; this prompt states the guarantees, and the tests in §9 hold the numbers.

### 7.1 Grounded layout

- Deterministic: positions are a pure function of the map. No force simulation left running, no random
  seeds.
- **Parts are authored foot-at-origin.** Each role's solid is modelled with its base centre at the
  local origin and its height measured from its geometry at build time. Seating a part on a layer is
  then one assignment, with no per-role offset table to drift out of date.
- Every top-level part and every external stands on its layer's surface: never floating, never sunk.
  Externals stand at the boundary of the layer they serve, visibly outside it.
- Each layer leaves headroom for its tallest part, any marker above it and the wiring that hangs under
  the layer above; nothing touches the layer above.
- Each layer's surface encloses all of its parts with a margin. One function gives a layer's extent to
  the 3D scene, the flat view, the captions and the QA hooks.
- Part size encodes one thing: `sqrt(files / largest sibling)`, clamped to a narrow range so the
  smallest part is still legible.
- A single-layer map is valid and looks intentional, not like a tower with one floor.

### 7.2 Links

- Three kinds, told apart by line style as well as colour (solid for calls, beaded for data, thin for
  static dependencies), so the scene survives colour-blindness and greyscale printing.
- **Wiring grows with layers, not with links.** Links are not strung point to point. All links of one
  kind between the same two layers share one *bus*, and a part joins a bus once however many links it
  has there. Only neighbours on one layer with nothing standing between them are joined directly. The
  number of drawn runs is therefore bounded by the number of layer pairs and parts, and a repository
  with sixty links is as tidy as one with ten. Every run follows one of the scene's three axes.
- **A bus says how much; focus says who.** At rest a bus shows that two layers are linked, by which
  kind, how heavily (a run is as thick as the number of links it carries, up to a cap) and which parts
  take part. Which part talks to which is answered on focus: hovering or selecting a part or a link, or
  a tour step, lights the exact route of every link in focus from end to end and quiets the rest.
  Clicking a run that carries one link selects that link; clicking a run that carries several selects
  the bus, and the inspector lists its links.
- A link never passes through a part or a layer. Links on one layer run above its surface; links
  between layers leave the layer at its edge and route outside it.
- Direction is always visible without motion: an arrowhead where a link arrives at a part. Where
  several links arrive through one tap, one arrowhead stands for all of them. Opposite direct links
  between the same two parts get separate lanes.
- Static links are capped to the heaviest N with a "show all" toggle.
- Flow beads on call and data links travel the link's own route through the bus. They are an
  enhancement: pausable, and replaced by nothing when `prefers-reduced-motion` or `?motion=0`.

### 7.3 Drill-down

- While a part is closed, links to anything inside it are drawn to the part itself and merged per
  `(from, to, kind)`; the inspector lists the links behind a merged one.
- A part with children shows that it can be opened. Opening it (double-click, Enter, or the inspector
  button) reveals its children in place inside a container, re-routes links across the boundary and
  quiets what is in the way.
- Four always-available ways out: a scope bar with breadcrumbs, a back button at the top of the
  inspector, a back control next to the opened container, and Esc or double-click on empty space.

### 7.4 Labels that do not flicker

- While the camera moves, every label keeps its slot and its shape and simply tracks its anchor. Zero
  slot changes, shape changes or collapses during motion.
- When motion stops, overlaps are solved once, with hysteresis: a label that still fits stays where it
  was. Displaced labels get a leader line.
- Labels thin out with distance, by the rule below; a label that leaves fades, it never pops. Layer
  captions are never dropped. At far zoom, hovering a part (with a generous hit area when it is only a
  few pixels wide) shows its label at readable size.
- Hovering a label never moves any other label.
- Label size follows the scene, not the screen. A label is full size when an average part is drawn at
  the width the style was designed for; it shrinks in proportion as the view pulls back, down to a floor
  of 70% (about 8 px), and grows to at most 120% close up. Size moves in 5% steps so text never shimmers.
  At the fitted view every top-level part and outside system is named: a label that does not fit on or
  just above its part moves to another free slot with a leader line, and may ask one lower-priority
  label to move. Only once the view is pulled back past the fitted view does a label that no longer
  fits get dropped, by priority (selected, hovered, tour focus, entry point, weight), rather than pushed
  aside. Layer captions shrink to 80% at most
  and lose their hint line. Scrolling over a label zooms the scene like scrolling anywhere else.

### 7.5 Camera and tours

- The style declares the camera: its projection, its default view and one second view. Every
  programmatic camera change goes through one function that counts its calls.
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
  `path:line` with the matched text. Bus: the two layers, the kind, and its links as a list to pick from.
- Search (`/`) over part names, paths and entry points. Link filters by kind. Keys: arrows to move
  between parts, Enter to open, Esc to go back, `R` reset view, `T` the style's second view, `F` frame selection,
  `P` pause flow, `I` toggle inspector, `?` help.
- State round-trips through the URL (`theme`, `motion`, `webgl`, `az`, `el`, `open`, `select`,
  `tour`, `panel`), which is also how tests drive the page.

### 7.7 Fallback and accessibility

- Without WebGL (or with `?webgl=0`, or `build --no-three`), a flat SVG view takes over, in the
  projection the style names (§8.9). It shares the layout, the wiring plan, the state machine, labels,
  inspector, search and tours with the 3D view; only the renderer differs.
- The map is also present as a real DOM outline (layers, parts, children, links) that screen readers
  and keyboard users can traverse; selecting there selects in the scene.
- Text contrast is at least 4.5:1 in both themes, and call and data wiring at least 3:1 against what is
  behind it. Nothing is conveyed by colour alone. Focus is always visible.
- Labels may be in any script. Use system font stacks only; never fetch a font.

### 7.8 Performance

On the stress fixture (every budget at its maximum): first frame within 1 s on a mid-range laptop,
no more than 300 draw calls (merge each part's solids, and wiring, wherever materials allow), device
pixel ratio capped at 2, and
orbiting stays at display refresh rate on integrated graphics.

### 7.9 The card

`<slug>.card.html` is a small, responsive, static SVG summary for READMEs and docs: layers, parts,
buses, counts, top entry points, drawn as the flat view of §8.9. No Three.js, under 150 KiB, same offline rules.

## 8. The style: Neumorph, a stack of trays

The style is the only place appearance lives: tokens for both themes, typography, the solid for each
role, how a layer is drawn, where wiring runs, the marks for selection and entry points, and the
arrangement of layers in space. The one exception is the card, which must be complete in itself and so
carries its own copy of the tokens and role glyphs; a test keeps the two copies equal. It contains nothing about any particular repository, and §7 does not
depend on it. repo3d ships this one style; there is no `--style` flag.

The numbers below are the reference implementation's values and the starting contents of the `TUNING`
table. Lengths are in scene units; the distance between two neighbouring parts is 2.35 units. The
guarantees are in §7 and §9: if a number has to move to keep a guarantee, move the number.

### 8.1 Character

Everything is moulded from one material in one colour. The page, the panels, the trays and the parts
are the same surface, and shape is read from a highlight on the side facing the light and a soft shadow
on the other. Five rules keep the style from drifting:

1. **One material.** No part, layer or panel has a colour of its own. Roles differ by form.
2. **One accent.** A single blue marks what a part is (one accent piece on each control) and what is in
   focus (wiring, labels, the selection outline).
3. **One signal.** A single warm orange means "start here" (entry points) and nothing else.
4. **Raised or pressed.** In the chrome, raised means it can be pressed; pressed means it is on, it is
   selected, or it is a trough holding a value. There are no borders and no filled buttons.
5. **Focus by accent, not by fading.** A part that is out of focus stays solid and loses its accent,
   like a disabled control. Only wiring thins out.

### 8.2 Tokens

| Token | Light | Dark | Used for |
|---|---|---|---|
| base | `#e4e8ee` | `#2b2e35` | page, panels, trays, parts, labels: one surface |
| ink | `#39445d` | `#e1e6ef` | text (7.9:1 and 10.9:1 on base) |
| ink 2 | `#5a667e` | `#a0a9bb` | secondary text, layer captions (4.7:1 and 5.8:1) |
| accent in the chrome | `#3257c7` | `#8fb0ff` | accent text and controls that are on (5.1:1 and 6.4:1) |
| accent in the scene | `#3b63d9` | `#7da2ff` | accent pieces, wiring in focus, flow beads, selection outline |
| mute | `#a7b0c2` | `#59606f` | accent pieces out of focus; the controls of outside systems |
| wire | `#77849e` | `#7c869a` | call and data wiring at rest (3.1:1 and 3.7:1) |
| static | `#a3adc0` | `#555d6c` | static wiring at rest |
| signal | `#f0824f` | `#ff9a6b` | entry-point indicator, emissive at 0.35 and 0.6 |
| shadow | `#c3c8d1` | `#1c1e23` | the dark side of every chrome shadow |
| highlight | `#ffffff` | `#3a3e47` | the light side of every chrome shadow |

Two tokens sit below 3:1 on purpose and are never the only carrier of what they mean. Static wiring
(1.8:1 and 2.1:1) is background information: it turns accent in focus and every static link is listed
in the inspector and the outline. The signal in the light theme (2.1:1) is always a shape as well: a
domed indicator on the part's base, a dot in its label, and the words "Entry point" in the inspector
and the outline.

Chrome shadows, offset toward the lower right because the light is at the upper left:

| Name | Value |
|---|---|
| raised | `6px 6px 14px shadow, -6px -6px 14px highlight` |
| raised, small | `3px 3px 7px shadow, -3px -3px 7px highlight` |
| pressed | `inset 3px 3px 6px shadow, inset -3px -3px 6px highlight` |
| pressed, small | `inset 2px 2px 4px shadow, inset -2px -2px 4px highlight` |

Type: `ui-rounded, "SF Pro Rounded", "Hiragino Maru Gothic ProN", "Arial Rounded MT Bold", "Segoe UI",
system-ui, sans-serif`. Weight 600 for controls and labels, 700 for captions, 800 for headings. Paths
and line numbers use the system monospace stack. Corner radii: 26 px panels, 16 to 20 px cards, 14 px
buttons, full pills for labels and chips.

### 8.3 Light and material

- Every solid is a matte (Lambert) surface in the base colour. No textures, no gloss, no outlines.
- Three lights: an ambient, a key at 48° elevation and a rim at 15° elevation. Both directional lights
  come from the same compass direction, 45° to the left of the default line of sight on the far side
  of the scene, which reads as the upper left of the screen.
- Intensities are calibrated so that `ambient + key × sin 48° + rim × sin 15° = 1`: a flat top renders
  as exactly the base colour, so the page and every tray are one surface. Light theme 0.68, 0.26, 0.50;
  dark theme 0.56, 0.32, 0.80.
- No cast shadows: one tray would darken the next. The two shadows of a raised shape are painted on
  the tray under each part instead: a dark blur offset 0.12 away from the light and a light blur offset
  0.12 toward it, both 0.3 wide (light theme `#9aa4b6` at 80 % and `#ffffff`; dark theme `#121418` at
  85 % and `#434852` at 90 %).

### 8.4 Arrangement: the stack

- **One tray per layer**, stacked surface at the top, foundation at the bottom. A tray is a slab 0.22
  thick and 2.7 deep with corners rounded at 0.62, and a rim 0.26 wide standing 0.12 above the floor
  the parts stand on. Every tray has the same width: inside the rim, the floor reaches 1.1 beyond the
  outermost part centres of the widest row, and is never narrower than a row of five parts nor than
  0.7 times the stack's height, so that a map of many thin layers reads across the page rather than as
  a column and still gives its risers room.
- **Camera.** Orthographic, so trays stay parallel and equal in size. Default view: azimuth −30°,
  elevation 30°. Elevation is limited to 2° to 70°. The second view (`T`) is the front elevation at
  10°, in which trays read as shelves and risers as plumb lines. The view is fitted to the silhouette
  of the stack, its captions and its labels, not to a box around it, with a 3 % margin.
- **Rows.** Parts stand in one row along each tray, 2.35 apart, 0.14 behind the tray's centre line so
  wiring has room in front. A row shorter than the tray spreads out, up to 2.6 apart, so parts, labels
  and risers do not bunch in the middle. The order within a row is chosen to keep wiring short: six alternating
  sweeps down and up the stack, each ordering a row by the mean position of what its parts link to on
  other trays (ties keep the authored order), then sliding the row toward that mean as far as the tray
  allows. The result is a pure function of the map.
- **Shelves.** A row seats at most six parts. A layer with seven to twelve is drawn on two shelves:
  two trays, the parts with more links toward the surface on the upper one, one caption bracketing
  both. Wiring treats each shelf as a tray.
- **Spacing.** Trays are spaced so that, from the default view, the rails under one tray clear the
  parts on the next: `gap = depth × tan(elevation) + 2.05 + 0.15 × rails`, where `rails` is the largest
  number of rails under any tray.
- **Captions** sit at each tray's front left corner, right-aligned: the layer name in capitals with
  0.08 em tracking, its hint beneath.
- A single layer is one tray. It needs no special case.

### 8.5 Parts

A part is a control standing on its own raised base, like a key on a console.

- **Base.** A rounded slab 0.23 high, 0.14 wider than the control's footprint on every side, with its
  painted shadows (§8.3) on the tray beneath. A part with an entry point has 0.26 more room at the
  left for its indicator.
- **Size.** `scale = (0.74 + 0.46 × sqrt(files / largest part's files)) × 1.28`.
- **Controls.** Each is authored with its foot at the origin, fits a footprint of about 1.0 by 0.8
  and stands 0.3 to 0.9 high before scaling, with every edge rounded. The body is base colour; one
  piece carries the accent.

| Role | Control | Accent piece |
|---|---|---|
| `interface` | a screen tilted back on a short stalk and a round foot | the face of the screen |
| `service` | a dial: a low cylinder with a centre boss | a ring on its top |
| `library` | three slabs stacked, each turned a little | a strip on the top slab |
| `contract` | a seal: a square plate stood on its corner over a small puck | a smaller diamond on its face |
| `pipeline` | a pill lying across two cradles | a band around its middle |
| `storage` | three discs stacked | a disc inlaid in the top |
| `tooling` | a chunky key cap | a prompt, `>_`, on its face |
| `platform` | a two-step plinth | two slots in the upper step |

- **Entry point.** A small domed indicator in the signal colour, lit, at the front left corner of the
  base. The label carries a dot in the same colour.
- **Outside systems** stand on round bases floating beside the tray of the layer they serve, level
  with it and to its right: the first 1.25 beyond the rim, the rest 1.9 apart, the one whose partner
  stands furthest right nearest the tray. Their controls are drawn at 0.7 of full size and carry mute
  where a part carries accent. Their labels are a dashed outline with no
  shadow.
- **Can be opened.** A part with children carries a row of small pressed dots along the front of its
  base, one per child, up to six.

### 8.6 Wiring

This is the geometry behind §7.2. It is planned before anything is drawn, because the wiring decides
how far apart the trays must be.

1. **Direct links.** Both ends on the same tray and no part standing between them: one straight run
   from base to base along the row, 0.17 above the floor. A second link between the same two parts
   runs 0.22 nearer the front, a third 0.22 nearer the back.
2. **Buses.** Every other link joins the bus keyed by `(upper tray, lower tray, kind)`. Both ends may
   be on one tray with parts standing between them; that bus has a rail and no riser.
3. **Slots.** Sort buses by how many trays they span (fewest first), then by upper tray, then by kind
   (call, data, static). Each takes the lowest slot not taken by an earlier bus whose range of trays
   overlaps its own. A slot is a depth in front of the stack, `0.3 + 0.07 × slot` beyond the tray's
   front edge, so a riser passes in front of the rails it does not belong to and no two runs coincide.
4. **Rails.** A bus has one rail under each of its two trays, parallel to the row, at the bus's depth.
   Rails under one tray hang in slot order: `0.22 + 0.15 × rank` below the underside of the slab.
5. **Riser.** One vertical run joins a bus's two rails. It stands as near as it can to the lower median
   of the positions of all its taps (each link counted at both ends), which keeps the rails short, on a
   lattice that keeps risers whose trays overlap at least 6 px apart on screen in the default view.
   Longer spans choose first.
6. **Taps.** A part taps a bus once: out of the front of its base at link height, forward to the bus's
   depth, through a quarter turn of radius 0.22, then plumb down to the rail. Taps on one base are at
   most 0.24 apart and are ordered by which way their rails run, so they never cross each other.

Drawing:

- Runs are cut at every junction, so each length knows which links pass through it. Each length is
  drawn once.
- **Thickness.** Radius 0.023 for calls, 0.029 for data, 0.012 for static, plus 0.005 for each further
  link the length carries, up to six.
- **Line style.** Calls are a tube. Data is a string of beads on a 0.13 grid shared by every run along
  the same axis, so adjoining lengths read as one line. Static is a thin tube in the static tone.
- **Joints.** A sphere 1.75 times the run's radius wherever a tap meets a rail or a rail meets a
  riser: where there is a joint, the lines are connected; where lines merely cross on screen, there is
  none. A sphere 2.1 times the radius marks where a call or data link leaves a base.
- **Arrowheads.** A cone 0.23 long and 0.08 in radius (static: 0.17 and 0.055) at the base a link
  arrives at, on the end of its tap or direct run.
- **Routes.** A link's route is its tap, the rail to the riser, the riser, the other rail and the other
  tap. Lighting on focus and flow beads both follow it.

### 8.7 Focus, selection and motion

- With nothing in focus everything is at rest: accent pieces lit, wiring in the wire and static tones.
- Focus is the hovered or selected part with its links and the parts at their other ends, or the
  parts and links of the current tour step.
- **Parts out of focus** stay opaque. Their accent piece turns mute, their indicator goes dark and
  their label drops to 30 % opacity.
- **Wiring.** Each length takes the strongest state among the links it carries. In focus it turns
  accent; out of focus it fades to 7 % opacity. So selecting a part traces every one of its links from
  end to end through the buses, and nothing else.
- **Selection.** An accent outline around the part's base, and its label turns pressed with accent
  text. A hovered label turns accent.
- **Flow.** Beads in the accent colour, radius 0.058, travel each call and data link's route at 1.5
  units a second, one to three per link by length. They are hidden on links that are out of focus and
  whenever motion is off.
- State changes ease. Nothing snaps and nothing bounces.

### 8.8 Chrome and labels

| Element | Treatment |
|---|---|
| Inspector | one raised panel, 26 px radius, no border; a bottom sheet under 880 px |
| Buttons | raised, small; pressed while held or on, with accent text |
| Segmented controls | a pressed trough with a raised thumb; the chosen segment has accent text |
| Primary action (start the tour) | raised, accent text, weight 700; never a filled accent button |
| Statistics | one pressed panel; numbers at weight 800 |
| Language bar | a pressed trough with accent pills |
| Chips and tags | pressed, small |
| Tour step | a raised card at the top of the inspector; progress as pressed pips, the current one accent |
| Part label | a raised pill: role glyph, name, entry dot; 12 px at full size, weight 600, 7 px above the part |
| Layer caption | plain text in ink 2, no surface |
| Dividers | none; spacing and the two shadows separate things |

Labels follow §7.4. Full size is reached when an average part is drawn 56 px wide.

### 8.9 Open parts, the flat view, the card and small screens

- **An opened part** becomes a *well*: its base stretches along the row into a recess pressed into the
  tray, the pressed counterpart of a raised base. Its control shrinks to a tab at the back left of the
  well and keeps the label. Children stand in the well on bases of their own at 72 % size, 1.7 apart,
  ordered by the rule of §8.4. Siblings slide apart along the row and the tray lengthens if it must;
  the camera does not move. A child's links tap from its own base; a link authored to the opened part
  as a whole taps from the middle of the well's front edge. Everything outside the well loses its
  accent. One part per tray can be open; a child opens inside its parent's well in the same way.
- **The flat view** (§7.7) is the front elevation drawn in SVG: each tray a shelf, parts as flat raised
  keys carrying their role glyph, rails under each shelf, risers between them, taps as short drops.
  It uses the same row order, slots and routes, so a link lights the same path in both views.
- **The card** (§7.9) speaks the flat view's language in summary: a shelf per layer, a flat key per
  part with its glyph and name, and one riser per bus labelled with its kind and count, at rest. It
  draws no individual routes, so it stays small and self-contained.
- **Small screens.** Under 880 px the inspector is a bottom sheet, the top bar stacks, caption hints
  are hidden and the scene is fitted to the space between the two.

### 8.10 Reference implementation

`previews/src/style-neumorph.js` (the style) and `previews/src/core.js`, `core.css` (a preview engine)
in this repository are the reference for the look; `previews/dist/neumorph.html` is the built page.
When this prompt travels as the `repo3d` skill, the same files are beside it under `assets/reference/`,
together with the pinned three.js bundle.
Port the style; do not redesign it. Where the look in the reference and this section disagree, the
reference wins. Where behaviour in the reference and §7 disagree, §7 wins: the reference is a preview,
not the product.

Shown in the reference: tokens, light and material, the stack, row ordering, the eight controls,
outside systems, entry indicators, direct links, buses, slots, rails, risers, taps, thickness, joints,
arrowheads, focus, selection, flow beads, labels that scale with the view, both themes, and a sample
with 21 parts and 49 links that is deliberately over the budgets of §5.

Specified here but not in the reference, and so to be proven by the tests of §9 as they are built:
shelves for layers of more than six parts, the open-part well and its marker dots, selecting a bus by
clicking a run, the second view, the flat SVG view, the card, and instanced wiring (the reference
draws each length as its own mesh).

## 9. QA contract and acceptance

The page exposes a frozen, read-only `window.__r3d`. Calling it never changes state.

- `seating()`: per top-level part and external `{id, layer, tray, surfaceY, footY, topY, ceilingY,
  gap, headroom, enclosed, isExternal, ok}`; `layer` is the layer id, `tray` the tray (a shelf of it).
- `links()`: per link `{id, kind, direct, bus, lane, route[], clearsParts, onAxis}`. `route` is the
  polyline from the base it leaves to the base it arrives at.
- `wiring()`: `{buses: [{id, upper, lower, kind, slot, links[], taps[]}], lengths, lit[]}`. `lengths`
  is the number of drawn runs; `lit` lists the lengths currently in the accent.
- `labelMetrics()`: `{zoomRatio, scale, visible, faded, collapsed, captionsVisible, moveFrames,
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
- Links: none intersects a part or a tray; same-layer links stay above the surface; opposite direct
  pairs have distinct lanes; every route starts and ends at the right bases and is unbroken.
- Wiring, on `stress`: one bus per `(upper, lower, kind)` and no more; each part has at most one tap
  per bus; no two buses whose trays overlap share a slot; every run lies on a scene axis apart from the
  quarter turns of taps; `lengths` stays under `3 × buses + 2 × taps + direct links`. Selecting a part
  lights exactly the lengths on the routes of its links, and selecting nothing lights none.
- Motion: a real mouse orbit and wheel zoom produce `moveFrames > 0` and zero slot, shape and collapse
  changes.
- Distance: with the view pulled back to 0.4 of the design scale, every resting label is at the 70 %
  floor, no two labels overlap, the selected and tour-focus labels are present, all layer captions are
  visible, and hovering an unlabelled part reveals its label at 11 px or more. Zooming back in restores
  every label.
- Hover: hovering each visible label moves no other label.
- Drill-down: each of the four exits returns to the parent scope; state and URL agree afterwards.
- Tours: start, next, previous, jump and exit change `cameraWrites()` by zero; "Frame this step"
  changes it by one; user input during a glide cancels it.
- Idle: with flow paused or `motion=0`, `framesWhileIdle` stays at zero for two seconds.
- Theme: toggling leaves `sceneBuilds` at one.
- Keyboard: every action in §7.6 is reachable without a pointer; focus order follows the outline.
- Fallback: the same selection, drill-down, search, wiring and tour tests pass with `webgl=0`, and a
  link's route visits the same bus in both views.
- Style: in both themes every text token of §8.2 measures 4.5:1 or more on the base and the wire token
  3:1 or more; the computed background of panels and labels equals the base token, and a pixel sampled
  from a tray floor is within 3 % of it.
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
   the code does; select the busiest part and check that every route it lights is a link you can
   defend.
9. **Hand over.** Give the output path, the three most uncertain claims, the lints left standing and
   the coverage figure. Write authored text in the user's language; set `repo.lang`.

When a `repo_map.json` already exists, update it: keep ids stable, run `check` to find what drifted,
and change only what the code changed.

## 11. Order of work

Build in this order; do not start a milestone while the previous one has failing tests.

1. Schema document, fixture maps (including one per archetype), validator.
2. Scanner tiers 1 and 2 with fixture repositories; signals; coverage.
3. Derive, build, audit, vendor pinning, CSP.
4. Studio core: port the reference style (§8.10); the stack, parts, wiring plan and buses, inspector,
   themes, with the `seating()`, `links()` and `wiring()` hooks.
5. Label engine, distance fading, camera ownership, tours.
6. Drill-down wells, shelves, search, filters, keyboard, URL state, the flat SVG view, DOM outline.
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
| Glass discs, portal domes and sculptures mixed into engine rules | Engine invariants (§7) separate from the style (§8) | Lets the look change without touching layout, labels or tests |
| Tiers as glass discs in a tower, parts in a ring | Neumorph: one tray per layer in a stack, parts in a row, one material, one accent | Chosen from four spatial candidates and a catalogue of 100 interface styles; see Appendix B |
| One conduit per link | Buses: links of one kind between two layers share rails and a riser; routes light on focus | Point-to-point links tangle as soon as a repository has a few dozen |
| Labels at one size, hidden beyond a zoom ratio | Labels scale with the scene between 70 % and 120 %, then thin out by priority | Fixed-size labels crowd the scene when it is small on screen |
| Links told apart by colour | Line style as well as colour; arrowheads always present | Colour-blind and print safe; direction readable with motion off |
| Tool described, authoring not | A nine-step agent workflow with a bounded fix loop and a hand-over report | Authoring the map is where quality is won or lost |
| No drift story | `repo3d check` for CI | A map that is not re-verified goes stale |
| Accessibility limited to reduced motion | DOM outline, full keyboard path, contrast floor, any-script labels | The explorer should be usable without a mouse or without WebGL |
| Acceptance list cut off mid-sentence | Completed, with fallback, idle, offline and per-archetype cases | |
| One monolithic instruction | Eight ordered milestones with a definition of done | An agent can build and verify it in stages |

## Appendix B. Decisions behind the style

Each of these was tried on the same sample maps and is recorded so that it is not tried again.

| Tried | What went wrong | What replaced it |
|---|---|---|
| Four spatial styles: glass tower, drafting sheet, clay terraces, brass rings | Each has a look of its own that competes with the map, and none stays tidy on a dense map | One quiet material; the arrangement carries the meaning |
| Neumorph as a flat console: layers as trays side by side on one panel | In effect two-dimensional; links between layers crossed the whole panel | Trays stacked in space, surface on top |
| Free curves from part to part | Many slopes and shallow crossings | Runs on the scene's three axes only |
| One cable per link, routed on axes | Tidy at 18 links, a thicket at 49 | Buses (§7.2, §8.6): wiring grows with layer pairs |
| Fading parts that are out of focus | Soft shapes on a soft ground disappear | Parts stay solid and lose their accent |
| Cast shadows | One tray darkens the next and the single surface breaks | Painted shadows under each base |
| Labels at a fixed pixel size | Crowded when the stack is small on screen | Size follows the scene, then labels thin out (§7.4) |
| Fitting the camera to a bounding box | A slanted stack leaves half the view empty | Fit to the silhouette, captions and labels included |

Still open: a riser can pass in front of a lower tray in the default view; at rest a bus does not say
which of its parts are linked, only that they take part; on a phone the stack is small; opening and
closing a part snaps instead of easing (the camera does stay still); the flat view has no flow beads
and no second view; link filters by kind are not kept in the URL.
