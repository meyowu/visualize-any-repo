# repo3d schema and contracts

This file is normative. `PROMPT.md` at the repository root (the build prompt) says why; this file says
exactly what. The two sections below, **Fields written by `derive`** and **Template contract**, are the
seams between the Python side and the studio. They are fixed: extend this document around them, do not
change them without changing both sides.

## Authored fields

The authored shape of `repo_map.json` is the one in `PROMPT.md` §5. This section is its complete
reference. The validator is strict: a key not listed here is an error (`schema.unknown_key`) that
names the key's path. Types are JSON types; "string" means a non-empty string unless it says
otherwise, and an empty or whitespace-only required string is `schema.empty`.

Columns are display columns: wide and full-width glyphs (CJK, most emoji) count 2, combining marks
and zero-width characters count 0, everything else 1. Characters are Unicode code points.

### Top level

| Key | Type | Required | Notes |
|---|---|---|---|
| `schema_version` | integer | yes | Always `2` (`schema.version`) |
| `repo` | object | yes | below |
| `layers` | array of layer | yes | 1 to 6, ordered surface → foundation |
| `nodes` | array of node | yes | 1 to 12 top-level parts |
| `externals` | array of external | no | 0 to 8 outside systems |
| `edges` | array of edge | no | authored links (0 to 60) and, after `derive`, static edges |
| `tours` | array of tour | yes | 1 to 3 |
| `translations` | object | no | the map's text in other languages, below |

### `repo`

| Key | Type | Required | Limit | Notes |
|---|---|---|---|---|
| `name` | string | yes | 60 characters | Shown in the title; the output file name is its slug |
| `root` | string | no | path | Default `"."`. The directory, relative to the tree passed to `--root`, that this map covers. Paths everywhere in the map stay relative to the tree's root; `root` only narrows the 90 % coverage rule and `repo.stats` |
| `archetype` | string | no | 40 characters | Free text, usually one of the presets below |
| `tagline` | string | no | 120 characters | |
| `purpose` | string | no | 400 characters | |
| `lang` | string | no | BCP 47 tag | Default `en` (`schema.lang`) |
| `unmapped` | array of `{path, why}` | no | 50 entries; `why` 200 characters | What the map deliberately leaves out, with a reason. Both keys required |
| `revision`, `stats` | | | | Written by `derive` (next section). Accepted, never required |

Archetype presets (vocabulary, not schema): Service system (Experience · Services · Domain · Data),
Application (Screens · State and logic · Engine · Platform), Library or SDK (Public API · Core ·
Internals · Bindings), CLI tool (Commands · Core · Adapters), Language toolchain (Drivers · Front end ·
Middle end · Back end · Runtime), Data or ML (Experiments · Training · Data · Platform), Firmware
(Application · Control · Middleware · Drivers · Platform), Infrastructure as code (Environments ·
Stacks · Modules · Providers), Framework or plugin host (Apps and examples · Extensions · Core ·
Runtime), Mixed monorepo (Products · Shared services · Shared libraries · Tooling), Docs or content
(Site · Content · Build).

### Layer

| Key | Type | Required | Limit |
|---|---|---|---|
| `id` | id | yes | unique among layers (`struct.duplicate_layer`) |
| `label` | string | yes | 24 columns |
| `hint` | string | no | 80 characters |

### Node (a part)

| Key | Type | Required | Limit | Notes |
|---|---|---|---|---|
| `id` | id | yes | | Unique across all nodes at every depth and all externals |
| `label` | string | yes | 24 columns | |
| `role` | enum | no | | `interface`, `service`, `library`, `contract`, `pipeline`, `storage`, `tooling`, `platform`. Left out, `derive` infers it |
| `layer` | layer id | top level only | | Required on top-level parts; an error on children (`struct.layer_on_child`), which inherit it |
| `summary` | string | no | 200 characters | |
| `responsibilities` | array of string | no | 8 items, 120 characters each | |
| `paths` | array of path | yes | 1 to 12 entries | Directories (`dir/` or `dir`) or files the part owns. `"."` owns the whole tree |
| `entry_points` | array of citation + `label` | no | 8 entries; `label` 24 columns | Where a newcomer starts reading |
| `key_files` | array of `{path, why}` | no | 12 entries; `why` 200 characters | `path` must be a file |
| `children` | array of node | no | 0, or 2 to 12 | Same shape without `layer`; nesting at most 3 deep |
| `stats`, `role_inferred` | | | | Written by `derive` |

