"""Milestone 1: the schema, budgets, structure, grounding, lints, credentials and the docs."""
from __future__ import annotations

import copy
import json
import os
import re
import shutil

import pytest

from conftest import MAPS, MAP_ROOTS, PROJECT, load_map, run_cli
from repo3d import build, schema
from repo3d.textutil import credential_reason, display_width, preview

ALL_MAPS = sorted(MAP_ROOTS)


def codes(rep) -> list[str]:
    return [e["code"] for e in rep.errors]


def wcodes(rep) -> list[str]:
    return [w["code"] for w in rep.warnings]


def walk_nodes(nodes):
    for n in nodes:
        yield n
        yield from walk_nodes(n.get("children") or [])


def node_ids(doc):
    return {n["id"] for n in walk_nodes(doc["nodes"])}


def node(doc, nid):
    return next(n for n in walk_nodes(doc["nodes"]) if n["id"] == nid)


# ---------------------------------------------------------------------------------------------
# Fixture maps

def test_fixture_maps_exist_and_are_small():
    names = set(os.listdir(MAPS))
    assert set(ALL_MAPS) | {"hostile.json"} <= names
    total = 0
    for dirpath, _, files in os.walk(os.path.join(PROJECT, "tests", "fixtures")):
        for f in files:
            total += os.path.getsize(os.path.join(dirpath, f))
    assert total < 2 * 1024 * 1024


@pytest.mark.parametrize("name", ALL_MAPS)
def test_fixture_map_validates_with_root(name, map_root):
    rep = schema.validate(load_map(name), root=map_root(name))
    assert rep.errors == []
    assert rep.info["coverage"] >= 0.9


def test_hostile_map_passes_shape_validation():
    rep = schema.validate(load_map("hostile.json"))
    assert rep.errors == []


def test_every_archetype_has_a_map_and_a_tree():
    from conftest import ARCHETYPES, REPOS
    for a in ARCHETYPES:
        assert os.path.isfile(os.path.join(MAPS, f"archetype-{a}.json"))
        assert os.path.isdir(os.path.join(REPOS, a))


def test_stress_map_is_reproducible(make_stress):
    doc, _ = make_stress.build()
    with open(os.path.join(MAPS, "stress.json"), encoding="utf-8") as fh:
        assert fh.read() == make_stress.map_text(doc)


def test_stress_map_sits_on_every_budget():
    doc = load_map("stress.json")
    flat = list(walk_nodes(doc["nodes"]))
    assert len(doc["layers"]) == schema.MAX_LAYERS
    assert len(doc["nodes"]) == schema.MAX_TOP_NODES
    assert len(flat) == schema.MAX_TOTAL_NODES
    assert max(len(n.get("children") or []) for n in flat) == schema.MAX_CHILDREN
    assert len(doc["externals"]) == schema.MAX_EXTERNALS
    assert len([e for e in doc["edges"] if e["kind"] != "static"]) == schema.MAX_AUTHORED_EDGES
    assert len(doc["tours"]) == schema.MAX_TOURS
    assert all(len(t["steps"]) == schema.MAX_STEPS for t in doc["tours"])
    assert all(len(s["focus"]) == schema.MAX_FOCUS for t in doc["tours"] for s in t["steps"])
    assert len(doc["repo"]["tagline"]) == schema.TAGLINE_CHARS
    assert len(doc["repo"]["purpose"]) == schema.PURPOSE_CHARS
    assert max(len(n.get("summary", "")) for n in flat) == schema.SUMMARY_CHARS
    assert max(display_width(n["label"]) for n in flat) == schema.LABEL_COLS
    assert any(display_width(n["label"]) == 24 and len(n["label"]) == 12 for n in flat)   # wide CJK label
    assert max(display_width(e.get("label", "")) for e in doc["edges"]) == schema.EDGE_LABEL_COLS
    assert max(len(s["body"]) for t in doc["tours"] for s in t["steps"]) == schema.BODY_CHARS
    depth3 = [g for n in doc["nodes"] for c in n.get("children") or [] for g in c.get("children") or []]
    assert depth3, "the stress map must reach depth 3"


def test_stress_map_has_no_warnings(stress_tree):
    rep = schema.validate(load_map("stress.json"), root=stress_tree)
    assert rep.errors == [] and rep.warnings == []


# ---------------------------------------------------------------------------------------------
# Budgets: exactly at the limit passes (stress), one over fails.

