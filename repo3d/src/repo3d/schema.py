"""`repo_map.json` schema v2: strict shape, budgets, structure, lints and grounding.

Every problem is an object ``{code, path, message, hint}``. ``path`` is a JSONPath into the map
(``$.nodes[2].children[0].label``); ``hint`` says what to do next, because the reader is usually an
agent in a fix loop. docs/schema.md is the normative description of everything checked here.
"""
from __future__ import annotations

import json
import os
import posixpath
import re
from dataclasses import dataclass, field

from .textutil import credential_reason, display_width, preview, read_text, split_lines

SCHEMA_VERSION = 2
ROLES = ("interface", "service", "library", "contract", "pipeline", "storage", "tooling", "platform")
AUTHORED_KINDS = ("call", "data")
ID_RX = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$")
LANG_RX = re.compile(r"^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$")
VAGUE_LABELS = {"utils", "util", "utilities", "common", "misc", "miscellaneous", "shared", "helpers",
                "helper", "stuff", "other", "general", "base"}

# Budgets of PROMPT.md §5.
MAX_LAYERS = 6
MAX_TOP_NODES = 12
MAX_CHILDREN = 12
MIN_CHILDREN = 2
MAX_DEPTH = 3
MAX_TOTAL_NODES = 120
MAX_EXTERNALS = 8
MAX_AUTHORED_EDGES = 60
MAX_TOURS = 3
MIN_STEPS, MAX_STEPS = 2, 10
MIN_FOCUS, MAX_FOCUS = 1, 4
LABEL_COLS = 24
EDGE_LABEL_COLS = 40
TAGLINE_CHARS = 120
SUMMARY_CHARS = 200
PURPOSE_CHARS = 400
BODY_CHARS = 320
MAX_MAP_BYTES = 256 * 1024
COVERAGE_MIN = 0.90
MATCH_MIN = 3
MATCH_WINDOW = 2
MAX_LAYER_PARTS_ONE_SHELF = 6
# Limits repo3d adds where §5 is silent (documented in docs/schema.md).
NAME_CHARS = 60
ARCHETYPE_CHARS = 40
HINT_CHARS = 80
TITLE_CHARS = 60
MATCH_MAX = 120
NOTE_CHARS = 200
WHY_CHARS = 200
LOCATION_CHARS = 200
RESPONSIBILITY_CHARS = 120
MAX_RESPONSIBILITIES = 8
MAX_ENTRY_POINTS = 8
MAX_KEY_FILES = 12
MAX_PATHS = 12
MAX_UNMAPPED = 50
MAX_TRANSLATIONS = 4
MAX_TRANSLATION_BYTES = 128 * 1024


@dataclass
class Report:
    errors: list = field(default_factory=list)
    warnings: list = field(default_factory=list)
    info: dict = field(default_factory=dict)

    def err(self, code, path, message, hint):
        self.errors.append({"code": code, "path": path, "message": message, "hint": hint})

    def warn(self, code, path, message, hint):
        self.warnings.append({"code": code, "path": path, "message": message, "hint": hint})

    @property
    def ok(self) -> bool:
        return not self.errors


# =============================================================================================
# Shape

def _type_name(v) -> str:
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "boolean"
    if isinstance(v, int):
        return "integer"
    if isinstance(v, float):
        return "number"
    if isinstance(v, str):
        return "string"
    if isinstance(v, list):
        return "array"
    if isinstance(v, dict):
        return "object"
    return type(v).__name__


def _is_int(v) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)


class _Shape:
    def __init__(self, r: Report):
        self.r = r

    def obj(self, value, path, keys: dict) -> bool:
        """`keys` maps each allowed key to True (required) or False (optional)."""
        if not isinstance(value, dict):
            self.r.err("schema.type", path, f"expected an object, found {_type_name(value)}",
                       "Replace this value with a JSON object.")
            return False
        for k in value:
            if k not in keys:
                allowed = ", ".join(sorted(keys))
                self.r.err("schema.unknown_key", f"{path}.{k}", f"unknown key '{k}' at {path}",
                           f"Remove '{k}' or fix its spelling. Allowed here: {allowed}.")
        for k, required in keys.items():
            if required and k not in value:
                self.r.err("schema.missing_key", f"{path}.{k}", f"missing required key '{k}' at {path}",
                           f"Add '{k}'. See docs/schema.md for its type.")
        return True

    def string(self, obj, key, path, *, chars=None, cols=None, required=False, code="budget.text",
               allow_empty=False) -> str | None:
        if key not in obj:
            return None
        v = obj[key]
        p = f"{path}.{key}"
        if not isinstance(v, str):
            self.r.err("schema.type", p, f"expected a string, found {_type_name(v)}", "Write this value as a JSON string.")
            return None
        if not v.strip() and not allow_empty:
            self.r.err("schema.empty", p, f"'{key}' is empty", f"Write a value for '{key}' or remove the key if it is optional.")
            return None
        if cols is not None and display_width(v) > cols:
            self.r.err(code, p, f"'{key}' is {display_width(v)} display columns; the limit is {cols} (wide CJK glyphs count 2)",
                       "Shorten it. Use a shorter name a maintainer would say at a whiteboard; detail belongs in summary.")
        if chars is not None and len(v) > chars:
            self.r.err(code, p, f"'{key}' is {len(v)} characters; the limit is {chars}",
                       f"Cut it to {chars} characters or fewer. Keep one idea per field.")
        return v

    def integer(self, obj, key, path, minimum=None) -> int | None:
        if key not in obj:
            return None
        v = obj[key]
        p = f"{path}.{key}"
        if not _is_int(v):
            self.r.err("schema.type", p, f"expected an integer, found {_type_name(v)}", "Write a whole number without quotes.")
            return None
        if minimum is not None and v < minimum:
            self.r.err("schema.range", p, f"'{key}' is {v}; it must be at least {minimum}", f"Use a value of {minimum} or more.")
            return None
        return v

    def array(self, obj, key, path) -> list | None:
        if key not in obj:
            return None
        v = obj[key]
        if not isinstance(v, list):
            self.r.err("schema.type", f"{path}.{key}", f"expected an array, found {_type_name(v)}", "Write this value as a JSON array.")
            return None
        return v

    def ident(self, obj, key, path) -> str | None:
        v = self.string(obj, key, path)
        if v is not None and not ID_RX.match(v):
            self.r.err("schema.id_format", f"{path}.{key}", f"'{preview(v)}' is not a valid id",
                       "Ids are 1 to 64 characters of letters, digits, '_', '-' and '.', starting with a letter or digit.")
            return None
        return v

    def rel_path(self, obj, key, path, *, file=False) -> str | None:
        v = self.string(obj, key, path, chars=400)
        if v is None:
            return None
        problem = path_problem(v, file=file)
        if problem:
            self.r.err("schema.path_format", f"{path}.{key}", f"'{preview(v)}' {problem}",
                       "Write paths relative to the repository root with forward slashes, e.g. 'src/app/main.py' or 'services/api/'.")
            return None
        return v


