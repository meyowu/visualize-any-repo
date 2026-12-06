---
name: repo3d
description: "Map a repository's architecture into an interactive offline 3D explorer with guided tours. Use when asked to visualize, map, diagram or explain how a codebase fits together, or to produce onboarding material for a repository."
license: MIT
compatibility: "Needs a shell and Python 3.9 or later; the bundled CLI uses only the standard library and no network. The page it builds opens offline in any modern browser."
---

# repo3d

You write one file, `repo_map.json`: the layers, parts, links and tours of a repository, each link
citing a real line of code. The CLI checks it against the tree and builds one offline HTML page. The
scanner gives facts; the meaning is yours, and every claim must be checkable.

The CLI ships inside this skill and needs only Python 3.9 or later: run
`python3 <this skill's folder>/scripts/repo3d.py <command> ...` (on Windows, `python` or `py -3` in
place of `python3`). Below, `repo3d` stands for that command. Never `pip install repo3d` from a
package index: a package of that name there is someone else's. Every command prints one JSON object
`{ok, command, outputs, warnings, errors}`; exit 0 is ok, 1 a failed check, 2 a usage or I/O error.
The schema is `references/schema.md`; read its budgets before writing. `references/example-map.json`
is a real, validated map (Poetry) to learn the shape from. Write `repo_map.json` and the built page
into the repository being mapped (or wherever the user asks), never into this skill's folder.

## The workflow

**1. Orient.** Read the README, the top-level manifests, the directory listing and any architecture
notes (`docs/dev/architecture.md`, `CONTRIBUTING.md`). Then:

    repo3d scan --root <repo> --out <scratch>/scan.json      # any path outside the repository

Read `coverage` and `warnings` first. `coverage.not_understood_share` is the share of source files no
extractor read (SCSS, HTML, unknown languages): absence of links there means nothing. `excluded`
says what was kept out (generated, vendored, `fixture_manifests`). Then skim `units`,
`links`, `isolated_units`, `runtime_leads` and `external_deps`. Use `--scope <dir>` to map one product
of a monorepo.

**2. Choose the frame.** Pick an archetype (CLI tool, Application, Language toolchain, Service system,
Library or SDK, ...; presets in the schema) and name 1 to 6 layers, surface first, in the project's
own words ("Parse", "Evaluate", "Export" for a compiler; not "Layer 3"). To see what the code
suggests:

    repo3d derive --root <repo> --suggest-layers [map.json]

It breaks light cycles first and lists the edges it left out under `set_aside`. Every set-aside edge
that your frame keeps upside down will become a `lint.inversion`.

**3. Name the parts.** 5 to 12 top-level parts in a maintainer's whiteboard language, each owning
real paths. Split anything over about a third of the code into 2 to 12 children (depth at most 3).
Ownership is by longest path prefix, so a part may own `packages/editor/` while sibling parts own
`packages/editor/actions/` and `packages/editor/renderer/`: that is how to split one huge package by
domain. Declare what you leave out in `repo.unmapped` with a reason; at least 90 % of source files
must be owned or declared.

**4. Find the links static analysis missed.** Work through `isolated_units` and `runtime_leads`, and
read the driver code: tables of function pointers, trait objects, plugin registries, event emitters,
HTTP and sockets do not show up as imports. For each link open the file, confirm it, and cite it:

    {"from": "cli", "to": "compiler", "kind": "call", "label": "compiles the document",
     "evidence": {"path": "crates/typst-cli/src/compile.rs", "line": 350,
                  "match": "typst::compile::<PagedDocument>(world)"}}

`match` is a literal 3 to 120 characters copied from the cited line or the two lines on either side.
Take line numbers from `grep -n`, never from memory. `call` means `from` invokes `to`; `data` means data
flows from `from` to `to`. If you cannot confirm a link, leave it out.

**5. Place the outside world.** Up to 8 externals, only systems the code talks to, each with at least
one evidenced link. Name hosts and environment variable names in `location`, never their values.

**6. Write tours.** One is required: the main path (a request, a build, a compile, a drawing). Useful
second and third: "where to make your first change" and "how it ships". 2 to 10 steps of two or three
sentences, each lighting 1 to 4 parts. Say only what you have read in the code. List a step's parts in
the order its path passes through them, starting from the part it carries on from: the page marks the
parts a step adds as where the story has gone, and lists the step's links in that order. A tour keeps
one part per layer open throughout, the one whose children its steps name most, so prefer naming the
children of one part per layer; a child of another part there is shown as its closed part.

**7. Close the loop.**

    repo3d derive --root <repo> map.json        # writes revision, stats, inferred roles, static edges
    repo3d validate --root <repo> map.json      # schema, budgets, structure, grounding, lints

Fix every error by correcting the claim or removing it, never by deleting evidence or loosening text
to get past a check. Re-run both. Stop after five rounds and report what remains. `repo3d check
--root <repo> map.json` does both without writing and fails on drift; use it on an existing map.

**8. Build and review.**

    repo3d build map.json --out <dir>           # <dir>/<slug>.repo3d.html, one offline file

Two looks are offered, and the map is the same for both: Neumorph (the default, a stack of soft trays)
and Atelier (a tower of glass floors, parts on rings, ink on paper). If the user asks for a style, pass
it, for example `--style atelier`; otherwise leave the default.

Open it in a browser if you have one, and check:
- Does the first screen tell a newcomer what this repository is (title, tagline, layer names)?
- Is any part a junk drawer (a grab bag with no single job)?
- Does each tour step match what the code does? Re-read the cited functions.
- Select the busiest part: can you defend every route it lights?

