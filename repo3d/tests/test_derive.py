"""Milestone 3a: derive writes exactly the derived fields, idempotently; --suggest-layers; check."""
from __future__ import annotations

import copy
import json
import os

import pytest

from conftest import MAPS, git_init, load_map, run_cli
from repo3d import derive as D
from repo3d import scan, schema
from repo3d.scan import FileInfo
from repo3d.textutil import dumps_file

TREE = {
    "app/main.py": "from lib import util\nimport lib.core.engine\n\n\ndef main():\n    util.go()\n",
    "app/cli.py": "from lib import util\n\n\ndef cli():\n    util.go()\n",
    "app/run.sh": "#!/bin/sh\necho hi\n",
    "lib/__init__.py": "",
    "lib/util.py": "from lib.core import engine\n\n\ndef go():\n    engine.run()\n",
    "lib/glue.py": "from lib.core import engine\n",
    "lib/core/__init__.py": "",
    "lib/core/engine.py": "from lib import util\n\n\ndef run():\n    return 1\n",
    "tests/test_main.py": "import app.main\nfrom lib import util\n",
    "docs/index.md": "# Doc\n",
}

MAP = {
    "schema_version": 2,
    "repo": {"name": "tiny", "lang": "en"},
    "layers": [{"id": "top", "label": "Top"}, {"id": "base", "label": "Base"}],
    "nodes": [
        {"id": "app", "label": "Application", "layer": "top", "paths": ["app/"],
         "entry_points": [{"path": "app/main.py", "line": 5, "match": "def main():", "label": "main()"}]},
        {"id": "lib", "label": "Library", "layer": "base", "role": "library", "paths": ["lib/"], "children": [
            {"id": "core", "label": "Engine", "role": "service", "paths": ["lib/core/"]},
            {"id": "helpers", "label": "Helpers", "paths": ["lib/util.py", "lib/__init__.py"]},
        ]},
        {"id": "checks", "label": "Checks", "layer": "base", "paths": ["tests/"]},
    ],
    "edges": [
        {"from": "app", "to": "lib", "kind": "call", "label": "runs the engine",
         "evidence": {"path": "app/main.py", "line": 6, "match": "util.go()"}},
        {"from": "checks", "to": "app", "kind": "static", "weight": 99},
    ],
    "tours": [{"title": "Start", "steps": [
        {"title": "Entry", "body": "main() starts here.", "focus": ["app"]},
        {"title": "Engine", "body": "The engine does the work.", "focus": ["core"]}]}],
}


@pytest.fixture
def tiny(tmp_path):
    root = tmp_path / "tiny"
    for rel, text in TREE.items():
        p = root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
    return str(root)


def nodes_by_id(doc):
    out = {}

    def walk(ns):
        for n in ns:
            out[n["id"]] = n
            walk(n.get("children") or [])
    walk(doc["nodes"])
    return out


def strip_derived(doc):
    d = copy.deepcopy(doc)
    d["repo"].pop("revision", None)
    d["repo"].pop("stats", None)
    for n in nodes_by_id(d).values():
        n.pop("stats", None)
        if n.pop("role_inferred", None):
            n.pop("role", None)
    d["edges"] = [e for e in d.get("edges", []) if e["kind"] != "static"]
    return d


# ---------------------------------------------------------------------------------------------

def test_static_edges(tiny):
    out = D.derive(MAP, tiny)
    static = [e for e in out["edges"] if e["kind"] == "static"]
    assert static == [
        {"from": "app", "to": "core", "kind": "static", "weight": 1},
        {"from": "app", "to": "helpers", "kind": "static", "weight": 2},
        {"from": "core", "to": "helpers", "kind": "static", "weight": 1},
        {"from": "helpers", "to": "core", "kind": "static", "weight": 1},
    ]
    # lib/glue.py (owned by 'lib') -> lib/core (its descendant) is not an edge; test files never count.
    assert not any(e["from"] in ("lib", "checks") or e["to"] == "lib" for e in static)


def test_authored_edges_kept_first_and_old_static_edges_replaced(tiny):
    out = D.derive(MAP, tiny)
    assert out["edges"][0] == MAP["edges"][0]
    assert all(e["kind"] == "static" for e in out["edges"][1:])
    assert {"from": "checks", "to": "app", "kind": "static", "weight": 99} not in out["edges"]


