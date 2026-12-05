"""Regressions found by running repo3d end to end on real repositories (see examples/README.md).

Each test builds a small tree that reproduces one case; none of them reads a real repository.
"""
from __future__ import annotations

import os

from repo3d import extractors as X
from repo3d import scan


def make_tree(root, files: dict[str, str]) -> str:
    for rel, text in files.items():
        full = os.path.join(str(root), *rel.split("/"))
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(text)
    return str(root)


def scan_tree(root) -> dict:
    return scan.build_scan(scan.analyse(str(root)))


# ---------------------------------------------------------------------------------------------
# A packaging tool keeps a hundred sample projects under tests/fixtures/, each with its own
# pyproject.toml (python-poetry/poetry). They are test data, not units of the repository.

POETRY_LIKE = {
    "pyproject.toml": '[project]\nname = "packer"\ndependencies = ["build (>=1)", "requests"]\n'
                      '[project.scripts]\npacker = "packer.cli:main"\n',
    "src/packer/cli.py": "from packer.solver import solve\nimport build\n\ndef main():\n    solve()\n",
    "src/packer/solver/__init__.py": "from packer.repos import pypi\n\ndef solve():\n    return pypi\n",
    "src/packer/repos/__init__.py": "",
    "src/packer/repos/pypi.py": "import requests\n",
    "tests/test_cli.py": "from packer.cli import main\n",
    "tests/fixtures/sample_project/pyproject.toml": '[tool.poetry]\nname = "sample-project"\n',
    "tests/fixtures/sample_project/build.py": "print('a fixture that happens to be called build')\n",
    "tests/fixtures/other/pyproject.toml": '[project]\nname = "other"\ndependencies = ["sample-project"]\n',
    "tests/fixtures/other/other/__init__.py": "",
}


def test_fixture_manifests_are_not_units(tmp_path):
    doc = scan_tree(make_tree(tmp_path, POETRY_LIKE))
    ids = {u["id"] for u in doc["units"]}
    assert not any(i.startswith("tests/fixtures") for i in ids), ids
    assert doc["excluded"]["fixture_manifests"] == 2
    assert doc["coverage"]["manifests"] == {"python": 1}
    # with one real package left, the scanner splits it into directory units for the author
    assert {"src/packer/solver", "src/packer/repos"} <= ids


def test_fixture_manifest_that_a_workspace_lists_is_kept(tmp_path):
    root = make_tree(tmp_path, {
        "Cargo.toml": '[workspace]\nmembers = ["crates/*", "tests"]\n',
        "crates/core/Cargo.toml": '[package]\nname = "core"\n',
        "crates/core/src/lib.rs": "pub fn f() {}\n",
        "crates/cli/Cargo.toml": '[package]\nname = "cli"\n[dependencies]\ncore = { path = "../core" }\n',
        "crates/cli/src/main.rs": "use core::f;\nfn main() { f(); }\n",
        "tests/Cargo.toml": '[package]\nname = "suite"\n[dependencies]\ncore = { path = "../crates/core" }\n',
        "tests/src/main.rs": "fn main() {}\n",
        "tests/fixtures/demo/Cargo.toml": '[package]\nname = "demo"\n',
        "tests/fixtures/demo/src/lib.rs": "\n",
    })
    doc = scan_tree(root)
    ids = {u["id"] for u in doc["units"]}
    assert "tests" in ids and "tests/fixtures/demo" not in ids
    assert doc["excluded"]["fixture_manifests"] == 1


def test_production_import_never_resolves_into_a_test_fixture(tmp_path):
    an = scan.analyse(make_tree(tmp_path, POETRY_LIKE))
    bad = [r for r in an.refs if not r.test and an.files[r.dst].cls == "test"]
    assert bad == []
    assert any(r.src == "src/packer/cli.py" and r.dst == "src/packer/solver/__init__.py" for r in an.refs)
    names = {e["name"] for e in scan.build_scan(an)["external_deps"]}
    assert "build" in names, "the unresolved `import build` is the PyPI package"


def test_external_dependency_spellings_are_merged(tmp_path):
    root = make_tree(tmp_path, {
        "Cargo.toml": '[package]\nname = "app"\n[dependencies]\nrustc-hash = "2"\n',
        "src/main.rs": "use rustc_hash::FxHashMap;\nfn main() {}\n",
        "py/pyproject.toml": '[project]\nname = "tool"\ndependencies = ["requests-toolbelt", "ns-core"]\n',
        "py/src/ns/app/__init__.py": "import requests_toolbelt\nfrom ns.core.thing import Thing\n",
    })
    ext = {(e["name"], e["ecosystem"]): e for e in scan_tree(root)["external_deps"]}
    names = [n for n, _ in ext]
    assert "rustc-hash" in names and "rustc_hash" not in names
    assert ext[("rustc-hash", "cargo")]["files"] == 1, "declared and imported spellings are one dependency"
    assert "requests-toolbelt" in names and "requests_toolbelt" not in names
    # `ns` is this repository's own (namespace) package: `ns.core` is the external ns-core
    assert "ns" not in names
    assert ext[("ns-core", "python")]["files"] == 1