An **id** is 1 to 64 characters of `A-Z a-z 0-9 _ - .`, starting with a letter or digit
(`schema.id_format`). A **path** is relative to the tree's root, uses forward slashes, is not absolute
and never climbs out with `..` (`schema.path_format`).

### External (an outside system)

| Key | Type | Required | Limit |
|---|---|---|---|
| `id` | id | yes | unique across nodes and externals |
| `label` | string | yes | 24 columns |
| `role` | enum | no | one of the eight roles |
| `summary` | string | no | 200 characters |
| `location` | string | no | 200 characters (a host, a region, an env var name) |

### Edge (an authored link)

| Key | Type | Required | Limit | Notes |
|---|---|---|---|---|
| `from`, `to` | id | yes | | A node at any depth or an external; at least one end is a node |
| `kind` | enum | yes | | `call` (a request or invocation) or `data` (data that flows, `from` → `to`) |
| `label` | string | no | 40 columns | |
| `evidence` | citation + `note` | yes | `note` 200 characters | |

A **citation** is `{path, line, match}`: `path` names a file, `line` is an integer from 1, `match` is a
literal string of 3 to 120 characters on one line, copied from the cited line or the two lines on
either side of it.

Edges with `kind: "static"` are written by `derive` only and have exactly `{from, to, kind, weight}`
(next section). The validator accepts them (with `weight` an integer ≥ 1, both ends nodes) and
applies the structural rules to them, but they do not count toward the 60 authored links.

### Tour

| Key | Type | Required | Limit |
|---|---|---|---|
| `title` | string | yes | 60 characters |
| `steps` | array of step | yes | 2 to 10 |

A step is `{title, body, focus}`, all required: `title` 60 characters, `body` 320 characters, `focus` an
array of 1 to 4 ids of nodes (any depth) or externals.

### Translations

`repo.lang` is the language the map is written in. `translations` holds the same text in up to four
other languages (`budget.translations`), keyed by BCP 47 tag (`schema.lang`); a key equal to
`repo.lang` is `translation.primary`. A translation restates text only. It carries no structure, paths
or evidence, and every key in it is optional: whatever it leaves out is read in the map's own language.

| Key | Shape | Restates |
|---|---|---|
| `repo` | `{name, tagline, purpose}` | the same keys of `repo` |
| `layers` | `{<layer id>: {label, hint}}` | a layer |
| `nodes` | `{<node or external id>: {...}}` | a node at any depth: `label`, `summary`, `responsibilities`, `entry_points`, `key_files`; an external: `label`, `summary`, `location` |
| `edges` | `{"<from>><to>:<kind>": {label, note}}` | an authored link's `label` and its evidence's `note` |
| `tours` | `[{title, steps: [{title, body}]}]` | the tours, item by item |

- `responsibilities`, `entry_points` and `key_files` are arrays item for item with the node's own: a
  responsibility, an entry point's `label`, a key file's `why`. `null` keeps an item as the map has it.
  A different length, or a different number of tours or steps, is `translation.shape`.
- A key naming an id, layer or link the map does not have is `translation.unknown_id`; text where the map
  has none to translate (a `location` for an external without one, a label for an entry point without
  one) is `translation.no_source`.
- Every text has the same limit as the text it restates (`budget.label`, `budget.edge_label`,
  `budget.text`).
- `budget.size` counts the map without `translations`; each translation has 128 KiB of its own.
- `lint.translation_incomplete` says how many texts a translation leaves in the map's own language and
  names the first. `validate` reports the languages in `info.languages`, the map's own first.

### Budgets

Errors when exceeded. The first group is `PROMPT.md` §5; the second is what repo3d adds where §5 is
silent, so that no free-text field is unbounded.

