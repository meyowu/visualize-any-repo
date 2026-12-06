"""translations.<lang>: the map's text in another language (docs/schema.md, "Translations")."""
from __future__ import annotations

import json

import pytest

from conftest import load_map
from repo3d import build, schema


def codes(rep) -> list[str]:
    return [e["code"] for e in rep.errors]


def wcodes(rep) -> list[str]:
    return [w["code"] for w in rep.warnings]


def walk(nodes):
    for n in nodes:
        yield n
        yield from walk(n.get("children") or [])


def mark(s: str) -> str:
    """A stand-in translation that keeps every budget: the same text with its first letter swapped."""
    return "Ж" + s[1:]


def full_translation(doc: dict) -> dict:
    """Every authored text of `doc`, restated (here: marked) in the shape a translation takes."""
    t: dict = {"repo": {}, "layers": {}, "nodes": {}, "edges": {}, "tours": []}
    for k in ("tagline", "purpose"):
        if doc["repo"].get(k):
            t["repo"][k] = mark(doc["repo"][k])
    for l in doc["layers"]:
        t["layers"][l["id"]] = {k: mark(l[k]) for k in ("label", "hint") if l.get(k)}
    for n in walk(doc["nodes"]):
        e = {k: mark(n[k]) for k in ("label", "summary") if n.get(k)}
        if n.get("responsibilities"):
            e["responsibilities"] = [mark(x) for x in n["responsibilities"]]
        if n.get("entry_points"):
            e["entry_points"] = [mark(x["label"]) if x.get("label") else None for x in n["entry_points"]]
        if n.get("key_files"):
            e["key_files"] = [mark(x["why"]) if isinstance(x, dict) and x.get("why") else None for x in n["key_files"]]
        t["nodes"][n["id"]] = e
    for x in doc.get("externals") or []:
        t["nodes"][x["id"]] = {k: mark(x[k]) for k in ("label", "summary", "location") if x.get(k)}
    for e in doc.get("edges") or []:
        if e["kind"] == "static":
            continue
        d = {}
        if e.get("label"):
            d["label"] = mark(e["label"])
        if (e.get("evidence") or {}).get("note"):
            d["note"] = mark(e["evidence"]["note"])
        if d:
            t["edges"][f"{e['from']}>{e['to']}:{e['kind']}"] = d
    for tour in doc["tours"]:
        t["tours"].append({"title": mark(tour["title"]),
                           "steps": [{k: mark(s[k]) for k in ("title", "body") if s.get(k)} for s in tour["steps"]]})
    return t


@pytest.fixture
def doc():
    """sample.json has every kind of text a translation restates"""
    d = load_map("sample.json")
    d["repo"]["lang"] = "en"
    return d


def test_a_full_translation_is_valid_and_complete(doc):
    doc["translations"] = {"ru": full_translation(doc)}
    rep = schema.validate(doc)
    assert rep.ok, rep.errors
    assert "lint.translation_incomplete" not in wcodes(rep)
    assert rep.info["languages"] == ["en", "ru"]


def test_no_translations_reports_the_one_language(doc):
    assert schema.validate(doc).info["languages"] == ["en"]


def test_a_partial_translation_is_valid_and_says_what_it_leaves(doc):
    t = full_translation(doc)
    first = next(iter(t["nodes"]))
    del t["nodes"][first]["summary"]
    t["tours"] = t["tours"][:]  # whole tours stay
    doc["translations"] = {"ru": t}
    rep = schema.validate(doc)
    assert rep.ok, rep.errors
    w = [x for x in rep.warnings if x["code"] == "lint.translation_incomplete"]
    assert len(w) == 1 and f"$.translations.ru.nodes.{first}.summary" in w[0]["message"]


def test_a_translation_of_one_label_is_enough(doc):
    nid = doc["nodes"][0]["id"]
    doc["translations"] = {"ru": {"nodes": {nid: {"label": "Ярлык"}}}}
    rep = schema.validate(doc)
    assert rep.ok, rep.errors
    assert "lint.translation_incomplete" in wcodes(rep)


