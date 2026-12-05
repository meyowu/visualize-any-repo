# repo3d schema and contracts

This file is normative. `PROMPT.md` at the repository root (the build prompt) says why; this file says
exactly what. The two sections below, **Fields written by `derive`** and **Template contract**, are the
seams between the Python side and the studio. They are fixed: extend this document around them, do not
change them without changing both sides.

## Authored fields

The authored shape of `repo_map.json` is the one in `PROMPT.md` §5 (`schema_version`, `repo`, `layers`,
`nodes`, `externals`, `edges`, `tours`), with the budgets, grounding rules, structural rules and lints
given there. (To be written out in full here: every key, type, limit and error code.)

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

| Marker | In | Replaced by |
|---|---|---|
| `__LANG__` | `shell.html`, `card.html` | `repo.lang`, default `en` |
| `__TITLE__` | `shell.html`, `card.html` | `repo.name` + ` · repo3d`, HTML-escaped |
| `/*__CSS__*/` | `shell.html` | `studio.css` |
| `__REPO_MAP__` | `shell.html`, `card.html` | the map as JSON with sorted keys, with `<`, `>`, `&`, U+2028 and U+2029 written as `<`, `>`, `&`, ` `, ` ` |
| `/*__THREE__*/` | `shell.html` | the vendored three.js bundle, after its SHA-256 has been checked; the empty string with `build --no-three` |
| `/*__ENGINE__*/` | `shell.html` | `engine.js` |
| `/*__STYLE__*/` | `shell.html` | `style.js` |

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
- The source audit of `PROMPT.md` §6 runs over `shell.html`, `studio.css`, `engine.js`, `style.js` and
  `card.html`. The vendored bundle is pinned by hash and not audited.