| Thing | Limit | Code |
|---|---|---|
| layers | 1 to 6 | `budget.layers` |
| top-level nodes | 1 to 12 | `budget.top_nodes` |
| children per node | 0, or 2 to 12 | `budget.children` |
| depth | 3 (top level is depth 1) | `budget.depth` |
| total nodes, all depths | 120 | `budget.total_nodes` |
| externals | 0 to 8 | `budget.externals` |
| authored edges | 0 to 60 | `budget.edges` |
| tours · steps per tour · focus per step | 1 to 3 · 2 to 10 · 1 to 4 | `budget.tours`, `budget.steps`, `budget.focus` |
| `label` (layers, nodes, externals, entry points) · `edge.label` | 24 · 40 columns | `budget.label`, `budget.edge_label` |
| `tagline` · `summary` · `purpose` · step `body` | 120 · 200 · 400 · 320 characters | `budget.text` |
| serialized map without `translations`: UTF-8 bytes of the compact JSON (no indentation) | 256 KiB | `budget.size` |
| translations · each translation, serialized the same way | 4 · 128 KiB | `budget.translations`, `budget.size` |
| repo3d: `repo.name` 60, `archetype` 40, layer `hint` 80, tour and step `title` 60, `match` 120, `note` / `why` / `location` 200, responsibility 120 characters | | `budget.text` |
| repo3d: `paths` 12, `entry_points` 8, `key_files` 12, `responsibilities` 8, `repo.unmapped` 50 entries | | `budget.list` |

### Structure

All errors.

- Ids are unique across nodes (every depth) and externals (`struct.duplicate_id`); layer ids are unique
  (`struct.duplicate_layer`).
- Every top-level node names a declared layer (`struct.unknown_layer`); children name none
  (`struct.layer_on_child`). Every layer has at least one top-level node (`struct.empty_layer`).
- Every child path nests strictly inside one of its parent's paths: below it, never equal to it
  (`struct.child_path_outside`).
- Edge ends exist (`struct.unknown_endpoint`); no self links (`struct.self_link`); no link between a
  node and its own ancestor or descendant (`struct.ancestor_link`); no link between two externals
  (`struct.external_pair`); static edges join nodes only (`struct.static_external`); no duplicate
  `(from, to, kind)` (`struct.duplicate_edge`).
- Every external has at least one authored link (`struct.external_unlinked`).
- Every tour focus id is a node or an external (`struct.unknown_focus`).
- `role_inferred`, when present, is `true` and sits next to a `role` (`struct.role_inferred`).

### Grounding (`validate --root <tree>`)

The tree is listed the way `scan` lists it (`git ls-files` including untracked, unignored files; or a
bounded walk), so ignored files do not count.

- Every cited path (entry points, key files, edge evidence, `repo.unmapped`) exists inside the root
  after resolving symlinks (`ground.path_missing`, `ground.path_escapes`). Citations name files
  (`ground.not_a_file`).
- `line` is within the file (`ground.line_range`), counting lines the way editors do: only `\n` (or
  `\r\n`) ends a line.
- `match` occurs, as a literal, on the cited line or within two lines either side of it
  (`ground.match_not_found`). The hint names the nearest line where it does occur, if any.
- Every `paths[]` entry exists inside the root and owns at least one listed file (`ground.path_empty`).
- At least 90 % of the `source` files under `repo.root` are owned by some node or lie under a
  `repo.unmapped` path (`ground.coverage`). The hint lists the directories holding most of the rest.
- When the listing was truncated by `--max-files`, grounding still runs and warns `ground.partial`.

### Credentials

`match` (in edge evidence and entry points) and `note` must not look like credentials; if they do,
validation fails with `secret.credential` and the message shows only the first three characters. A
string looks like a credential when it contains a token in a well-known format (AWS access key ids,
GitHub, Slack, Stripe, Google and OpenAI-style keys, JWTs, PEM private keys); or assigns a literal value
to a name that is or ends in `KEY`, `SECRET`, `TOKEN`, `PASSWORD`, `PASSWD`, `PWD`, `CREDENTIAL(S)`
(`API_KEY="…"`, `SECRET=hunter2hunter2`; reading a value, as in `API_KEY = os.environ["API_KEY"]`, is
fine); or holds a token of 20 or more characters with mixed case and digits, high entropy and no
word-like structure. `scan` applies the same rule and writes `[redacted: looks like a credential]` in
place of any such runtime lead or entry candidate text.