def test_stats_roll_up(tiny):
    out = D.derive(MAP, tiny)
    rs = out["repo"]["stats"]
    assert rs["files"] == 8 and rs["test_files"] == 1
    assert rs["lines"] == sum(t.count("\n") for p, t in TREE.items() if p.endswith((".py", ".sh")) and not p.startswith("tests/"))
    assert [l["name"] for l in rs["languages"]] == ["Python", "Shell"]
    assert abs(sum(l["share"] for l in rs["languages"]) - 1) < 0.01
    n = nodes_by_id(out)
    assert n["lib"]["stats"]["files"] == 5
    assert n["core"]["stats"]["files"] == 2
    assert n["helpers"]["stats"]["files"] == 2
    assert n["app"]["stats"]["files"] == 3
    assert n["checks"]["stats"] == {"files": 0, "lines": 0, "test_files": 1, "languages": []}


def test_languages_fold_into_other():
    files = [FileInfo(f"f{i}.x", "source", f"Lang{i}", 10, lines=10 * (9 - i)) for i in range(8)]
    st = D.stats_for(files)
    assert len(st["languages"]) == 6
    assert [l["name"] for l in st["languages"]][:5] == [f"Lang{i}" for i in range(5)]
    assert st["languages"][5]["name"] == "Other"
    total = sum(10 * (9 - i) for i in range(8))
    assert st["languages"][5]["share"] == round(10 * (4 + 3 + 2) / total, 3)


def test_stats_use_file_counts_when_no_lines():
    files = [FileInfo("a.py", "source", "Python", 0), FileInfo("b.go", "source", "Go", 0), FileInfo("c.go", "source", "Go", 0)]
    st = D.stats_for(files)
    assert st["languages"] == [{"name": "Go", "share": 0.667}, {"name": "Python", "share": 0.333}]


def test_roles(tiny):
    out = D.derive(MAP, tiny)
    n = nodes_by_id(out)
    assert n["app"]["role"] == "interface" and n["app"]["role_inferred"] is True
    assert n["lib"]["role"] == "library" and "role_inferred" not in n["lib"]
    assert n["core"]["role"] == "service" and "role_inferred" not in n["core"]
    assert n["checks"]["role_inferred"] is True and n["checks"]["role"] in schema.ROLES


def test_infer_role_by_words_and_language():
    assert D.infer_role({"paths": ["db/migrations/"]}, []) == "storage"
    assert D.infer_role({"paths": ["proto/"]}, []) == "contract"
    assert D.infer_role({"paths": ["infra/"]}, []) == "platform"
    assert D.infer_role({"paths": ["x/"]}, [FileInfo("x/a.sql", "source", "SQL", 1)]) == "storage"
    assert D.infer_role({"paths": ["x/"]}, []) == "library"


def test_derive_is_idempotent_and_leaves_authored_fields(tiny):
    once = D.derive(MAP, tiny)
    twice = D.derive(once, tiny)
    assert dumps_file(once) == dumps_file(twice)
    assert D.changed_fields(once, twice) == []
    assert strip_derived(once) == strip_derived(MAP) | {"edges": [MAP["edges"][0]]}
    assert MAP["edges"][1]["weight"] == 99, "the input must not be modified"
    assert schema.validate(once, root=tiny).ok


def test_reviewed_role_is_kept(tiny):
    once = D.derive(MAP, tiny)
    n = nodes_by_id(once)["app"]
    n["role"] = "service"
    del n["role_inferred"]          # the author reviewed it
    again = D.derive(once, tiny)
    assert nodes_by_id(again)["app"]["role"] == "service" and "role_inferred" not in nodes_by_id(again)["app"]


def test_revision(tiny):
    assert D.derive(MAP, tiny)["repo"]["revision"] is None
    rev = git_init(tiny)
    assert D.derive(MAP, tiny)["repo"]["revision"] == rev


def test_repo_root_scopes_repo_stats(tiny):
    doc = copy.deepcopy(MAP)
    doc["repo"]["root"] = "lib"
    assert D.derive(doc, tiny)["repo"]["stats"]["files"] == 5


def test_fixture_maps_derive_cleanly(map_root):
    for name in ("sample.json", "archetype-toolchain.json", "archetype-monorepo.json"):
        root = map_root(name)
        doc = load_map(name)
        out = D.derive(doc, root)
        assert schema.validate(out, root=root).ok, name
        assert any(e["kind"] == "static" for e in out["edges"]), name