Headless review works: the page exposes `window.__r3d` (`state()`, `links()`, `labelMetrics()`,
`seating()`, `wiring()`), and URL hashes such as `#select=<id>`, `#tour=2.3` and `#theme=dark` open a
given view (`#lang=en` reads a translated map in English). Fix the map until the review passes.

**9. Hand over.** Write authored text in the user's language and set `repo.lang`. If the page will be
read in another language too, add it under `translations.<lang>` (docs/schema.md, "Translations"):
the same text restated per id, each within the budget of the text it restates, so English usually
needs compressing rather than translating word for word. The page then shows a language switch and
opens in the reader's browser language when the map has it. Report:
- the output path, and the commit the map was grounded on;
- the coverage figure and the lints left standing, each with why it is true;
- the three claims you are least sure of, with what would settle them.

When a `repo_map.json` already exists, update it: keep ids stable, run `check` to see what drifted,
then `derive` and change only what the code changed.

## Errors and what to do

| Code | Meaning | Do this |
|---|---|---|
| `schema.unknown_key`, `schema.missing_key`, `schema.type` | Shape is wrong | Compare with `references/schema.md`; `path` names the spot |
| `schema.match` | `match` under 3 characters or spans lines | Copy a longer single-line fragment |
| `budget.label`, `budget.edge_label` | Label over 24 (edge 40) columns | Shorten; say more in `summary` |
| `budget.text` | Summary 200, tagline 120, purpose 400, step body 320, responsibility 120 | Count before writing; cut words, not facts |
| `budget.top_nodes`, `budget.children` | Over 12 parts; or exactly 1 child | Group into children; a part has 0 or 2 to 12 children |
| `struct.child_path_outside` | A child path is not inside a parent path | See the first pitfall below |
| `struct.empty_layer` | A layer has no part | Remove the layer or move a part onto it |
| `struct.external_unlinked` | An external with no authored link | Cite the call, or drop the external |
| `struct.ancestor_link`, `struct.duplicate_edge` | Link to own ancestor; same `(from, to, kind)` twice | Link the siblings instead; keep one |
| `secret.credential` | `match` or `note` looks like a key | Cite another line; never copy secrets |
| `ground.match_not_found`, `ground.line_range` | The text is not within two lines of `line` | `grep -n` again; the line moved |
| `ground.path_missing`, `ground.path_empty` | A path does not exist, or owns no listed file | Fix the path; ignored files are not listed |
| `ground.coverage` | Under 90 % of source files owned or unmapped | Map them, or add `repo.unmapped` entries with reasons |
| `drift.derived` | (`check`) derived fields are stale | Run `derive`, then re-read the claims it touches |
| `usage`, `io` | Exit 2: bad flag or path | Read `message`; nothing was checked |

Lints are warnings. `lint.inversion`: a `call` or static link from a lower layer to a higher one;
keep it if the coupling is real and say why in the report, or reconsider the layer. `lint.unlinked`:
a part with no link at all. `lint.junk_drawer`: a childless part with over half the source.
`lint.vague_label`: `utils`, `common`, `shared`, `helpers`, `misc` and friends; name the content
("Constants and events"). `lint.tour_without_entry`: no step reaches a part with an entry point.
`lint.crowded_layer`: more than six parts on one layer.

## Pitfalls met on real repositories

These are the mistakes made while mapping Poetry, Typst and Excalidraw:

- **A child owns part of its parent, never all of it.** A child's path must lie strictly below one of
  its parent's paths, except that a parent with several paths (`[a/, b/]`) may have a child owning one
  of them whole (`a/`). A parent with the single path `a/` cannot have a child owning `a/`: give the
  children subdirectories (`a/src/`), or drop the children.
- **Summaries run long.** Several first drafts broke the 200-character limit. Write tight, then check.
- **Static edges carry no evidence.** `derive` appends `{from, to, kind: "static", weight}` edges and
  rewrites them on every run. A script that edits authored edges must skip `kind == "static"`.
- **`data` points along the flow.** "Kit reads files from disk" is `disk → kit` as data, or
  `kit → disk` as a call; it is not `kit → disk` as data. A `data` link is never linted and does not
  count for `--suggest-layers`, so a wrong direction slips through unnoticed.
- **Tours must be checked line by line.** Drafts claimed that PyPI is always consulted last (it is
  only added when no primary source is configured), that a stale lock file is re-solved (it is an
  error), and that pip installs the packages (wheels are unpacked by pypa/installer). Each was
  plausible and wrong. Read the function before writing the sentence, especially about order,
  fallbacks and failure.
- **Inversions from type imports are real couplings.** A type, an exception class or a shared
  `types.ts` imported up the stack shows as a static edge and a lint. Do not move parts to hide it.
  Keep the frame if it is right, and list the standing lints with the coupling behind each. Putting the
  sub-parts of one tightly coupled package on the same layer avoids a lint per sub-part.
- **Runtime wiring is invisible to the scanner.** Typst's phases call each other through a table of
  function pointers; its compiler reads files through a `World` trait object. Cite the call site
  (`(engine.library.routines.realize)(`) and say in the note where the pointer is filled in.
- **A stray file breaks coverage.** A shell hook (`.husky/pre-commit`) or a build script counts as
  source. Unmap it with a reason rather than inventing a part for it.
- **Committed config can hold credentials.** An `.env.production` with a public API key is still not
  something to quote. Cite the variable name.
- **Pre-check citations before `validate`.** A ten-line script that opens each cited file and looks for
  `match` within two lines of `line` saves whole rounds of the fix loop.
- **The scanner's own blind spots.** Check `coverage.languages` for files read by no extractor (SCSS,
  HTML), and leads that are noise (a regular expression mentioning `SQS` is a `queue` lead). Leads
  are where to look, never conclusions.