### Lints

Warnings, with the same `{code, path, message, hint}` shape. A map with lints is valid.

| Code | When |
|---|---|
| `lint.inversion` | A `call` or `static` link from a node on a layer nearer the foundation to one nearer the surface. `data` links point along the flow, not the dependency, and are not linted |
| `lint.unlinked` | A top-level part with no link at all, counting links of its descendants and static edges |
| `lint.junk_drawer` | With `--root`: a top-level part without children that owns more than half of the source files (not raised when the map has one top-level part) |
| `lint.vague_label` | A part labelled `utils`, `util`, `utilities`, `common`, `misc`, `miscellaneous`, `shared`, `helpers`, `helper`, `stuff`, `other`, `general` or `base` (case and punctuation ignored) |
| `lint.tour_without_entry` | A tour that never focuses a part with entry points (itself or a descendant) |
| `lint.crowded_layer` | A layer with more than six top-level parts: it is drawn on two shelves and usually wants to be two layers |
| `lint.translation_incomplete` | A translation leaves some of the map's text untranslated (it is read in the map's own language there) |
| `ground.partial` | With `--root`: the tree listing was truncated |

## Fields written by `derive`

`derive` writes these in place and nothing else. Running it twice changes nothing. The studio must also
render a map that has not been derived: every field here may be absent.

| Field | Shape | Meaning |
|---|---|---|
| `repo.revision` | string or `null` | `git rev-parse --short HEAD`; `null` outside a git checkout |
| `repo.stats` | `{"files": int, "lines": int, "test_files": int, "languages": [{"name": str, "share": float}]}` | Source files only (not generated, vendored, docs, assets, data). `languages` holds at most six entries, largest first, `share` a fraction of source lines rounded to three places; anything beyond the fifth is folded into `{"name": "Other"}` |
| `nodes[*].stats` at every depth | same shape as `repo.stats` | Rolled up by longest path-prefix ownership: a file belongs to the deepest node whose `paths` contain it, and counts for every ancestor of that node |
| `nodes[*].role_inferred` | `true` | Present only when the author left `role` out and `derive` filled it in |
| static edges, appended to `edges` | `{"from": id, "to": id, "kind": "static", "weight": int}` | One per ordered pair of deepest owning nodes with at least one production reference between their files; `weight` is the number of distinct file-to-file references. Never between a node and its own ancestor or descendant. Sorted by `from`, then `to`. No `label`, no `evidence` |

Authored edges have `kind` `call` or `data` and always carry `evidence`. `derive` removes and rewrites
every `static` edge on each run and touches no other edge.

## Template contract

`build` assembles one HTML file from the files in `src/repo3d/templates/` and the pinned bundle in
`src/repo3d/vendor/three/`. It replaces markers and does nothing else to template text.

The look is a style, chosen with `build --style <id>` (default `neumorph`). A style is two files:
`styles/<id>.js` for the studio and `styles/<id>.card.css` for the card's skin. The styles offered are
the `styles/*.js` files present; `build --help` lists them. The other templates are shared, and the map
is the same whichever style draws it.

| Marker | In | Replaced by |
|---|---|---|
| `__LANG__` | `shell.html`, `card.html` | `repo.lang`, default `en` |
| `__TITLE__` | `shell.html`, `card.html` | `repo.name` + ` · repo3d`, HTML-escaped |
| `/*__CSS__*/` | `shell.html` | `studio.css` |
| `__REPO_MAP__` | `shell.html`, `card.html` | the map as JSON with sorted keys, with `<`, `>`, `&`, U+2028 and U+2029 written as `\u003c`, `\u003e`, `\u0026`, `\u2028`, `\u2029` |
| `/*__THREE__*/` | `shell.html` | the vendored three.js bundle, after its SHA-256 has been checked; the empty string with `build --no-three` |
| `/*__ENGINE__*/` | `shell.html` | `engine.js` |
| `/*__STYLE__*/` | `shell.html` | `styles/<id>.js` of the chosen style |
| `/*__CARD_CSS__*/` | `card.html` | `styles/<id>.card.css` of the chosen style, at the end of the card's `<style>` so it may override any rule above it |