def path_problem(p: str, file: bool = False) -> str | None:
    if "\\" in p:
        return "uses backslashes"
    if p.startswith("/") or re.match(r"^[A-Za-z]:", p):
        return "is absolute"
    if "\0" in p:
        return "contains a NUL character"
    segs = [s for s in p.split("/") if s not in ("", ".")]
    if ".." in segs:
        return "climbs out with '..'"
    if file and (not segs or p.endswith("/")):
        return "does not name a file"
    return None


def norm_dir(p: str) -> str:
    """'./src/app/' -> 'src/app'; '.' -> ''."""
    segs = [s for s in p.split("/") if s not in ("", ".")]
    return "/".join(segs)


def owns(path_entry: str, file: str) -> bool:
    d = norm_dir(path_entry)
    return d == "" or file == d or file.startswith(d + "/")


# =============================================================================================
# Validation

STATS_KEYS = {"files": True, "lines": True, "test_files": True, "languages": True}


def load_map(path: str) -> tuple[dict | None, Report]:
    r = Report()
    try:
        with open(path, encoding="utf-8") as fh:
            text = fh.read()
    except UnicodeDecodeError:
        r.err("schema.json", "$", "the map is not valid UTF-8", "Save the file as UTF-8.")
        return None, r
    try:
        doc = json.loads(text)
    except json.JSONDecodeError as exc:
        r.err("schema.json", "$", f"the map is not valid JSON: {exc.msg} at line {exc.lineno}, column {exc.colno}",
              "Fix the JSON syntax at that position (trailing commas and comments are not allowed).")
        return None, r
    return doc, r