def _add_top(doc, i):
    doc["nodes"].append({"id": f"extra{i}", "label": f"Extra {i}", "layer": doc["layers"][0]["id"], "paths": [f"extra{i}/"]})


BUDGET_CASES = {
    "budget.layers": lambda d: d["layers"].append({"id": "l7", "label": "Seventh"}),
    "budget.top_nodes": lambda d: _add_top(d, 1),
    "budget.children": lambda d: node(d, "t01-c01")["children"].append(
        {"id": "t01-c01-g13", "label": "G13", "paths": ["t01/c01/g13/"]}),
    "budget.depth": lambda d: node(d, "t01-c01-g01").update(children=[
        {"id": "deep1", "label": "Deep 1", "paths": ["t01/c01/g01/a.py"]},
        {"id": "deep2", "label": "Deep 2", "paths": ["t01/c01/g01/b.py"]}]),
    "budget.total_nodes": lambda d: node(d, "t12")["children"].append(
        {"id": "t12-c99", "label": "C99", "paths": ["t12/c99/"]}),
    "budget.externals": lambda d: d["externals"].append({"id": "x9", "label": "Ninth"}),
    "budget.edges": lambda d: d["edges"].append({**copy.deepcopy(d["edges"][0]), "kind": "data"}),
    "budget.tours": lambda d: d["tours"].append(copy.deepcopy(d["tours"][0])),
    "budget.steps": lambda d: d["tours"][0]["steps"].append(copy.deepcopy(d["tours"][0]["steps"][0])),
    "budget.focus": lambda d: d["tours"][0]["steps"][0]["focus"].append("t05"),
    "budget.label": lambda d: node(d, "t01").update(label=node(d, "t01")["label"] + "x"),
    "budget.edge_label": lambda d: d["edges"][0].update(label=d["edges"][0]["label"] + "x"),
    "budget.text": lambda d: d["repo"].update(tagline=d["repo"]["tagline"] + "x"),
}


@pytest.mark.parametrize("code", sorted(BUDGET_CASES))
def test_one_over_budget_fails(code, stress_map):
    assert schema.validate(stress_map).ok
    BUDGET_CASES[code](stress_map)
    assert code in codes(schema.validate(stress_map))


@pytest.mark.parametrize("field,limit", [("tagline", schema.TAGLINE_CHARS), ("purpose", schema.PURPOSE_CHARS)])
def test_repo_text_budgets(field, limit, stress_map):
    stress_map["repo"][field] = "a" * limit
    assert schema.validate(stress_map).ok
    stress_map["repo"][field] = "a" * (limit + 1)
    assert "budget.text" in codes(schema.validate(stress_map))


def test_summary_and_body_budgets(stress_map):
    node(stress_map, "t02")["summary"] = "s" * (schema.SUMMARY_CHARS + 1)
    stress_map["tours"][1]["steps"][2]["body"] = "b" * (schema.BODY_CHARS + 1)
    paths = [e["path"] for e in schema.validate(stress_map).errors if e["code"] == "budget.text"]
    assert "$.nodes[1].summary" in paths and "$.tours[1].steps[2].body" in paths


def test_too_few_is_also_a_budget_error(stress_map):
    stress_map["tours"][0]["steps"] = stress_map["tours"][0]["steps"][:1]
    stress_map["tours"][1]["steps"][0]["focus"] = []
    node(stress_map, "t02")["children"] = node(stress_map, "t02")["children"][:1]
    c = codes(schema.validate(stress_map))
    assert {"budget.steps", "budget.focus", "budget.children"} <= set(c)
    empty = load_map("minimal.json")
    empty["tours"] = []
    assert "budget.tours" in codes(schema.validate(empty))


def test_size_budget(stress_map, monkeypatch):
    size = len(json.dumps(stress_map, ensure_ascii=False, separators=(",", ":")).encode())
    assert size <= schema.MAX_MAP_BYTES
    monkeypatch.setattr(schema, "MAX_MAP_BYTES", size)
    assert schema.validate(stress_map).ok
    monkeypatch.setattr(schema, "MAX_MAP_BYTES", size - 1)
    assert "budget.size" in codes(schema.validate(stress_map))