- The map sits in `<script type="application/json" id="repo-map">`. The studio reads it with
  `JSON.parse(document.getElementById('repo-map').textContent)` and never from anywhere else.
- Inlined script text has `</script` written as `<\/script`.
- `shell.html` carries the content security policy of `PROMPT.md` §6 as a `<meta>` element and calls
  `Repo3D.boot()` once, after the other scripts.
- With `--no-three` the global `THREE` is undefined; the studio then starts in the flat SVG view.
- `card.html` is complete in itself: its own CSS and script are written inside it, and it never loads
  three.js.
- Output names: `<slug>.repo3d.html` and, with `--card`, `<slug>.card.html`, where `<slug>` is
  `repo.name` lower-cased with every run of characters outside `[a-z0-9]` turned into one hyphen.
- The source audit of `PROMPT.md` §6 runs over `shell.html`, `studio.css`, `engine.js`, `card.html` and
  every style's two files. The vendored bundle is pinned by hash and not audited.

## What `build` checks besides the markers

- The map passes validation without `--root` (shape, budgets, structure, credentials). Grounding is
  `validate`'s job; `build` never reads the repository.
- The style exists (`build.style_unknown`, exit 2; the hint lists the styles offered).
- The source audit of `PROMPT.md` §6 over the template files the output is built from. A finding is an error
  `audit.<construct>` whose `path` is `templates/<file>:<line>`: `audit.url` (any `scheme://` URL other
  than `http://www.w3.org/2000/svg` and `http://www.w3.org/1999/xhtml`), `audit.protocol_relative`,
  `audit.import` (`@import`), `audit.fetch`, `audit.xhr`, `audit.websocket`, `audit.eventsource`,
  `audit.beacon`, `audit.iframe`, `audit.object`, `audit.embed`, `audit.base` (as tags or as
  `createElement` arguments), `audit.eval`, `audit.new_function`, `audit.inner_html`,
  `audit.outer_html`, `audit.insert_adjacent_html`, `audit.document_write`, `audit.math_random`. The
  audit reads template text as it is, comments included.
- `shell.html` carries every marker of the contract above and the exact `<meta>` content security
  policy; with `--card`, so does `card.html` for its four markers (`build.marker_missing`,
  `build.csp_missing`).
- The SHA-256 of `vendor/three/three.r170.iife.min.js` equals the pin in its `.sha256` file
  (`build.vendor_hash`, `build.vendor_missing`); skipped with `--no-three`.
- Inlined CSS has `</style` written as `<\/style`, as inlined script has `</script` written as
  `<\/script`.
- The page is at most 2.5 MiB (`build.too_large`) and the card at most 150 KiB
  (`build.card_too_large`). Output is written as UTF-8 with the template's own line endings; two builds
  of the same inputs are byte-identical.

## Command results and exit codes

Every command prints one JSON object on stdout:

```json
{"ok": true, "command": "validate", "outputs": {}, "warnings": [], "errors": []}
```

`errors` and `warnings` hold `{code, path, message, hint}` objects (scan warnings are
`{code, message, path?}`). Exit code 0: ok. 1: the input was read and failed a check (validation,
audit, drift, hash). 2: usage or I/O (unknown option, a path that does not exist, an unwritable output
directory). Progress for people goes to stderr.

| Command | `outputs` |
|---|---|
| `scan --root R [--out scan.json] [--scope D] [--files-from F] [--max-files N]` | `scan`, `revision`, `discovery`, `files`, `units`, `not_understood_share` |
| `derive --root R MAP` | `map`, `changed` (the derived fields that changed; the file is rewritten only if any did), `static_edges`, `revision` |
| `derive --root R --suggest-layers [MAP]` | `suggested_layers` (`[{id, label, members, cycles}]`, surface first), `basis`, `set_aside` (`[{from, to, weight}]`, the edges left out to break cycles). Nothing is written |
| `validate [--root R] MAP` | `map`, `grounded`, `bytes`, counts; with `--root`, `coverage` and `source_files` |
| `check --root R MAP` | as `validate`, plus `drift` (derived fields that no longer match the code; any drift is the error `drift.derived`) |
| `build MAP [--out DIR] [--no-three] [--card]` | `html`, `html_bytes`; with `--card`, `card`, `card_bytes` |