def test_runtime_leads_skip_prose_comments_and_threads():
    noise = "\n".join([
        "/// Update the module's name.",
        "// join the heights from previous regions",
        "# delete from the cache when done",
        "let msg = \"Update the counter\";",
        "args.consume(n)?;",
        "this.subscribe(listener);",
        "std::thread::spawn(move || work());",
        "rayon::spawn(move || work());",
        "let err = clap::Command::new(\"typst\");",
        "option(\"lock\", None, \"Do not perform operations (only update the lockfile).\")",
    ])
    assert X.find_leads("a.rs", noise) == []
    real = "\n".join([
        'cur.execute("SELECT id FROM users WHERE id = ?")',
        'db.query(`update orders set paid = 1`)',
        "UPDATE accounts SET balance = 0",
        "const proc = cp.spawn('cargo', ['build'])",
        "let out = Command::new(\"git\").output();",
        "await queueClient.publish(msg)",
        "const ws = new WebSocket(url)",
        "import socketIOClient from \"socket.io-client\";",
    ])
    kinds = [k for _, _, k, _ in X.find_leads("a.ts", real)]
    assert kinds == ["sql table", "sql table", "sql table", "exec", "exec", "queue", "http client", "http client"]


# ---------------------------------------------------------------------------------------------
# A Cargo workspace lists `docs` as a member: a crate that generates the documentation site
# (typst/typst). Its code is source; code elsewhere under docs/ stays documentation.

def test_workspace_member_under_docs_is_source(tmp_path):
    root = make_tree(tmp_path, {
        "Cargo.toml": '[workspace]\nmembers = ["crates/*", "docs"]\n',
        "crates/core/Cargo.toml": '[package]\nname = "core"\n',
        "crates/core/src/lib.rs": "pub fn compile() {}\n",
        "docs/Cargo.toml": '[package]\nname = "site"\n[dependencies]\ncore = { path = "../crates/core" }\n',
        "docs/src/main.rs": "use core::compile;\nfn main() { compile(); }\n",
        "docs/examples/snippet.rs": "fn example() {}\n",
        "guide/docs/demo.rs": "fn demo() {}\n",
    })
    doc = scan_tree(root)
    ids = {u["id"]: u for u in doc["units"]}
    assert "docs" in ids and ids["docs"]["files"]["source"] == 2
    assert any(l["from"] == "docs" and l["to"] == "crates/core" and not l["test_only"] for l in doc["links"])
    an = scan.analyse(root, light=True)    # validate --root sees the same source files
    assert an.files["docs/src/main.rs"].cls == "source"
    assert an.files["guide/docs/demo.rs"].cls == "docs"


# ---------------------------------------------------------------------------------------------
# A front-end monorepo keeps its test harness at the root: setupTests.ts and vitest.config.mts
# (excalidraw/excalidraw). They exist only for the tests and are classified as tests.

def test_test_harness_files_are_tests():
    for name in ("setupTests.ts", "setup-tests.js", "jest.setup.js", "vitest.config.mts",
                 "playwright.config.ts", "src/setupTests.tsx"):
        assert X.classify(name, b"import x from 'y';\n")[0] == "test", name
    for name in ("vite.config.mts", "Setup.ts", "setup.py", "Latest.java", "src/setup.ts"):
        assert X.classify(name, b"import x from 'y';\n")[0] != "test", name


# ---------------------------------------------------------------------------------------------
# The committed example maps stay valid as the schema and validator change.

def test_example_maps_validate():
    import glob
    import json

    from repo3d import schema
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    maps = sorted(glob.glob(os.path.join(here, "examples", "*", "repo_map.json")))
    assert len(maps) >= 3
    for path in maps:
        with open(path, encoding="utf-8") as fh:
            rep = schema.validate(json.load(fh))
        assert rep.ok, (path, rep.errors)


# ---------------------------------------------------------------------------------------------
# src/poetry/ is a namespace package (no __init__.py) under a declared src/ root, with its own
# subpackages called json/ and toml/. `import json` is the standard library and `import toml` the
# PyPI package; only `poetry.json` and `poetry.toml` are the repository's own.