def test_display_width_counts_wide_glyphs_as_two():
    assert display_width("abc") == 3
    assert display_width("東京") == 4
    assert display_width("ｶﾀｶﾅ") == 4            # half-width katakana is narrow
    assert display_width("é") == 1         # combining mark adds nothing
    doc = load_map("minimal.json")
    doc["nodes"][0]["label"] = "東" * 12
    assert schema.validate(doc).ok
    doc["nodes"][0]["label"] = "東" * 12 + "a"
    assert codes(schema.validate(doc)) == ["budget.label"]


# ---------------------------------------------------------------------------------------------
# Shape

def test_unknown_and_missing_keys_name_the_path():
    doc = load_map("minimal.json")
    doc["nodes"][0]["colour"] = "red"
    del doc["nodes"][0]["paths"]
    rep = schema.validate(doc)
    by = {e["code"]: e for e in rep.errors}
    assert by["schema.unknown_key"]["path"] == "$.nodes[0].colour"
    assert by["schema.missing_key"]["path"] == "$.nodes[0].paths"


def test_error_objects_have_the_four_fields():
    doc = load_map("minimal.json")
    doc["schema_version"] = 1
    doc["repo"]["lang"] = "english!"
    rep = schema.validate(doc)
    assert {"schema.version", "schema.lang"} <= set(codes(rep))
    for e in rep.errors:
        assert set(e) == {"code", "path", "message", "hint"}
        assert all(isinstance(v, str) and v for v in e.values())


@pytest.mark.parametrize("mutate,code", [
    (lambda d: d.update(nodes="x"), "schema.type"),
    (lambda d: d["nodes"][0].update(role="boss"), "schema.enum"),
    (lambda d: d["nodes"][0].update(id="bad id!"), "schema.id_format"),
    (lambda d: d["nodes"][0].update(paths=["/etc"]), "schema.path_format"),
    (lambda d: d["nodes"][0].update(paths=["src\\tidy"]), "schema.path_format"),
    (lambda d: d["nodes"][0].update(paths=["../x"]), "schema.path_format"),
    (lambda d: d["nodes"][0].update(paths=[]), "schema.empty"),
    (lambda d: d["nodes"][0]["entry_points"][0].update(line=0), "schema.range"),
    (lambda d: d["nodes"][0]["entry_points"][0].update(line="6"), "schema.type"),
    (lambda d: d["nodes"][0]["entry_points"][0].update(match="de"), "schema.match"),
    (lambda d: d["nodes"][0]["entry_points"][0].update(path="src/"), "schema.path_format"),
    (lambda d: d["repo"].update(name=""), "schema.empty"),
    (lambda d: d["repo"].update(stats={"files": 1, "lines": 1, "test_files": 0,
                                        "languages": [{"name": f"L{i}", "share": 0.1} for i in range(7)]}), "schema.stats"),
    (lambda d: d["nodes"][0].update(responsibilities=["r"] * 9), "budget.list"),
])
def test_shape_rules(mutate, code):
    doc = load_map("minimal.json")
    mutate(doc)
    assert code in codes(schema.validate(doc))


def test_not_an_object():
    assert codes(schema.validate([])) == ["schema.type"]


def test_invalid_json_is_schema_json(tmp_path):
    p = tmp_path / "m.json"
    p.write_text("{ nope", encoding="utf-8")
    doc, rep = schema.load_map(str(p))
    assert doc is None and codes(rep) == ["schema.json"]


# ---------------------------------------------------------------------------------------------
# Structure

STRUCT_CASES = {
    "struct.duplicate_id": lambda d: node(d, "t02").update(id="t01"),
    "struct.duplicate_layer": lambda d: d["layers"][1].update(id="l1"),
    "struct.unknown_layer": lambda d: node(d, "t01").update(layer="nowhere"),
    "struct.layer_on_child": lambda d: node(d, "t01-c01").update(layer="l1"),
    "struct.child_path_outside": lambda d: node(d, "t01-c01").update(paths=["t02/"]),
    "struct.unknown_endpoint": lambda d: d["edges"][0].update(to="ghost"),
    "struct.self_link": lambda d: d["edges"][0].update(to=d["edges"][0]["from"]),
    "struct.ancestor_link": lambda d: d["edges"][0].update({"from": "t01", "to": "t01-c01-g02"}),
    "struct.external_pair": lambda d: d["edges"][-1].update({"from": "x1", "to": "x2"}),
    "struct.static_external": lambda d: d["edges"].append({"from": "t01", "to": "x1", "kind": "static", "weight": 1}),
    "struct.duplicate_edge": lambda d: d["edges"].append(copy.deepcopy(d["edges"][0])),
    "struct.unknown_focus": lambda d: d["tours"][0]["steps"][0]["focus"].__setitem__(0, "ghost"),
    "struct.role_inferred": lambda d: node(d, "t01").update(role_inferred=False),
}