def validate(doc, root: str | None = None, analysis=None, report: Report | None = None) -> Report:
    """Check a parsed map. With `root`, also ground every citation against that working tree."""
    r = report or Report()
    S = _Shape(r)
    if not S.obj(doc, "$", {"schema_version": True, "repo": True, "layers": True, "nodes": True,
                            "externals": False, "edges": False, "tours": True, "translations": False}):
        return r
    sv = doc.get("schema_version")
    if "schema_version" in doc and sv != SCHEMA_VERSION:
        r.err("schema.version", "$.schema_version", f"schema_version is {json.dumps(sv)}; this tool reads version {SCHEMA_VERSION}",
              f"Set schema_version to {SCHEMA_VERSION} and follow docs/schema.md.")

    # the budget is for the map in its own language; each translation has an allowance of its own
    size = len(json.dumps({k: v for k, v in doc.items() if k != "translations"}, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    if size > MAX_MAP_BYTES:
        r.err("budget.size", "$", f"the map serializes to {size} bytes; the limit is {MAX_MAP_BYTES}",
              "Group parts, shorten summaries and drop low-value links; the fix is to group, not to shrink text.")
    r.info["bytes"] = size

    repo = doc.get("repo")
    _check_repo(S, repo)
    layers = S.array(doc, "layers", "$") or []
    layer_ids = _check_layers(S, layers)
    nodes = S.array(doc, "nodes", "$") or []
    externals = S.array(doc, "externals", "$") or []
    edges = S.array(doc, "edges", "$") or []
    tours = S.array(doc, "tours", "$") or []

    flat: dict[str, dict] = {}       # id -> {"path", "depth", "parent", "top", "layer", "node"}
    order: list[str] = []
    seen_ids: dict[str, str] = {}
    if "nodes" in doc and isinstance(doc["nodes"], list):
        if not (1 <= len(nodes) <= MAX_TOP_NODES):
            r.err("budget.top_nodes", "$.nodes", f"{len(nodes)} top-level parts; the budget is 1 to {MAX_TOP_NODES}",
                  "Group related parts under a parent with children; a scene shows at most 12 top-level parts."
                  if nodes else "Add at least one part that owns real paths.")
    for i, n in enumerate(nodes):
        _check_node(S, n, f"$.nodes[{i}]", 1, None, None, layer_ids, flat, order, seen_ids)
    total = len(flat)
    if total > MAX_TOTAL_NODES:
        r.err("budget.total_nodes", "$.nodes", f"{total} parts in total; the budget is {MAX_TOTAL_NODES}",
              "Fold the smallest children into their parents.")

    ext_ids = set()
    if not (0 <= len(externals) <= MAX_EXTERNALS):
        r.err("budget.externals", "$.externals", f"{len(externals)} outside systems; the budget is {MAX_EXTERNALS}",
              "Keep only systems the code talks to directly; merge similar ones (e.g. one 'Cloud storage').")
    for i, e in enumerate(externals):
        p = f"$.externals[{i}]"
        if not S.obj(e, p, {"id": True, "label": True, "role": False, "summary": False, "location": False}):
            continue
        eid = S.ident(e, "id", p)
        S.string(e, "label", p, cols=LABEL_COLS, code="budget.label")
        S.string(e, "summary", p, chars=SUMMARY_CHARS)
        S.string(e, "location", p, chars=LOCATION_CHARS)
        _check_role(S, e, p)
        if eid:
            if eid in seen_ids:
                r.err("struct.duplicate_id", f"{p}.id", f"id '{eid}' is already used at {seen_ids[eid]}",
                      "Ids must be unique across nodes and externals; rename one of them.")
            else:
                seen_ids[eid] = f"{p}.id"
                ext_ids.add(eid)

    authored = []
    static = []
    edge_keys = set()
    for i, e in enumerate(edges):
        p = f"$.edges[{i}]"
        if not isinstance(e, dict):
            S.obj(e, p, {})
            continue
        kind = e.get("kind")
        if kind == "static":
            if not S.obj(e, p, {"from": True, "to": True, "kind": True, "weight": True}):
                continue
            S.integer(e, "weight", p, minimum=1)
            static.append((i, e))
        else:
            if not S.obj(e, p, {"from": True, "to": True, "kind": True, "label": False, "evidence": True}):
                continue
            if "kind" in e and kind not in AUTHORED_KINDS:
                r.err("schema.enum", f"{p}.kind", f"kind is {json.dumps(kind)}; authored links are 'call' or 'data'",
                      "Use 'call' for a request or invocation, 'data' for data that flows; 'static' edges are written by derive only.")
            S.string(e, "label", p, cols=EDGE_LABEL_COLS, code="budget.edge_label")
            ev = e.get("evidence")
            if "evidence" in e:
                _check_citation(S, ev, f"{p}.evidence", note=True)
            authored.append((i, e))
        a, b = e.get("from"), e.get("to")
        for key in ("from", "to"):
            if key in e and not isinstance(e[key], str):
                r.err("schema.type", f"{p}.{key}", f"expected an id string, found {_type_name(e[key])}", "Write the id of a node or external.")
        if not (isinstance(a, str) and isinstance(b, str)):
            continue
        bad = False
        for key, v in (("from", a), ("to", b)):
            if v not in flat and v not in ext_ids:
                r.err("struct.unknown_endpoint", f"{p}.{key}", f"'{preview(v)}' is not the id of any node or external",
                      "Use an id defined under nodes (at any depth) or externals.")
                bad = True
        if bad:
            continue
        if a == b:
            r.err("struct.self_link", p, f"link from '{a}' to itself", "Remove it; a part's internal calls are not links.")
            continue
        if a in flat and b in flat and (_is_ancestor(flat, a, b) or _is_ancestor(flat, b, a)):
            r.err("struct.ancestor_link", p, f"link between '{a}' and its own {'descendant' if _is_ancestor(flat, a, b) else 'ancestor'} '{b}'",
                  "Point the link at a sibling or at a part outside this subtree; a container does not link to its contents.")
            continue
        if a in ext_ids and b in ext_ids:
            r.err("struct.external_pair", p, f"link between two outside systems '{a}' and '{b}'",
                  "Every link must have at least one end inside the repository.")
            continue
        if kind == "static" and (a in ext_ids or b in ext_ids):
            r.err("struct.static_external", p, "a static edge touches an outside system",
                  "Static edges join nodes only. Run `repo3d derive` to rewrite them.")
            continue
        key = (a, b, kind)
        if key in edge_keys:
            r.err("struct.duplicate_edge", p, f"duplicate link ({a} → {b}, {kind})",
                  "Keep one link per (from, to, kind); put the strongest evidence on it.")
        edge_keys.add(key)
    if len(authored) > MAX_AUTHORED_EDGES:
        r.err("budget.edges", "$.edges", f"{len(authored)} authored links; the budget is {MAX_AUTHORED_EDGES}",
              "Keep the links a newcomer needs; drop ones that static analysis already shows.")

    linked_ext = {e.get("from") for _, e in authored} | {e.get("to") for _, e in authored}
    for i, ext in enumerate(externals):
        if isinstance(ext, dict) and ext.get("id") in ext_ids and ext["id"] not in linked_ext:
            r.err("struct.external_unlinked", f"$.externals[{i}]", f"outside system '{ext['id']}' has no link",
                  "Add a 'call' or 'data' link with evidence from the code that talks to it, or remove the external.")

    used_layers = {info["layer"] for info in flat.values() if info["depth"] == 1 and info["layer"]}
    for i, layer in enumerate(layers):
        if isinstance(layer, dict) and layer.get("id") in layer_ids and layer["id"] not in used_layers:
            r.err("struct.empty_layer", f"$.layers[{i}]", f"layer '{layer['id']}' has no parts",
                  "Put at least one top-level part on it, or remove the layer.")

    _check_tours(S, doc, tours, flat, ext_ids)
    _check_translations(S, doc, layers, flat, externals, authored, tours)
    _lints(r, doc, layers, flat, order, authored, static, tours)
    r.info.update({"layers": len(layers), "nodes": total, "top_nodes": len(nodes), "externals": len(externals),
                   "edges": len(authored), "static_edges": len(static), "tours": len(tours)})
    if root is not None and isinstance(repo, dict):
        ground(r, doc, root, flat, analysis=analysis)
    return r


def _check_repo(S: _Shape, repo):
    p = "$.repo"
    if not S.obj(repo, p, {"name": True, "root": False, "archetype": False, "tagline": False, "purpose": False,
                           "lang": False, "unmapped": False, "revision": False, "stats": False}):
        return
    S.string(repo, "name", p, chars=NAME_CHARS)
    root = S.rel_path(repo, "root", p)
    S.string(repo, "archetype", p, chars=ARCHETYPE_CHARS)
    S.string(repo, "tagline", p, chars=TAGLINE_CHARS)
    S.string(repo, "purpose", p, chars=PURPOSE_CHARS)
    lang = S.string(repo, "lang", p)
    if lang is not None and not LANG_RX.match(lang):
        S.r.err("schema.lang", f"{p}.lang", f"'{preview(lang)}' is not a language tag", "Use a BCP 47 tag such as 'en', 'ja' or 'pt-BR'.")
    if "revision" in repo and repo["revision"] is not None:
        rev = repo["revision"]
        if not isinstance(rev, str) or not re.fullmatch(r"[0-9a-f]{4,64}", rev):
            S.r.err("schema.type", f"{p}.revision", "revision must be a short commit hash or null",
                    "Do not write revision by hand; run `repo3d derive`.")
    if "stats" in repo:
        _check_stats(S, repo["stats"], f"{p}.stats")
    unmapped = S.array(repo, "unmapped", p)
    if unmapped is not None:
        if len(unmapped) > MAX_UNMAPPED:
            S.r.err("budget.list", f"{p}.unmapped", f"{len(unmapped)} unmapped entries; the limit is {MAX_UNMAPPED}",
                    "List directories, not files.")
        for i, u in enumerate(unmapped):
            q = f"{p}.unmapped[{i}]"
            if S.obj(u, q, {"path": True, "why": True}):
                S.rel_path(u, "path", q)
                S.string(u, "why", q, chars=WHY_CHARS)
    del root


def _check_stats(S: _Shape, stats, p):
    if not S.obj(stats, p, STATS_KEYS):
        return
    for k in ("files", "lines", "test_files"):
        S.integer(stats, k, p, minimum=0)
    langs = S.array(stats, "languages", p)
    if langs is None:
        return
    if len(langs) > 6:
        S.r.err("schema.stats", f"{p}.languages", "more than six languages", "Do not write stats by hand; run `repo3d derive`.")
    for i, l in enumerate(langs):
        q = f"{p}.languages[{i}]"
        if S.obj(l, q, {"name": True, "share": True}):
            S.string(l, "name", q, chars=60)
            v = l.get("share")
            if "share" in l and (not isinstance(v, (int, float)) or isinstance(v, bool) or not 0 <= v <= 1):
                S.r.err("schema.type", f"{q}.share", "share must be a number from 0 to 1", "Do not write stats by hand; run `repo3d derive`.")


def _check_layers(S: _Shape, layers) -> list[str]:
    r = S.r
    if not (1 <= len(layers) <= MAX_LAYERS):
        r.err("budget.layers", "$.layers", f"{len(layers)} layers; the budget is 1 to {MAX_LAYERS}",
              "Name 1 to 6 layers, surface to foundation, in the project's own words (presets in docs/schema.md).")
    ids = []
    for i, layer in enumerate(layers):
        p = f"$.layers[{i}]"
        if not S.obj(layer, p, {"id": True, "label": True, "hint": False}):
            continue
        lid = S.ident(layer, "id", p)
        S.string(layer, "label", p, cols=LABEL_COLS, code="budget.label")
        S.string(layer, "hint", p, chars=HINT_CHARS)
        if lid:
            if lid in ids:
                r.err("struct.duplicate_layer", f"{p}.id", f"layer id '{lid}' is used twice", "Give each layer its own id.")
            else:
                ids.append(lid)
    return ids


def _check_role(S: _Shape, obj, p):
    role = obj.get("role") if isinstance(obj, dict) else None
    if isinstance(obj, dict) and "role" in obj:
        if not isinstance(role, str) or role not in ROLES:
            S.r.err("schema.enum", f"{p}.role", f"role is {json.dumps(role)}; it must be one of {', '.join(ROLES)}",
                    "Pick the role that says what the part is (docs/schema.md, Roles), or leave role out and let derive infer it.")


def _check_citation(S: _Shape, c, p, note=False, label=False):
    keys = {"path": True, "line": True, "match": True}
    if note:
        keys["note"] = False
    if label:
        keys["label"] = False
    if not S.obj(c, p, keys):
        return
    S.rel_path(c, "path", p, file=True)
    S.integer(c, "line", p, minimum=1)
    m = S.string(c, "match", p, chars=MATCH_MAX)
    if m is not None and len(m.strip()) < MATCH_MIN:
        S.r.err("schema.match", f"{p}.match", f"match '{m}' is shorter than {MATCH_MIN} characters",
                "Quote at least 3 characters copied exactly from the cited line (an identifier, a route, a call).")
    if m is not None and "\n" in m:
        S.r.err("schema.match", f"{p}.match", "match spans more than one line", "Quote text from a single line.")
    if note:
        S.string(c, "note", p, chars=NOTE_CHARS)
    if label:
        S.string(c, "label", p, cols=LABEL_COLS, code="budget.label")
    for key in ("match", "note"):
        v = c.get(key)
        if isinstance(v, str):
            why = credential_reason(v)
            if why:
                S.r.err("secret.credential", f"{p}.{key}", f"{key} looks like a credential ({why}): '{preview(v)}'",
                        "Never copy secrets into a map. Cite a nearby line without the value (the variable name or the call that reads it).")


def _check_node(S, n, p, depth, parent, top, layer_ids, flat, order, seen_ids):
    r = S.r
    keys = {"id": True, "label": True, "role": False, "summary": False, "responsibilities": False,
            "paths": True, "entry_points": False, "key_files": False, "children": False, "stats": False,
            "role_inferred": False}
    if depth == 1:
        keys["layer"] = True
    elif isinstance(n, dict) and "layer" in n:
        r.err("struct.layer_on_child", f"{p}.layer", "a child part names a layer",
              "Remove 'layer' from children; they inherit their top-level part's layer.")
        n = {k: v for k, v in n.items() if k != "layer"}
    if not S.obj(n, p, keys):
        return
    nid = S.ident(n, "id", p)
    S.string(n, "label", p, cols=LABEL_COLS, code="budget.label")
    S.string(n, "summary", p, chars=SUMMARY_CHARS)
    _check_role(S, n, p)
    if "role_inferred" in n:
        if n["role_inferred"] is not True:
            r.err("struct.role_inferred", f"{p}.role_inferred", "role_inferred may only be true",
                  "Remove role_inferred once you have reviewed the role; derive writes it.")
        elif "role" not in n:
            r.err("struct.role_inferred", f"{p}.role_inferred", "role_inferred without a role",
                  "Run `repo3d derive` to fill in the role, or remove role_inferred.")
    layer = None
    if depth == 1:
        layer = S.string(n, "layer", p)
        if layer is not None and layer not in layer_ids:
            r.err("struct.unknown_layer", f"{p}.layer", f"layer '{preview(layer)}' is not declared under layers",
                  f"Use one of: {', '.join(layer_ids) or '(no layers declared)'}.")
            layer = None
    resp = S.array(n, "responsibilities", p)
    if resp is not None:
        if len(resp) > MAX_RESPONSIBILITIES:
            r.err("budget.list", f"{p}.responsibilities", f"{len(resp)} responsibilities; the limit is {MAX_RESPONSIBILITIES}",
                  "Keep the few that define the part.")
        for i, item in enumerate(resp):
            if not isinstance(item, str):
                r.err("schema.type", f"{p}.responsibilities[{i}]", f"expected a string, found {_type_name(item)}", "Write each responsibility as a string.")
            elif len(item) > RESPONSIBILITY_CHARS:
                r.err("budget.text", f"{p}.responsibilities[{i}]", f"{len(item)} characters; the limit is {RESPONSIBILITY_CHARS}", "Shorten it.")
            elif not item.strip():
                r.err("schema.empty", f"{p}.responsibilities[{i}]", "empty responsibility", "Remove it or write it.")
    paths = S.array(n, "paths", p)
    clean_paths = []
    if paths is not None:
        if not paths:
            r.err("schema.empty", f"{p}.paths", "a part must own at least one path", "List the directories or files this part owns.")
        if len(paths) > MAX_PATHS:
            r.err("budget.list", f"{p}.paths", f"{len(paths)} paths; the limit is {MAX_PATHS}", "Own parent directories instead of many files.")
        for i, item in enumerate(paths):
            q = f"{p}.paths[{i}]"
            if not isinstance(item, str):
                r.err("schema.type", q, f"expected a string, found {_type_name(item)}", "Write each path as a string.")
                continue
            prob = path_problem(item) if item.strip() else "is empty"
            if prob:
                r.err("schema.path_format", q, f"'{preview(item)}' {prob}",
                      "Write paths relative to the repository root with forward slashes, e.g. 'services/api/'.")
                continue
            clean_paths.append(item)
    eps = S.array(n, "entry_points", p)
    if eps is not None:
        if len(eps) > MAX_ENTRY_POINTS:
            r.err("budget.list", f"{p}.entry_points", f"{len(eps)} entry points; the limit is {MAX_ENTRY_POINTS}", "Keep the ones a newcomer starts from.")
        for i, ep in enumerate(eps):
            _check_citation(S, ep, f"{p}.entry_points[{i}]", label=True)
    kfs = S.array(n, "key_files", p)
    if kfs is not None:
        if len(kfs) > MAX_KEY_FILES:
            r.err("budget.list", f"{p}.key_files", f"{len(kfs)} key files; the limit is {MAX_KEY_FILES}", "Keep the files a newcomer should open first.")
        for i, kf in enumerate(kfs):
            q = f"{p}.key_files[{i}]"
            if S.obj(kf, q, {"path": True, "why": False}):
                S.rel_path(kf, "path", q, file=True)
                S.string(kf, "why", q, chars=WHY_CHARS)
    if "stats" in n:
        _check_stats(S, n["stats"], f"{p}.stats")

    # Containment of child paths
    if parent is not None and nid is not None:
        parent_paths = flat[parent]["paths"]
        # A child owns part of its parent: a path strictly inside one of the parent's paths, or, when the
        # parent has several paths, one of them whole (a parent of [a/, b/] may have children a/ and b/).
        whole = {norm_dir(pp) for pp in parent_paths} if len(parent_paths) > 1 else set()
        for i, cp in enumerate(clean_paths):
            if not (norm_dir(cp) in whole or any(_strictly_inside(cp, pp) for pp in parent_paths)):
                r.err("struct.child_path_outside", f"{p}.paths[{i}]",
                      f"'{preview(cp)}' is not inside any path of its parent '{parent}'",
                      "A child owns a part of its parent: use a subdirectory or file under one of the parent's paths"
                      " (or, when the parent has several paths, one of them whole).")
    if nid is not None:
        if nid in seen_ids:
            r.err("struct.duplicate_id", f"{p}.id", f"id '{nid}' is already used at {seen_ids[nid]}",
                  "Ids must be unique across nodes and externals; rename one of them.")
            nid = None
        else:
            seen_ids[nid] = f"{p}.id"
            flat[nid] = {"path": p, "depth": depth, "parent": parent, "top": top or nid,
                         "layer": layer if depth == 1 else (flat[top]["layer"] if top in flat else None),
                         "node": n, "paths": clean_paths}
            order.append(nid)
    children = S.array(n, "children", p)
    if children is not None:
        if len(children) == 1 or len(children) > MAX_CHILDREN:
            r.err("budget.children", f"{p}.children", f"{len(children)} children; a part has 0, or {MIN_CHILDREN} to {MAX_CHILDREN}",
                  "A single child adds nothing: merge it into its parent or split the parent into at least two."
                  if len(children) == 1 else "Group children into intermediate parts.")
        if children and depth >= MAX_DEPTH:
            r.err("budget.depth", f"{p}.children", f"parts nest at most {MAX_DEPTH} deep",
                  "Fold these children into their parent; describe them in responsibilities instead.")
        elif nid is not None:
            for i, c in enumerate(children):
                _check_node(S, c, f"{p}.children[{i}]", depth + 1, nid, top or nid, layer_ids, flat, order, seen_ids)


def _strictly_inside(child: str, parent: str) -> bool:
    c, q = norm_dir(child), norm_dir(parent)
    if c == q:
        return False
    return q == "" or c.startswith(q + "/")


def _is_ancestor(flat, a, b) -> bool:
    """Is `a` an ancestor of `b`?"""
    cur = flat[b]["parent"]
    while cur is not None:
        if cur == a:
            return True
        cur = flat[cur]["parent"]
    return False


def _check_tours(S, doc, tours, flat, ext_ids):
    r = S.r
    if "tours" in doc and isinstance(doc["tours"], list) and not (1 <= len(tours) <= MAX_TOURS):
        r.err("budget.tours", "$.tours", f"{len(tours)} tours; the budget is 1 to {MAX_TOURS}",
              "Write one tour along the main path (a request, a build, a training run); at most three.")
    for i, t in enumerate(tours):
        p = f"$.tours[{i}]"
        if not S.obj(t, p, {"title": True, "steps": True}):
            continue
        S.string(t, "title", p, chars=TITLE_CHARS)
        steps = S.array(t, "steps", p)
        if steps is None:
            continue
        if not (MIN_STEPS <= len(steps) <= MAX_STEPS):
            r.err("budget.steps", f"{p}.steps", f"{len(steps)} steps; a tour has {MIN_STEPS} to {MAX_STEPS}",
                  "Split long tours in two; a one-step tour is a summary, put it in purpose.")
        for j, s in enumerate(steps):
            q = f"{p}.steps[{j}]"
            if not S.obj(s, q, {"title": True, "body": True, "focus": True}):
                continue
            S.string(s, "title", q, chars=TITLE_CHARS)
            S.string(s, "body", q, chars=BODY_CHARS)
            focus = S.array(s, "focus", q)
            if focus is None:
                continue
            if not (MIN_FOCUS <= len(focus) <= MAX_FOCUS):
                r.err("budget.focus", f"{q}.focus", f"{len(focus)} focus ids; a step lights {MIN_FOCUS} to {MAX_FOCUS}",
                      "Light up the 1 to 4 parts the step talks about.")
            for k, fid in enumerate(focus):
                if not isinstance(fid, str):
                    r.err("schema.type", f"{q}.focus[{k}]", f"expected an id string, found {_type_name(fid)}", "Write the id of a node or external.")
                elif fid not in flat and fid not in ext_ids:
                    r.err("struct.unknown_focus", f"{q}.focus[{k}]", f"'{preview(fid)}' is not the id of any node or external",
                          "Use an id defined under nodes or externals.")


# =============================================================================================
# Lints

def _check_translations(S: _Shape, doc, layers, flat, externals, authored, tours):
    """`translations.<lang>` restates the authored text in another language, keyed by id. It carries no
    structure, paths or evidence; whatever it leaves out is shown in the map's own language."""
    r = S.r
    primary = _primary_lang(doc)
    r.info["languages"] = [primary]
    if "translations" not in doc:
        return
    tr = doc["translations"]
    if not isinstance(tr, dict):
        S.obj(tr, "$.translations", {})
        return
    if len(tr) > MAX_TRANSLATIONS:
        r.err("budget.translations", "$.translations", f"{len(tr)} translations; the limit is {MAX_TRANSLATIONS}",
              "Offer the languages your readers need; each one is a second copy of all the text.")
    layer_by = {l["id"]: l for l in layers if isinstance(l, dict) and isinstance(l.get("id"), str)}
    ext_by = {e["id"]: e for e in externals if isinstance(e, dict) and isinstance(e.get("id"), str)}
    edge_by = {f"{e['from']}>{e['to']}:{e.get('kind')}": e for _, e in authored
               if isinstance(e.get("from"), str) and isinstance(e.get("to"), str)}
    for lang, t in tr.items():
        p = f"$.translations.{lang}"
        if not LANG_RX.match(lang):
            r.err("schema.lang", p, f"'{preview(lang)}' is not a language tag", "Key each translation by a BCP 47 tag such as 'en', 'ja' or 'pt-BR'.")
        elif lang.lower() == primary.lower():
            r.err("translation.primary", p, f"'{lang}' is the map's own language (repo.lang)",
                  "Write the map's own text in the map itself; translations are for other languages.")
        if not S.obj(t, p, {"repo": False, "layers": False, "nodes": False, "edges": False, "tours": False}):
            continue
        size = len(json.dumps(t, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
        if size > MAX_TRANSLATION_BYTES:
            r.err("budget.size", p, f"the '{lang}' translation serializes to {size} bytes; the limit is {MAX_TRANSLATION_BYTES}",
                  "A translation restates the map's text; keep it as short as the original.")
        c = _TrCheck(S)
        rp = t.get("repo")
        if "repo" in t and S.obj(rp, f"{p}.repo", {"name": False, "tagline": False, "purpose": False}):
            S.string(rp, "name", f"{p}.repo", chars=NAME_CHARS)
        src_repo = doc.get("repo") if isinstance(doc.get("repo"), dict) else {}
        rp = rp if isinstance(rp, dict) else None
        c.field(src_repo, rp, f"{p}.repo", "tagline", chars=TAGLINE_CHARS)
        c.field(src_repo, rp, f"{p}.repo", "purpose", chars=PURPOSE_CHARS)

        tl = c.keyed(t, p, "layers", layer_by, "layer")
        for lid, layer in layer_by.items():
            q = f"{p}.layers.{lid}"
            d = c.entry(tl, lid, q, {"label", "hint"})
            c.field(layer, d, q, "label", cols=LABEL_COLS, code="budget.label")
            c.field(layer, d, q, "hint", chars=HINT_CHARS)

        tn = c.keyed(t, p, "nodes", set(flat) | set(ext_by), "node or external")
        for nid in list(flat) + list(ext_by):
            q = f"{p}.nodes.{nid}"
            if nid in ext_by:
                src = ext_by[nid]
                d = c.entry(tn, nid, q, {"label", "summary", "location"})
                c.field(src, d, q, "label", cols=LABEL_COLS, code="budget.label")
                c.field(src, d, q, "summary", chars=SUMMARY_CHARS)
                c.field(src, d, q, "location", chars=LOCATION_CHARS)
                continue
            src = flat[nid]["node"]
            d = c.entry(tn, nid, q, {"label", "summary", "responsibilities", "entry_points", "key_files"})
            c.field(src, d, q, "label", cols=LABEL_COLS, code="budget.label")
            c.field(src, d, q, "summary", chars=SUMMARY_CHARS)
            c.items([_text(x) for x in _list(src, "responsibilities")], d, q, "responsibilities", chars=RESPONSIBILITY_CHARS)
            c.items([_text(x.get("label")) if isinstance(x, dict) else None for x in _list(src, "entry_points")], d, q, "entry_points",
                    cols=LABEL_COLS, code="budget.label")
            c.items([_text(x.get("why")) if isinstance(x, dict) else None for x in _list(src, "key_files")], d, q, "key_files", chars=WHY_CHARS)

        te = c.keyed(t, p, "edges", edge_by, "authored link, written '<from>><to>:<kind>'")
        for key, e in edge_by.items():
            q = f"{p}.edges.{key}"
            d = c.entry(te, key, q, {"label", "note"})
            c.field(e, d, q, "label", cols=EDGE_LABEL_COLS, code="budget.edge_label")
            c.field(e.get("evidence") if isinstance(e.get("evidence"), dict) else {}, d, q, "note", chars=NOTE_CHARS)

        tt = []
        if "tours" in t:
            tt = S.array(t, "tours", p) or []
            if len(tt) != len(tours):
                r.err("translation.shape", f"{p}.tours", f"{len(tt)} tours; the map has {len(tours)}",
                      "Give one tour per tour of the map, in the same order.")
        for i, tour in enumerate(tours):
            if not isinstance(tour, dict):
                continue
            q = f"{p}.tours[{i}]"
            d = tt[i] if i < len(tt) else None
            if d is not None and not S.obj(d, q, {"title": False, "steps": False}):
                d = None
            c.field(tour, d, q, "title", chars=TITLE_CHARS)
            steps = _list(tour, "steps")
            ds = []
            if isinstance(d, dict) and "steps" in d:
                ds = S.array(d, "steps", q) or []
                if len(ds) != len(steps):
                    r.err("translation.shape", f"{q}.steps", f"{len(ds)} steps; the tour has {len(steps)}",
                          "Give one step per step of the tour, in the same order.")
            for j, step in enumerate(steps):
                qq = f"{q}.steps[{j}]"
                dd = ds[j] if j < len(ds) else None
                if dd is not None and not S.obj(dd, qq, {"title": False, "body": False}):
                    dd = None
                c.field(step, dd, qq, "title", chars=TITLE_CHARS)
                c.field(step, dd, qq, "body", chars=BODY_CHARS)

        if c.done < c.total:
            r.warn("lint.translation_incomplete", p,
                   f"the '{lang}' translation leaves {c.total - c.done} of {c.total} texts in the map's own language (first: {c.first})",
                   "Translate them, or leave them: readers of this language see the map's own text there.")
        if lang not in r.info["languages"]:
            r.info["languages"].append(lang)


class _TrCheck:
    """Checks one translation against the map and counts how much of the map's text it covers."""

    def __init__(self, S: _Shape):
        self.S, self.r = S, S.r
        self.total = self.done = 0
        self.first = None

    def _count(self, has_source, translated, where):
        if not has_source:
            return
        self.total += 1
        if translated:
            self.done += 1
        elif self.first is None:
            self.first = where

    def _text(self, v, where, chars, cols, code) -> bool:
        if not isinstance(v, str):
            self.r.err("schema.type", where, f"expected a string, found {_type_name(v)}", "Write the translated text.")
            return False
        if not v.strip():
            self.r.err("schema.empty", where, "the text is empty", "Write the translated text, or leave the key out to keep the map's own.")
            return False
        if cols is not None and display_width(v) > cols:
            self.r.err(code, where, f"{display_width(v)} display columns; the limit is {cols} (wide CJK glyphs count 2)",
                       "Shorten it. A label is the name a maintainer would say at a whiteboard.")
        if chars is not None and len(v) > chars:
            self.r.err(code, where, f"{len(v)} characters; the limit is {chars}", f"Cut it to {chars} characters or fewer.")
        return True

    def keyed(self, t, p, section, known, what) -> dict:
        if section not in t:
            return {}
        obj = t[section]
        if not isinstance(obj, dict):
            self.S.obj(obj, f"{p}.{section}", {})
            return {}
        for k in obj:
            if k not in known:
                self.r.err("translation.unknown_id", f"{p}.{section}.{k}", f"'{preview(k)}' is not the id of any {what} in this map",
                           f"Key each entry by the id of a {what}, or remove it.")
        return obj

    def entry(self, section: dict, key, q, keys: set):
        d = section.get(key)
        if d is None:
            return None
        return d if self.S.obj(d, q, {k: False for k in keys}) else None

    def field(self, src, dst, q, key, chars=None, cols=None, code="budget.text"):
        has = bool(_text(src.get(key))) if isinstance(src, dict) else False
        ok = False
        if isinstance(dst, dict) and key in dst:
            ok = self._text(dst[key], f"{q}.{key}", chars, cols, code)
            if ok and not has:
                self.r.err("translation.no_source", f"{q}.{key}", "the map has no text here to translate", f"Remove '{key}'.")
        self._count(has, ok, f"{q}.{key}")

    def items(self, src_texts, dst, q, key, chars=None, cols=None, code="budget.text"):
        """an array restating a list of the map item by item; null keeps an item as the map has it"""
        arr = None
        if isinstance(dst, dict) and key in dst:
            arr = self.S.array(dst, key, q)
            if arr is not None and len(arr) != len(src_texts):
                self.r.err("translation.shape", f"{q}.{key}", f"{len(arr)} items; the map has {len(src_texts)}",
                           "Give one item per item of the map, in the same order; write null to keep one as it is.")
        for i, has in enumerate(src_texts):
            where = f"{q}.{key}[{i}]"
            v = arr[i] if arr is not None and i < len(arr) else None
            ok = v is not None and self._text(v, where, chars, cols, code)
            if ok and not has:
                self.r.err("translation.no_source", where, "the map has no text here to translate", "Write null for this item.")
            self._count(bool(has), ok, where)


def _primary_lang(doc) -> str:
    repo = doc.get("repo") if isinstance(doc.get("repo"), dict) else {}
    lang = repo.get("lang")
    return lang if isinstance(lang, str) and lang else "en"


def _list(obj, key) -> list:
    v = obj.get(key) if isinstance(obj, dict) else None
    return v if isinstance(v, list) else []


def _text(v):
    return v if isinstance(v, str) and v.strip() else None


def _lints(r: Report, doc, layers, flat, order, authored, static, tours):
    layer_index = {l["id"]: i for i, l in enumerate(layers) if isinstance(l, dict) and isinstance(l.get("id"), str)}
    layer_label = {l["id"]: l.get("label", l["id"]) for l in layers if isinstance(l, dict) and isinstance(l.get("id"), str)}
    for i, e in authored + static:
        a, b = e.get("from"), e.get("to")
        if e.get("kind") == "data":
            continue     # a data link points along the flow, not along the dependency
        if a in flat and b in flat:
            la, lb = flat[a]["layer"], flat[b]["layer"]
            if la in layer_index and lb in layer_index and layer_index[la] > layer_index[lb]:
                r.warn("lint.inversion", f"$.edges[{i}]",
                       f"'{a}' on {layer_label[la]} depends on '{b}' on {layer_label[lb]}, which is nearer the surface",
                       "Often the most useful thing a newcomer can learn; keep it if it is real and say why in the evidence note, "
                       "or reconsider which layer each part belongs to.")
    linked_tops = set()
    for _, e in authored + static:
        for key in ("from", "to"):
            v = e.get(key)
            if v in flat:
                linked_tops.add(flat[v]["top"])
    for nid in order:
        info = flat[nid]
        if info["depth"] == 1 and nid not in linked_tops:
            r.warn("lint.unlinked", info["path"], f"part '{nid}' has no links at all",
                   "Look for the runtime link static analysis missed (HTTP, a queue, a shared table, a subprocess); "
                   "if it is truly standalone, say so in its summary.")
        label = info["node"].get("label")
        if isinstance(label, str) and re.sub(r"[^a-z]", "", label.lower()) in VAGUE_LABELS:
            r.warn("lint.vague_label", f"{info['path']}.label", f"'{label}' says where code lives, not what it does",
                   "Name the part by its job (e.g. 'Retry policy', 'Date formatting') or split it.")
    tops_per_layer: dict[str, int] = {}
    for nid in order:
        if flat[nid]["depth"] == 1 and flat[nid]["layer"]:
            tops_per_layer[flat[nid]["layer"]] = tops_per_layer.get(flat[nid]["layer"], 0) + 1
    for i, l in enumerate(layers):
        if isinstance(l, dict) and tops_per_layer.get(l.get("id"), 0) > MAX_LAYER_PARTS_ONE_SHELF:
            r.warn("lint.crowded_layer", f"$.layers[{i}]",
                   f"layer '{l['id']}' has {tops_per_layer[l['id']]} top-level parts; more than six are drawn on two shelves",
                   "Consider splitting it into two layers, or grouping parts under a parent.")
    has_entry = set()
    for nid in order:
        node = flat[nid]["node"]
        if isinstance(node.get("entry_points"), list) and node["entry_points"]:
            cur = nid
            while cur is not None:
                has_entry.add(cur)
                cur = flat[cur]["parent"]
    for i, t in enumerate(tours):
        if not isinstance(t, dict) or not isinstance(t.get("steps"), list):
            continue
        focus = {f for s in t["steps"] if isinstance(s, dict) and isinstance(s.get("focus"), list)
                 for f in s["focus"] if isinstance(f, str)}
        if not focus & has_entry:
            r.warn("lint.tour_without_entry", f"$.tours[{i}]", "this tour never visits a part with an entry point",
                   "Start the tour where execution starts: focus a part whose entry_points a newcomer would open first.")


# =============================================================================================
# Grounding

class _Files:
    def __init__(self, root):
        self.root = root
        self.cache: dict[str, list[str] | None] = {}

    def lines(self, rel):
        if rel not in self.cache:
            try:
                self.cache[rel] = split_lines(read_text(os.path.join(self.root, rel)))
            except OSError:
                self.cache[rel] = None
        return self.cache[rel]


def _inside(root_real: str, rel: str) -> tuple[bool, str]:
    full = os.path.realpath(os.path.join(root_real, rel))
    return (full == root_real or full.startswith(root_real + os.sep)), full


def ground(r: Report, doc: dict, root: str, flat: dict, analysis=None):
    from . import scan as scanmod   # local import: the scanner is only needed with --root
    if analysis is None:
        analysis = scanmod.analyse(root, light=True)
    root_real = analysis.root
    for w in analysis.warnings:
        if w["code"] == "scan.truncated":
            r.warn("ground.partial", "$", "the tree was only partly listed: " + w["message"],
                   "Grounding and coverage are approximate; validate one product at a time with a scoped map.")
    fs = _Files(root_real)
    files = analysis.files
    repo = doc["repo"]
    base = norm_dir(repo.get("root", ".")) if isinstance(repo.get("root", "."), str) and not path_problem(repo.get("root", ".")) else ""
    if base and not os.path.isdir(os.path.join(root_real, base)):
        r.err("ground.path_missing", "$.repo.root", f"repo.root '{base}' is not a directory under the root",
              "Set repo.root to '.' or to the directory this map covers.")

    def cite(c, p, need_match=True):
        if not isinstance(c, dict):
            return
        rel = c.get("path")
        if not isinstance(rel, str) or path_problem(rel, file=True):
            return
        ok, full = _inside(root_real, rel)
        if not ok:
            r.err("ground.path_escapes", f"{p}.path", f"'{preview(rel)}' resolves outside the repository",
                  "Cite files inside the repository; symlinks that leave it do not count.")
            return
        if not os.path.exists(full):
            near = _near_miss(rel, files)
            r.err("ground.path_missing", f"{p}.path", f"'{preview(rel)}' does not exist",
                  f"Check the spelling against the tree{'; did you mean ' + repr(near) + '?' if near else ''}.")
            return
        if not os.path.isfile(full):
            r.err("ground.not_a_file", f"{p}.path", f"'{preview(rel)}' is a directory", "Cite a file, not a directory.")
            return
        if not need_match:
            return
        lines = fs.lines(rel)
        line = c.get("line")
        if lines is None or not _is_int(line):
            return
        if not 1 <= line <= len(lines):
            r.err("ground.line_range", f"{p}.line", f"line {line} is outside '{preview(rel)}', which has {len(lines)} lines",
                  "Open the file and cite the line that holds the match.")
            return
        m = c.get("match")
        if not isinstance(m, str) or len(m.strip()) < MATCH_MIN:
            return
        lo, hi = max(1, line - MATCH_WINDOW), min(len(lines), line + MATCH_WINDOW)
        if any(m in lines[k - 1] for k in range(lo, hi + 1)):
            return
        found = [k for k, text in enumerate(lines, 1) if m in text]
        if found:
            nearest = min(found, key=lambda k: (abs(k - line), k))
            hint = f"'{preview(m)}' occurs at line {nearest}; set line to {nearest} if that is the place you mean."
        else:
            hint = "The text does not occur anywhere in the file. Copy match exactly from the line you cite; if the claim cannot be cited, remove it."
        r.err("ground.match_not_found", f"{p}.match", f"'{preview(m)}' is not within {MATCH_WINDOW} lines of {rel}:{line}", hint)

    for nid, info in flat.items():
        node, p = info["node"], info["path"]
        for i, ep in enumerate(node.get("entry_points") or []):
            cite(ep, f"{p}.entry_points[{i}]")
        for i, kf in enumerate(node.get("key_files") or []):
            cite(kf, f"{p}.key_files[{i}]", need_match=False)
        for i, path in enumerate(node.get("paths") or []):
            if not isinstance(path, str) or path_problem(path):
                continue
            q = f"{p}.paths[{i}]"
            ok, full = _inside(root_real, norm_dir(path) or ".")
            if not ok:
                r.err("ground.path_escapes", q, f"'{preview(path)}' resolves outside the repository", "Own paths inside the repository.")
                continue
            if not os.path.exists(full):
                near = _near_miss(norm_dir(path), files, dirs=True)
                r.err("ground.path_missing", q, f"'{preview(path)}' does not exist",
                      f"Own a directory or file that exists{'; did you mean ' + repr(near) + '?' if near else ''}.")
                continue
            if not any(owns(path, f) for f in files):
                r.err("ground.path_empty", q, f"'{preview(path)}' owns no scanned file",
                      "Own a directory with tracked files (ignored, vendored-out or empty directories own nothing).")
    for i, e in enumerate(doc.get("edges") or []):
        if isinstance(e, dict) and e.get("kind") in AUTHORED_KINDS:
            cite(e.get("evidence"), f"$.edges[{i}].evidence")
    for i, u in enumerate(repo.get("unmapped") or []):
        if isinstance(u, dict) and isinstance(u.get("path"), str) and not path_problem(u["path"]):
            ok, full = _inside(root_real, norm_dir(u["path"]) or ".")
            if not ok or not os.path.exists(full):
                r.err("ground.path_missing", f"$.repo.unmapped[{i}].path", f"'{preview(u['path'])}' does not exist",
                      "List only paths that exist.")

    # Coverage of source files
    node_paths = [path for info in flat.values() for path in info["paths"]]
    unmapped = [u["path"] for u in (repo.get("unmapped") or []) if isinstance(u, dict) and isinstance(u.get("path"), str)]
    in_base = [f for f, info in files.items() if info.cls == "source" and (not base or f.startswith(base + "/"))]
    owned = [f for f in in_base if any(owns(p, f) for p in node_paths)]
    declared = [f for f in in_base if f not in set(owned) and any(owns(p, f) for p in unmapped)]
    total = len(in_base)
    covered = len(owned) + len(declared)
    ratio = covered / total if total else 1.0
    r.info["coverage"] = round(ratio, 3)
    r.info["source_files"] = total
    if ratio < COVERAGE_MIN:
        missing = [f for f in in_base if f not in set(owned) and f not in set(declared)]
        dirs: dict[str, int] = {}
        for f in missing:
            d = posixpath.dirname(f) or "."
            dirs[d] = dirs.get(d, 0) + 1
        top = sorted(dirs.items(), key=lambda kv: (-kv[1], kv[0]))[:5]
        listing = ", ".join(f"{d}/ ({n})" for d, n in top)
        r.err("ground.coverage", "$.nodes",
              f"{covered} of {total} source files ({ratio:.0%}) are owned by a part or listed under repo.unmapped; at least 90% must be",
              f"Give these to a part or list them under repo.unmapped with a reason: {listing}.")

    # Lint that needs file counts: a junk drawer.
    tops = [nid for nid, info in flat.items() if info["depth"] == 1]
    if len(tops) > 1 and total:
        for nid in tops:
            info = flat[nid]
            if info["node"].get("children"):
                continue
            n_owned = sum(1 for f in in_base if any(owns(p, f) for p in info["paths"]))
            if n_owned * 2 > total:
                r.warn("lint.junk_drawer", info["path"], f"part '{nid}' owns {n_owned} of {total} source files and has no children",
                       "Split it into children by responsibility so a newcomer can see inside it.")


def _near_miss(rel: str, files: dict, dirs: bool = False) -> str | None:
    base = posixpath.basename(rel.rstrip("/"))
    cands = set()
    for f in files:
        if posixpath.basename(f) == base:
            cands.add(f)
        if dirs:
            d = posixpath.dirname(f)
            while d:
                if posixpath.basename(d) == base:
                    cands.add(d + "/")
                d = posixpath.dirname(d)
    return sorted(cands, key=lambda c: (len(c), c))[0] if cands else None