`derive --suggest-layers` works on the static graph between top-level parts (or between scan units
when there is no map or it has no parts). An edge's weight is the number of file-level references
behind it; with a map, each authored `call` link between two parts adds 1000, so an authored claim
outweighs any number of type imports (`data` links follow the flow, not the dependency, and do not
count). Real code is full of light back-edges (a type or an
exception class imported up the stack), and condensing them can fold a whole repository into one
layer, so cycles are broken first: of every two-way pair the lighter direction is set aside, then,
inside each remaining cycle, its lightest edge, for as long as the cycle's edges differ in weight. A
cycle whose edges all weigh the same is left whole and condensed (listed in `cycles`). The result is
layered by longest dependency path: the foundation depends on nothing, each part sits one layer above
the deepest thing it depends on, parts with no links at all go on the surface, and more than six
levels are folded evenly into six. `set_aside` lists every edge that was left out; each is a coupling
against the suggested order and becomes a `lint.inversion` if the map keeps that order.

## Error codes

| Code | Meaning |
|---|---|
| `schema.json` | The map is not UTF-8 JSON |
| `schema.type` | A value has the wrong JSON type |
| `schema.unknown_key` | A key that the schema does not define; `path` names it |
| `schema.missing_key` | A required key is absent |
| `schema.empty` | A required string, `paths` or responsibility is empty |
| `schema.version` | `schema_version` is not 2 |
| `schema.enum` | `role` or `kind` is not one of the allowed values |
| `schema.id_format` | An id breaks the id rule |
| `schema.path_format` | A path is absolute, uses backslashes, climbs out with `..`, or a citation path does not name a file |
| `schema.range` | An integer is below its minimum (`line` ≥ 1, `weight` ≥ 1) |
| `schema.match` | `match` is shorter than 3 characters or spans lines |
| `schema.lang` | `repo.lang`, or a key of `translations`, is not a language tag |
| `schema.stats` | A hand-written `stats` that `derive` would never write |
| `budget.*` | A budget above was exceeded: `layers`, `top_nodes`, `children`, `depth`, `total_nodes`, `externals`, `edges`, `tours`, `steps`, `focus`, `label`, `edge_label`, `text`, `list`, `size`, `translations` |
| `translation.*` | A translation does not fit the map: `primary`, `unknown_id`, `shape`, `no_source` |
| `struct.*` | A structural rule above was broken: `duplicate_id`, `duplicate_layer`, `unknown_layer`, `layer_on_child`, `empty_layer`, `child_path_outside`, `unknown_endpoint`, `self_link`, `ancestor_link`, `external_pair`, `static_external`, `duplicate_edge`, `external_unlinked`, `unknown_focus`, `role_inferred` |
| `secret.credential` | `match` or `note` looks like a credential |
| `ground.path_missing` | A cited path, `paths[]` entry, `repo.root` or `repo.unmapped` path does not exist |
| `ground.path_escapes` | A path resolves outside the tree (through `..` in a symlink) |
| `ground.not_a_file` | A citation names a directory |
| `ground.line_range` | `line` is beyond the end of the file |
| `ground.match_not_found` | `match` is not within two lines of `line` |
| `ground.path_empty` | A `paths[]` entry owns no listed file |
| `ground.coverage` | Less than 90 % of source files are owned or declared unmapped |
| `drift.derived` | (`check`) the derived fields no longer match the code |
| `build.*` | `style_unknown`, `marker_missing`, `csp_missing`, `template_missing`, `vendor_hash`, `vendor_missing`, `too_large`, `card_too_large`, `write_failed` |
| `audit.*` | A banned construct in first-party template code (list above) |
| `usage`, `io` | Exit code 2: the command line or a path is wrong |

Scan warnings: `scan.truncated` (`--max-files` reached), `scan.output_truncated` (`scan.json` trimmed
to 1 MiB; its `truncated` list says what was dropped), `scan.manifest_unparseable`,
`scan.submodule_missing`, `scan.unreadable`, `scan.files_from_missing`.