@pytest.mark.parametrize("code", sorted(STRUCT_CASES))
def test_structure_rules(code, stress_map):
    STRUCT_CASES[code](stress_map)
    assert code in codes(schema.validate(stress_map))


def test_child_may_own_one_whole_path_of_a_parent_with_several(stress_map):
    import copy
    doc = copy.deepcopy(stress_map)
    parent = next(n for n in doc["nodes"] if n.get("children"))
    kids = parent["children"]
    parent["paths"] = [kids[0]["paths"][0], kids[1]["paths"][0]]
    kids[0]["paths"] = [parent["paths"][0]]
    kids[1]["paths"] = [parent["paths"][1]]
    for k in kids[2:]:
        k["paths"] = [parent["paths"][0].rstrip("/") + "/" + k["id"] + "/"]
    assert "struct.child_path_outside" not in codes(schema.validate(doc))
    kids[1]["paths"] = ["elsewhere/"]
    assert "struct.child_path_outside" in codes(schema.validate(doc))


def test_child_path_equal_to_parent_is_outside(stress_map):
    node(stress_map, "t02-c01")["paths"] = ["t02/"]
    assert "struct.child_path_outside" in codes(schema.validate(stress_map))


def test_external_without_link_and_empty_layer(stress_map):
    stress_map["edges"] = [e for e in stress_map["edges"] if "x8" not in (e["from"], e["to"])]
    for n in stress_map["nodes"]:
        if n["layer"] == "l6":
            n["layer"] = "l5"
    c = codes(schema.validate(stress_map))
    assert "struct.external_unlinked" in c and "struct.empty_layer" in c


def test_static_edges_do_not_count_against_the_edge_budget(stress_map):
    stress_map["edges"].append({"from": "t01", "to": "t02", "kind": "static", "weight": 3})
    assert schema.validate(stress_map).ok


def test_authored_kind_must_be_call_or_data(stress_map):
    stress_map["edges"][0]["kind"] = "imports"
    assert "schema.enum" in codes(schema.validate(stress_map))


# ---------------------------------------------------------------------------------------------
# Grounding

def _grounded(doc, root):
    return schema.validate(doc, root=root)


def test_grounding_path_missing_with_near_miss_hint(repo_copy):
    root = repo_copy("cli")
    doc = load_map("minimal.json")
    doc["nodes"][0]["entry_points"][0]["path"] = "src/tidy/clii.py"
    doc["nodes"][0]["key_files"] = [{"path": "tidy/cli.py"}]
    rep = _grounded(doc, root)
    errs = [e for e in rep.errors if e["code"] == "ground.path_missing"]
    assert len(errs) == 2
    assert "src/tidy/cli.py" in errs[1]["hint"]


def test_grounding_match_window(repo_copy):
    root = repo_copy("cli")
    doc = load_map("minimal.json")
    ep = doc["nodes"][0]["entry_points"][0]
    assert _grounded(doc, root).ok
    for delta in (-2, 2):
        ep["line"] = 6 + delta
        assert _grounded(doc, root).ok, delta
    ep["line"] = 9
    rep = _grounded(doc, root)
    assert codes(rep) == ["ground.match_not_found"]
    assert "line 6" in rep.errors[0]["hint"]
    ep["line"] = 6
    ep["match"] = "def nothing_like_this("
    rep = _grounded(doc, root)
    assert codes(rep) == ["ground.match_not_found"] and "does not occur" in rep.errors[0]["hint"]


def test_grounding_line_range_and_not_a_file(repo_copy):
    root = repo_copy("cli")
    doc = load_map("minimal.json")
    doc["nodes"][0]["entry_points"][0]["line"] = 100000
    doc["nodes"][0]["key_files"] = [{"path": "src/tidy"}]
    c = codes(_grounded(doc, root))
    assert "ground.line_range" in c and "ground.not_a_file" in c


def test_grounding_symlink_escape(repo_copy, tmp_path):
    root = repo_copy("cli")
    outside = tmp_path / "outside"
    outside.mkdir()
    (outside / "secret.py").write_text("def main(argv=None):\n    pass\n", encoding="utf-8")
    os.symlink(str(outside), os.path.join(root, "linked"))
    doc = load_map("minimal.json")
    doc["nodes"][0]["entry_points"][0].update(path="linked/secret.py", line=1)
    rep = _grounded(doc, root)
    assert codes(rep) == ["ground.path_escapes"]