# ---------------------------------------------------------------------------------------------
# --suggest-layers

def test_suggest_layers_chain_and_cycle():
    layers = D.suggest_layers(["a", "b", "c", "d"], {("a", "b"), ("b", "c"), ("c", "b")})
    members = [l["members"] for l in layers]
    assert members == [["a", "d"], ["b", "c"]]
    assert layers[1]["cycles"] == [["b", "c"]]
    assert layers[0]["label"] == "Surface" and layers[-1]["label"] == "Foundation"


def test_suggest_layers_longest_path():
    layers = D.suggest_layers(["a", "b", "c"], {("a", "b"), ("b", "c"), ("a", "c")})
    assert [l["members"] for l in layers] == [["a"], ["b"], ["c"]]


def test_suggest_layers_fold_to_six():
    nodes = [f"n{i}" for i in range(9)]
    edges = {(f"n{i}", f"n{i + 1}") for i in range(8)}
    layers = D.suggest_layers(nodes, edges)
    assert len(layers) == 6
    assert sorted(m for l in layers for m in l["members"]) == sorted(nodes)
    assert layers[0]["members"][0] == "n0" and "n8" in layers[-1]["members"]


def test_suggest_from_map_and_from_scan(tiny):
    s = D.suggest(MAP, tiny)
    assert s["basis"].startswith("top-level parts")
    flat = [m for l in s["layers"] for m in l["members"]]
    assert sorted(flat) == ["app", "checks", "lib"]
    assert flat.index("app") < flat.index("lib")
    s2 = D.suggest(None, tiny)
    assert s2["basis"].startswith("units")


def test_cli_suggest_layers_writes_nothing(tiny, tmp_path):
    p = tmp_path / "map.json"
    p.write_text(json.dumps(MAP), encoding="utf-8")
    before = p.read_bytes()
    code, out, _ = run_cli("derive", "--root", tiny, "--suggest-layers", str(p))
    assert code == 0 and out["outputs"]["suggested_layers"]
    assert p.read_bytes() == before
    code, out, _ = run_cli("derive", "--root", tiny, "--suggest-layers")
    assert code == 0 and out["outputs"]["basis"].startswith("units")


# ---------------------------------------------------------------------------------------------
# CLI derive and check

def test_cli_derive_then_check(tiny, tmp_path):
    p = tmp_path / "map.json"
    p.write_text(json.dumps(MAP), encoding="utf-8")
    code, out, _ = run_cli("derive", "--root", tiny, str(p))
    assert code == 0 and out["outputs"]["changed"] and out["outputs"]["static_edges"] == 4
    first = p.read_bytes()
    code, out, _ = run_cli("derive", "--root", tiny, str(p))
    assert code == 0 and out["outputs"]["changed"] == []
    assert p.read_bytes() == first
    code, out, _ = run_cli("check", "--root", tiny, str(p))
    assert code == 0 and out["ok"] and out["outputs"]["drift"] == []
    # The code changes: a new production import between two parts.
    with open(os.path.join(tiny, "lib", "core", "engine.py"), "a", encoding="utf-8") as fh:
        fh.write("import app.cli\n")
    code, out, _ = run_cli("check", "--root", tiny, str(p))
    assert code == 1 and "drift.derived" in [e["code"] for e in out["errors"]]
    assert p.read_bytes() == first, "check never writes"


def test_cli_derive_needs_a_map(tiny):
    code, out, _ = run_cli("derive", "--root", tiny)
    assert code == 2
    code, out, _ = run_cli("derive", "--root", tiny, os.path.join(MAPS, "does-not-exist.json"))
    assert code == 2


def test_cli_check_reports_validation_errors(tiny, tmp_path):
    doc = copy.deepcopy(MAP)
    doc["nodes"][0]["entry_points"][0]["match"] = "def nope():"
    p = tmp_path / "map.json"
    p.write_text(json.dumps(doc), encoding="utf-8")
    code, out, _ = run_cli("check", "--root", tiny, str(p))
    assert code == 1
    assert {"ground.match_not_found", "drift.derived"} <= {e["code"] for e in out["errors"]}


def test_derive_on_scan_analysis_reuses_it(tiny):
    an = scan.analyse(tiny)
    assert D.derive(MAP, tiny, analysis=an) == D.derive(MAP, tiny)