## `scan.json`

Facts for the author, never meaning. Keys are sorted, paths are relative to `--root`, nothing in it is
absolute, timestamped or random.

| Key | Content |
|---|---|
| `scan_version`, `tool`, `root`, `scope` | `1`, `"repo3d"`, `"."`, the `--scope` directory or `null` |
| `revision`, `discovery` | short commit or `null`; `git`, `walk` or `files-from` |
| `files` | `listed`, `scanned`, `by_class` (the eight classes `source`, `test`, `generated`, `vendored`, `config`, `docs`, `asset`, `data`), `lines` (source only), `unassigned` (files in no unit) |
| `excluded` | `vendored` and `generated` counts, `lfs_pointers`, `submodules` (`{path, checked_out}`): all kept out of line counts. `fixture_manifests`: manifests inside test directories (`tests/fixtures/app/pyproject.toml`) that no workspace outside the tests lists as a member; they define no unit, import root or dependency |
| `units[]` | `{id, path, name, ecosystems, manifests, tier, files (counts by class), lines, languages [{name, files}], entry_candidates [{path, line, kind, text}], depends_on, test_depends_on}`. `tier` is the best tier available: `manifest`, `imports`, `cochange` (no extractor, git history available) or `none` |
| `links[]` | unit-level static links `{from, to, tiers, references, test_only}`; `references` counts distinct file-to-file references and declared dependencies |
| `workspaces[]` | `{manifest, ecosystem, members}` for every manifest that declares workspace members |
| `isolated_units[]` | units with source files and no production link to any other unit: look for a runtime link |
| `cochange[]` | `{units: [a, b], commits}`: pairs that changed together in the last 400 commits where a file no extractor reads was involved. Hints only, never links |
| `runtime_leads[]` | `{path, line, kind, text}`; `kind` is `http client`, `http route`, `grpc`, `queue`, `sql table`, `env url`, `exec` or `ffi`. At most 400. Comment lines are skipped. `http client` includes WebSocket, socket.io and EventSource clients. `queue` needs a broker name, or a generic `publish`/`subscribe`/`send`/`emit` call on a receiver named like one (`queue`, `topic`, `producer`, `bus`, ...). `sql table` needs a statement shape (`SELECT … FROM`, `INSERT INTO`, `UPDATE … SET`, ...) in upper case, or in lower case inside a string. `exec` skips thread spawns and `clap::Command` |
| `external_deps[]` | the 30 heaviest third-party dependencies `{name, ecosystem, units, files, test_only}` |
| `other_entry_candidates[]` | entry candidates outside any unit |
| `coverage` | `source_files`, `understood_files`, `not_understood_share`, `languages [{language, files, lines, understood, references, tier}]`, `units_by_tier`, `manifests` (count per ecosystem), `references {production, test_only}` |
| `warnings[]`, `truncated[]` | see above; `truncated` is `[{field, kept, dropped}]` |

### Classification and resolution rules worth knowing

These came from running the scanner on real repositories (see `examples/README.md`).

- Code under a `docs/`, `doc/` or `documentation/` directory is `docs`, unless the directory is a
  package that a workspace outside it lists as a member (a Cargo `docs` crate that generates the
  documentation site): then its code is `source`, for `scan`, `derive` and `validate --root` alike.
- Test harness files are `test`: `setupTests.*`, `setup-tests.*`, `jest.setup.*`, `vitest.setup.*`,
  and `vitest`, `jest`, `playwright`, `cypress` or `karma` `.config` and `.workspace` files.
- A production file never resolves an import into a test file; a test file may. A fixture that
  happens to be called `build.py` does not capture `import build`.
- A Python import whose top-level name is in the standard library is never resolved into the tree,
  and a namespace package under a declared root (`src/pkg/` without `__init__.py`) is not an import
  root of its own: inside it, `import json` and `import toml` are the standard library and PyPI, and
  `pkg.json` is the repository's.
- External dependencies are merged across spellings: `rustc-hash` (declared) and `rustc_hash`
  (imported) are one Cargo dependency; Python names are compared after PEP 503 normalisation, and an
  unresolved import of a namespace package (`ns.core`) is reported as `ns-core`.