def test_grounding_path_empty_and_unmapped_missing(repo_copy):
    root = repo_copy("cli")
    os.makedirs(os.path.join(root, "empty_dir"))
    doc = load_map("minimal.json")
    doc["nodes"][0]["paths"].append("empty_dir/")
    doc["repo"]["unmapped"] = [{"path": "nope/", "why": "gone"}]
    c = codes(_grounded(doc, root))
    assert "ground.path_empty" in c and "ground.path_missing" in c


def test_grounding_coverage(repo_copy):
    root = repo_copy("cli")
    doc = load_map("minimal.json")
    doc["nodes"][0]["paths"] = ["scripts/"]
    rep = _grounded(doc, root)
    assert "ground.coverage" in codes(rep)
    err = next(e for e in rep.errors if e["code"] == "ground.coverage")
    assert "src/tidy/" in err["hint"]
    # Declaring the rest unmapped satisfies coverage.
    doc["repo"]["unmapped"] = [{"path": "src/", "why": "not drawn"}, {"path": "tests/", "why": "tests"}]
    doc["nodes"][0]["entry_points"] = []
    assert "ground.coverage" not in codes(_grounded(doc, root))


def test_grounding_repo_root_scopes_coverage(shared_copies):
    root = shared_copies("monorepo")
    doc = load_map("archetype-monorepo.json")
    doc["repo"]["root"] = "missing-dir"
    assert "ground.path_missing" in codes(_grounded(doc, root))


def test_validate_without_root_never_reads_the_tree():
    doc = load_map("minimal.json")
    doc["nodes"][0]["entry_points"][0]["path"] = "does/not/exist.py"
    assert schema.validate(doc).ok


def test_grounding_partial_warning_when_truncated(repo_copy):
    from repo3d import scan
    root = repo_copy("cli")
    an = scan.analyse(root, max_files=2, light=True)
    rep = schema.validate(load_map("minimal.json"), root=root, analysis=an)
    assert "ground.partial" in wcodes(rep)


# ---------------------------------------------------------------------------------------------
# Lints (warnings, never errors)

def test_lint_inversion_and_unlinked(stress_map):
    layer = {n["id"]: n["layer"] for n in stress_map["nodes"]}
    e = next(e for e in stress_map["edges"] if e["kind"] == "call" and e["to"] in node_ids(stress_map)
             and layer[e["from"].split("-")[0]] != layer[e["to"].split("-")[0]])
    e["from"], e["to"] = e["to"], e["from"]       # a part nearer the foundation now calls one nearer the surface
    rep = schema.validate(stress_map)
    assert rep.ok and "lint.inversion" in wcodes(rep)
    doc = load_map("minimal.json")
    doc["nodes"].append({"id": "other", "label": "Other", "layer": "app", "paths": ["scripts/"]})
    rep = schema.validate(doc)
    assert rep.ok and wcodes(rep).count("lint.unlinked") == 2


def test_lint_inversion_ignores_data_links(stress_map):
    e = next(e for e in stress_map["edges"] if e["kind"] == "data" and not e["to"].startswith("x"))
    e["from"], e["to"] = e["to"], e["from"]
    before = wcodes(schema.validate(load_map("stress.json"))).count("lint.inversion")
    assert wcodes(schema.validate(stress_map)).count("lint.inversion") == before


def test_lint_vague_label():
    doc = load_map("minimal.json")
    doc["nodes"][0]["label"] = "Utils"
    rep = schema.validate(doc)
    assert rep.ok and "lint.vague_label" in wcodes(rep)


def test_lint_crowded_layer():
    doc = load_map("minimal.json")
    doc["nodes"] = [{"id": f"p{i}", "label": f"Part {i}", "layer": "app", "paths": [f"p{i}/"]} for i in range(7)]
    doc["tours"][0]["steps"][0]["focus"] = ["p0"]
    doc["tours"][0]["steps"][1]["focus"] = ["p1"]
    rep = schema.validate(doc)
    assert rep.ok and wcodes(rep).count("lint.crowded_layer") == 1
    doc["nodes"].pop()
    assert "lint.crowded_layer" not in wcodes(schema.validate(doc))