def test_namespace_package_is_not_an_import_root(tmp_path):
    root = make_tree(tmp_path, {
        "pyproject.toml": '[project]\nname = "pkg"\ndependencies = ["toml"]\n',
        "src/pkg/app.py": "import json\nimport toml\nfrom pkg.json import loads\nfrom pkg.toml import dumps\n",
        "src/pkg/json/__init__.py": "def loads(s):\n    return s\n",
        "src/pkg/toml/__init__.py": "def dumps(d):\n    return d\n",
    })
    an = scan.analyse(root)
    lines = sorted(r.line for r in an.refs if r.src == "src/pkg/app.py")
    assert lines == [3, 4], [(r.line, r.dst) for r in an.refs]
    names = {e["name"] for e in scan.build_scan(an)["external_deps"]}
    assert "toml" in names and "json" not in names


# ---------------------------------------------------------------------------------------------
# Real dependency graphs are full of light back-edges (a type imported up the stack); condensing
# them folded poetry into a single suggested layer. `--suggest-layers` now sets the lightest edge of
# each cycle aside and reports it.

def test_break_cycles_sets_aside_the_lightest_edge():
    from repo3d import derive
    nodes = ["cli", "core", "types", "a", "b"]
    edges = {("cli", "core"), ("core", "types"), ("types", "cli"), ("a", "b"), ("b", "a")}
    weights = {("cli", "core"): 10, ("core", "types"): 8, ("types", "cli"): 1, ("a", "b"): 2, ("b", "a"): 2}
    kept, aside = derive.break_cycles(nodes, edges, weights)
    assert aside == [("types", "cli")], "the lightest edge of a cycle whose weights differ"
    assert {("a", "b"), ("b", "a")} <= kept, "a cycle of equal weights is left whole"
    layers = derive.suggest_layers(nodes, kept, linked_by=edges)
    order = {m: i for i, layer in enumerate(layers) for m in layer["members"]}
    assert order["cli"] < order["core"] < order["types"]
    assert order["a"] == order["b"]


def test_suggest_layers_reports_what_it_set_aside(tmp_path):
    from repo3d import cli
    root = make_tree(tmp_path, {
        "package.json": '{"name": "root", "private": true, "workspaces": ["packages/*"]}\n',
        "packages/app/package.json": '{"name": "app", "dependencies": {"core": "*"}}\n',
        "packages/app/index.js": "import { run } from 'core';\nimport { a } from 'core/a';\nimport { b } from 'core/b';\nrun();\n",
        "packages/core/package.json": '{"name": "core", "dependencies": {"app": "*"}}\n',
        "packages/core/index.js": "export function run() {}\n",
        "packages/core/a.js": "export const a = 1;\n",
        "packages/core/b.js": "import { version } from 'app/version';\nexport const b = version;\n",
        "packages/app/version.js": "export const version = 1;\n",
    })
    res, code = cli.run(["derive", "--root", root, "--suggest-layers"])
    assert code == 0, res
    out = res["outputs"]
    order = {m: i for i, layer in enumerate(out["suggested_layers"]) for m in layer["members"]}
    assert order["packages/app"] < order["packages/core"]
    assert {"from": "packages/core", "to": "packages/app"} in [{k: s[k] for k in ("from", "to")} for s in out["set_aside"]]


def test_suggest_layers_ignores_the_direction_of_data_links(tmp_path):
    """A `data` link points along the flow (the store hands deltas up to the editor); only `call`
    links and static imports say which side depends on the other."""
    from repo3d import derive
    root = make_tree(tmp_path, {
        "ui/app.py": "def main():\n    pass\n",
        "store/store.py": "def commit():\n    pass\n",
    })
    ev = lambda line: {"path": "ui/app.py", "line": line, "match": "def main():"}   # noqa: E731
    doc = {"schema_version": 2, "repo": {"name": "t"}, "layers": [{"id": "l", "label": "L"}],
           "nodes": [{"id": "ui", "label": "UI", "layer": "l", "paths": ["ui/"]},
                     {"id": "store", "label": "Store", "layer": "l", "paths": ["store/"]}],
           "edges": [{"from": "ui", "to": "store", "kind": "call", "evidence": ev(1)},
                     {"from": "store", "to": "ui", "kind": "data", "evidence": ev(1)}],
           "tours": [{"title": "t", "steps": [{"title": "a", "body": "b", "focus": ["ui"]}, {"title": "a", "body": "b", "focus": ["store"]}]}]}
    sug = derive.suggest(doc, root)
    order = {m: i for i, layer in enumerate(sug["layers"]) for m in layer["members"]}
    assert order["ui"] < order["store"]
    assert sug["set_aside"] == []
