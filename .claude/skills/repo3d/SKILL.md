---
name: repo3d
description: >-
  Turn any code repository into one offline, interactive 3D architecture explorer with guided tours
  (repo3d: layers as a stack of soft trays, parts as controls, links wired as shared rails and risers).
  Use this skill whenever the user wants to visualize, map, diagram or explain how a codebase fits
  together, wants onboarding material or an architecture overview for a repository, mentions repo3d or
  "the 3D repo skill", or wants to build, continue, test or review the repo3d tool itself. The repo3d
  tool is built from the specification bundled here; if it does not exist yet in the workspace, this
  skill is how it gets built.
---

# repo3d

repo3d turns a locally cloned repository into a single HTML file that works offline: a 3D picture of
the repository's architecture (5 to 120 named parts on 1 to 6 layers, the links between them, where to
look in the real files) with guided tours for newcomers.

Three owners meet in one file, `repo_map.json`. A scanner owns the facts (files, lines, imports). An
author, usually you, owns the meaning (what the parts are, how they talk, why). A fixed template owns
the look. Keeping them apart is the whole design: it is why the output can be trusted (every claim cites
code that is checked) and why two repositories look like the same product.

This skill bundles the full specification and a reference implementation of the look:

| File | What it is | When to read it |
|---|---|---|
| `references/spec.md` | The build prompt: model, CLI, schema, studio requirements, the style, tests, milestones. About 800 lines with a contents list at the top. | Before building anything; and §2, §5 and §10 before authoring a map |
| `assets/reference/neumorph.html` | The built reference page. Opens from `file://`, no network. | To see the target look and behaviour |
| `assets/reference/style-neumorph.js` | The style: tokens, light, the stack, the eight controls, the wiring plan | When building the studio; port it, do not redesign it |
| `assets/reference/core.js`, `core.css` | A preview engine and its chrome: camera, labels, inspector, tours | Same; a preview, not the product (see spec §8.10) |
| `assets/reference/samples.js` | Five sample maps in the schema's shape, one deliberately dense | As examples of good maps and as seeds for test fixtures |
| `assets/reference/shell.html` | The page the reference is assembled into | To see how the pieces are inlined |
| `assets/reference/vendor/` | The pinned three.js bundle, its SHA-256 and licence | Vendor it into the tool as is; it is the bundle spec §6 asks for |

## First, find out which situation you are in

The tool is not published anywhere. Do not `pip install repo3d` or `uvx repo3d` from a public index: a
package of that name there is someone else's. Look in the workspace instead.

1. **The tool exists and works.** A `repo3d` command is on the path, or the workspace has a source tree
   with `src/repo3d/cli.py` whose tests pass. Go to *Map a repository*.
2. **The tool is partly built.** There is a source tree but milestones are missing or tests fail. Go to
   *Build the tool* and resume at the first milestone that is not green.
3. **Nothing exists yet.** Say so plainly before doing anything else: the user may have asked for a
   picture of their repository and building the tool first is days of agent work, not minutes. Tell
   them what exists (the specification and the look, both final) and what does not (the tool), and
   start the build only once they have said to. If they only want to see the look, open or send them
   `assets/reference/neumorph.html`.

## Build the tool

Read `references/spec.md` from start to finish before writing code. Its sections interlock: the
budgets in §5 are what make the layout in §8 fit, the hooks in §9 are what make §7 testable, and the
wiring rule in §7.2 only makes sense with the geometry in §8.6. Skimming produces a tool that passes
its own tests and misses the point.

Work in the order of spec §11, and do not start a milestone while the previous one has failing tests.
The order is chosen so that every later stage has something real to stand on:

1. Schema document, fixture maps, validator
2. Scanner (manifests, then imports) with fixture repositories, signals, coverage
3. Derive, build, audit, vendor pinning, content security policy
4. Studio core: the stack, parts, the wiring plan and buses, inspector, themes, QA hooks
5. Label engine, camera ownership, tours
6. Drill-down, shelves, search, keyboard, URL state, the flat SVG view, DOM outline
7. The full browser suite on every fixture; stress and minimal cases; the performance budget
8. Card, the tool's own `SKILL.md`, README with screenshots

Things that matter more than they look, and why:

- **The look is decided.** Port `assets/reference/style-neumorph.js` and the chrome rules of spec §8.
  One material, one accent, one signal colour, raised or pressed, focus by accent instead of fading.
  Each of these was arrived at by trying the alternative (spec Appendix B); a "small improvement" to
  the palette or an extra colour per role undoes the style.
- **Links are wired as buses**, never strung from part to part. This is the difference between a map
  that stays readable at sixty links and a thicket. Spec §7.2 says what a bus means; §8.6 gives the
  plan step by step.
- **The template never learns about a repository.** If one repository looks wrong, fix its map or fix
  the engine for everyone. A template edited for one repository quietly breaks the promise that the
  output is the same product everywhere.
- **No evidence, no claim.** The validator checks that a cited line really contains the cited text. Do
  not weaken that check to get a fixture through; fix the fixture.
- **Offline is enforced by the browser**, through the content security policy in the output, and the
  build is byte-for-byte repeatable. Both are tested; neither is optional.
- **The reference is a preview.** Spec §8.10 lists what it shows and what is only specified (the open
  part, shelves, the flat view, the card, instanced wiring). Where the reference's look and the spec
  disagree, the reference wins; where its behaviour and spec §7 disagree, the spec wins.

At the end of each working session report: which milestones are green, which tests fail and why, every
place the build departs from the specification with the reason, and what comes next.

## Map a repository

Once the tool exists, this is the everyday use. The tool's own `SKILL.md` (spec §10) is the full
workflow; in short:

1. **Orient.** Read the README, the top-level manifests and the directory listing. Run `repo3d scan`.
   Read `coverage` and `warnings` first: they say how far the static picture can be trusted.
2. **Choose the frame.** Pick the archetype and name 1 to 6 layers, surface to foundation, in the
   project's own words (presets in spec §2.1).
3. **Name the parts.** 5 to 12 top-level parts in the language a maintainer would use at a whiteboard,
   each owning real paths and given one of the eight roles (spec §2.2). Split anything over about a
   third of the repository into children. Say what is deliberately left out.
4. **Find the links static analysis missed.** Work through `isolated_units` and `runtime_leads`. Open
   the file, confirm the link, record `path`, `line` and `match`. A link you cannot cite is left out,
   not softened.
5. **Place the outside world.** Up to 8 external systems the code really talks to, each with a cited
   link.
6. **Write tours.** One is required: the main path through the system (a request, a build, a training
   run, a control loop). Each step is two or three sentences and lights up 1 to 4 parts.
7. **Close the loop.** `repo3d derive`, then `repo3d validate --root`. Fix each error by correcting or
   removing the claim. Stop after five rounds and report what remains.
8. **Build and review.** `repo3d build`, open the file, and check: does the first screen tell a
   newcomer what this repository is; is any part a junk drawer; does the tour match the code; select
   the busiest part and check that every route it lights is a link you can defend.
9. **Hand over.** Give the output path, the three least certain claims, the lints left standing and the
   coverage figure. Write the map's text in the user's language and set `repo.lang`.

When a `repo_map.json` already exists, update it rather than starting again: keep ids stable, run
`repo3d check` to find what drifted, and change only what the code changed.