def test_lint_tour_without_entry():
    doc = load_map("minimal.json")
    doc["nodes"][0]["entry_points"] = []
    rep = schema.validate(doc)
    assert rep.ok and "lint.tour_without_entry" in wcodes(rep)


def test_lint_junk_drawer(shared_copies):
    root = shared_copies("cli")
    doc = load_map("minimal.json")
    doc["nodes"] = [
        {"id": "all", "label": "Everything", "layer": "app", "paths": ["src/"],
         "entry_points": doc["nodes"][0]["entry_points"]},
        {"id": "scripts", "label": "Scripts", "layer": "app", "paths": ["scripts/", "tests/"]},
    ]
    doc["tours"][0]["steps"][0]["focus"] = ["all"]
    doc["tours"][0]["steps"][1]["focus"] = ["scripts"]
    rep = schema.validate(doc, root=root)
    assert "lint.junk_drawer" in wcodes(rep)


# ---------------------------------------------------------------------------------------------
# Credentials

SECRETS = [
    "AKIA" + "IOSFODNN7EXAMPLE",
    "ghp_" + "a" * 36,
    "xoxb-" + "1234567890-abcdefghij",
    "sk-" + "A1b2C3d4E5f6G7h8I9j0K1l2",
    "sk_live_" + "4eC39HqLyjWDarjtT1zdp7dc",
    "-----BEGIN RSA PRIVATE KEY-----",
    'API_KEY = "s3cr3t-v4lue"',
    "password=hunter2hunter2",
    "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U",
    "token: Zx9Qw3Er7Ty1Ui5Op2As6Df",
]
CLEAN = ["def main(argv=None)", "os.environ['API_KEY']", "password = os.getenv('DB_PASSWORD')",
         "connect(\"t01-c01\", \"t02-c03\", \"call\")", "api_key = settings.API_KEY", "func NewServer(cfg Config) *Server",
         "secret_name = None", "export const handler = async (event) => {"]


@pytest.mark.parametrize("text", SECRETS)
def test_credentials_are_detected(text):
    assert credential_reason(text)
    doc = load_map("minimal.json")
    doc["nodes"][0]["entry_points"][0]["match"] = text
    rep = schema.validate(doc)
    errs = [e for e in rep.errors if e["code"] == "secret.credential"]
    assert errs
    # The message shows a redacted preview, never the whole value.
    secret_tail = text[-6:]
    assert all(secret_tail not in e["message"] for e in errs)


@pytest.mark.parametrize("text", CLEAN)
def test_ordinary_code_is_not_a_credential(text):
    assert credential_reason(text) is None


def test_credential_in_evidence_note(stress_map):
    stress_map["edges"][0]["evidence"]["note"] = "uses ghp_" + "b" * 36
    rep = schema.validate(stress_map)
    assert [e["path"] for e in rep.errors if e["code"] == "secret.credential"] == ["$.edges[0].evidence.note"]


def test_preview_redacts():
    assert preview("AKIA" + "IOSFODNN7EXAMPLE").startswith("AKI")
    assert "EXAMPLE" not in preview("AKIA" + "IOSFODNN7EXAMPLE")


# ---------------------------------------------------------------------------------------------
# CLI

def test_cli_validate_ok_and_failure(tmp_path, shared_copies):
    code, out, _ = run_cli("validate", "--root", shared_copies("cli"), os.path.join(MAPS, "minimal.json"))
    assert code == 0 and out["ok"] is True and out["command"] == "validate"
    assert set(out) == {"ok", "command", "outputs", "warnings", "errors"}
    bad = load_map("minimal.json")
    bad["layers"] = []
    p = tmp_path / "bad.json"
    p.write_text(json.dumps(bad), encoding="utf-8")
    code, out, _ = run_cli("validate", str(p))
    assert code == 1 and out["ok"] is False and "budget.layers" in [e["code"] for e in out["errors"]]


def test_cli_usage_and_io_errors(tmp_path):
    code, out, _ = run_cli("validate", str(tmp_path / "missing.json"))
    assert code == 2 and out["errors"][0]["code"] == "usage"
    code, out, _ = run_cli("frobnicate")
    assert code == 2
    code, out, _ = run_cli()
    assert code == 2
    code, out, _ = run_cli("validate", "--root", str(tmp_path / "nope"), os.path.join(MAPS, "minimal.json"))
    assert code == 2


