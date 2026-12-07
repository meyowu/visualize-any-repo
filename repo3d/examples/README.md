# Examples

Four maps of real, unrelated public repositories, each of a different archetype, written by
following the workflow in `../SKILL.md`. Each directory holds the map (`repo_map.json`, derived and
validated against the commit below), `screenshot.jpg` (the default view) and `screenshot-selected.jpg`
(the busiest part selected), and `screenshot-atelier.jpg` (the default view in the Atelier style). The built pages are not committed; rebuild them with the command given,
run from `repo3d/`. To ground a map again, clone the repository at the commit and run
`repo3d check --root <clone> examples/<name>/repo_map.json`.

**Poetry** (CLI tool), https://github.com/python-poetry/poetry at commit
`3cc663a738522c90dc2b50fcadc74e39ada4b73a`. A Python command-line tool of about 190 source files:
commands that build a project model, a PubGrub solver, an installer and package sources. Chosen
because its runtime links (PyPI, the target interpreter, git, the keyring) are invisible to imports,
and because its test fixtures hold over a hundred sample `pyproject.toml` files.
Rebuild: `PYTHONPATH=src python3 -m repo3d build examples/poetry/repo_map.json --out examples/poetry`

**Typst** (Language toolchain), https://github.com/typst/typst at commit
`695ff9bbe3b5f24a28e57d147338c1cfc6f967b2`. A Rust compiler of 17 crates in a Cargo workspace, about
400 source files. Chosen for its phase structure (parse, evaluate, realize and lay out, export) and
because its phases call each other through a table of function pointers that no import shows.
Rebuild: `PYTHONPATH=src python3 -m repo3d build examples/typst/repo_map.json --out examples/typst`

**Excalidraw** (Application), https://github.com/excalidraw/excalidraw at commit
`4372494df0805507ec302026cdc69ae76b9304dc`. A TypeScript and React monorepo of about 720 source files:
the embeddable editor package, small model packages, and the excalidraw.com app with encrypted live
collaboration. Chosen because one package holds two thirds of the code and must be split by domain,
and because the app talks to six outside services that only the code reveals.
Rebuild: `PYTHONPATH=src python3 -m repo3d build examples/excalidraw/repo_map.json --out examples/excalidraw`

**SGLang** (Service system), https://github.com/sgl-project/sglang at commit
`291fbfccf25aa22cf2237de75536bd8eb658bb38`. An inference server for large language and multimodal
models, about 6,000 source files, mostly Python with Rust, C++ and CUDA: a Rust router in front of many
engines, the serving frontends, an engine of three cooperating processes (tokenizer, scheduler,
detokenizer), the KV cache and the kernels. Chosen for its size, because the processes talk over ZMQ
sockets that no import shows, and because the map is written in Chinese with an English translation
(`translations`); the screenshots show the English text (`#lang=en`).
Rebuild: `PYTHONPATH=src python3 -m repo3d build examples/sglang/repo_map.json --out examples/sglang`