def _with(doc, change):
    doc["translations"] = {"ru": full_translation(doc)}
    change(doc["translations"]["ru"], doc)
    return codes(schema.validate(doc))


def _first_with(doc, key):
    return next(n for n in walk(doc["nodes"]) if n.get(key))


@pytest.mark.parametrize("change, code", [
    (lambda t, d: t["nodes"].update({"no-such-part": {"label": "X"}}), "translation.unknown_id"),
    (lambda t, d: t["layers"].update({"no-such-layer": {"label": "X"}}), "translation.unknown_id"),
    (lambda t, d: t["edges"].update({"a>b:call": {"label": "X"}}), "translation.unknown_id"),
    (lambda t, d: t["nodes"][d["nodes"][0]["id"]].update({"label": "漢" * 13}), "budget.label"),
    (lambda t, d: t["nodes"][d["nodes"][0]["id"]].update({"summary": "ж" * 201}), "budget.text"),
    (lambda t, d: t["nodes"][d["nodes"][0]["id"]].update({"paths": ["x/"]}), "schema.unknown_key"),
    (lambda t, d: t["nodes"][d["nodes"][0]["id"]].update({"label": ""}), "schema.empty"),
    (lambda t, d: t["nodes"][d["nodes"][0]["id"]].update({"label": 3}), "schema.type"),
    (lambda t, d: t["nodes"][_first_with(d, "responsibilities")["id"]]["responsibilities"].append("one more"), "translation.shape"),
    (lambda t, d: t["nodes"][_first_with(d, "responsibilities")["id"]]["responsibilities"].__setitem__(0, 7), "schema.type"),
    (lambda t, d: t["tours"].pop(), "translation.shape"),
    (lambda t, d: t["tours"][0]["steps"].pop(), "translation.shape"),
    (lambda t, d: t["tours"][0].update({"focus": ["x"]}), "schema.unknown_key"),
    (lambda t, d: t.update({"edges_": {}}), "schema.unknown_key"),
    (lambda t, d: d["translations"].update({"en": {}}), "translation.primary"),
    (lambda t, d: d["translations"].update({"not a tag": {}}), "schema.lang"),
    (lambda t, d: d["translations"].update({k: {} for k in ("de", "fr", "ja", "ko")}), "budget.translations"),
])
def test_translation_errors(doc, change, code):
    assert code in _with(doc, change)


def test_a_translation_needs_something_to_translate(doc):
    ext = doc["externals"][0]
    ext.pop("location", None)
    doc["translations"] = {"ru": {"nodes": {ext["id"]: {"location": "Где-то"}}}}
    assert "translation.no_source" in codes(schema.validate(doc))


def test_null_keeps_an_item_as_the_map_has_it(doc):
    n = _first_with(doc, "responsibilities")
    doc["translations"] = {"ru": {"nodes": {n["id"]: {"responsibilities": [None] * len(n["responsibilities"])}}}}
    rep = schema.validate(doc)
    assert rep.ok, rep.errors


def test_translations_have_their_own_size_allowance(doc, monkeypatch):
    size = len(json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode())
    doc["translations"] = {"ru": full_translation(doc)}
    monkeypatch.setattr(schema, "MAX_MAP_BYTES", size)
    assert schema.validate(doc).ok, "the map's own budget does not count its translations"
    t = len(json.dumps(doc["translations"]["ru"], ensure_ascii=False, separators=(",", ":")).encode())
    monkeypatch.setattr(schema, "MAX_TRANSLATION_BYTES", t - 1)
    assert "budget.size" in codes(schema.validate(doc))


def test_build_carries_the_translations(doc, tmp_path):
    doc["translations"] = {"ru": full_translation(doc)}
    build.build(doc, str(tmp_path))
    page = next(tmp_path.glob("*.repo3d.html")).read_text(encoding="utf-8")
    assert '"translations":{"ru":' in page