def test_cli_invalid_json_exits_1(tmp_path):
    p = tmp_path / "m.json"
    p.write_text("[1,", encoding="utf-8")
    code, out, _ = run_cli("validate", str(p))
    assert code == 1 and out["errors"][0]["code"] == "schema.json"


def test_cli_output_has_no_absolute_paths_for_relative_input(shared_copies, tmp_path):
    dst = tmp_path / "m.json"
    shutil.copy(os.path.join(MAPS, "minimal.json"), dst)
    code, out, _ = run_cli("validate", "--root", os.path.relpath(shared_copies("cli"), tmp_path), "m.json", cwd=str(tmp_path))
    assert code == 0
    assert str(tmp_path) not in json.dumps(out)


# ---------------------------------------------------------------------------------------------
# docs/schema.md

DOCS = os.path.join(PROJECT, "docs", "schema.md")


def _docs():
    with open(DOCS, encoding="utf-8") as fh:
        return fh.read()


def _source_codes():
    found = set()
    src = os.path.join(PROJECT, "src", "repo3d")
    for name in os.listdir(src):
        if name.endswith(".py") and name != "extractors.py":    # extractors.py names files, not codes
            with open(os.path.join(src, name), encoding="utf-8") as fh:
                text = fh.read()
            found |= set(re.findall(r'"((?:schema|budget|struct|secret|ground|lint|drift|build|scan)\.[a-z_]+)"', text))
    found -= {"build.gradle", "build.zig"}     # file names that look like codes
    with open(os.path.join(src, "audit.py"), encoding="utf-8") as fh:
        found |= {"audit." + n for n in re.findall(r'^\s*\("([a-z_]+)",', fh.read(), re.M)}
    return found


def test_docs_list_every_error_code():
    text = _docs()
    missing = []
    for code in sorted(_source_codes()):
        family, name = code.split(".", 1)
        if f"`{code}`" in text:
            continue
        # Families documented as a list: `budget.*` ... `layers`, `top_nodes`, ...
        if f"`{family}.*`" in text and f"`{name}`" in text:
            continue
        missing.append(code)
    assert missing == []


def test_docs_template_contract_lists_the_markers_build_uses():
    text = _docs()
    section = text.split("## Template contract", 1)[1].split("\n## ", 1)[0]
    table = re.findall(r"^\| `([^`]+)` \| ([^|]+) \|", section, re.M)
    assert {m for m, _ in table} == set(build.SHELL_MARKERS) | set(build.CARD_MARKERS)
    in_shell = {m for m, where in table if "shell.html" in where}
    assert in_shell == set(build.SHELL_MARKERS)
    in_card = {m for m, where in table if "card.html" in where}
    assert in_card == set(build.CARD_MARKERS)
    assert build.CSP.split(";")[0] in text or "§6" in section


def test_docs_keep_derived_fields_section():
    text = _docs()
    assert "## Fields written by `derive`" in text
    for field in ("revision", "stats", "role_inferred", "static"):
        assert field in text.split("## Fields written by `derive`", 1)[1].split("\n## ", 1)[0]


def test_docs_budgets_match_the_validator():
    text = _docs()
    for n in (schema.MAX_LAYERS, schema.MAX_TOP_NODES, schema.MAX_TOTAL_NODES, schema.MAX_EXTERNALS,
              schema.MAX_AUTHORED_EDGES, schema.LABEL_COLS, schema.EDGE_LABEL_COLS, schema.TAGLINE_CHARS,
              schema.SUMMARY_CHARS, schema.PURPOSE_CHARS, schema.BODY_CHARS):
        assert re.search(rf"\b{n}\b", text), n


# The browser suite draws its own maps. All but two are meant to be maps the CLI accepts, so a studio
# test never leans on a shape the validator would refuse. dense (21 top-level parts) and shelves (a
# synthetic layer of up to 12 parts, without evidence) are over budget on purpose.
E2E_MAPS = os.path.join(PROJECT, "tests", "e2e", "maps")
E2E_OVER_BUDGET = {"dense.json", "shelves.json"}


@pytest.mark.parametrize("name", sorted(n for n in os.listdir(E2E_MAPS) if n.endswith(".json")))
def test_browser_suite_maps_pass_the_validator_unless_over_budget_on_purpose(name):
    with open(os.path.join(E2E_MAPS, name), encoding="utf-8") as fh:
        rep = schema.validate(json.load(fh))
    if name in E2E_OVER_BUDGET:
        assert not rep.ok
    else:
        assert rep.ok, codes(rep)
