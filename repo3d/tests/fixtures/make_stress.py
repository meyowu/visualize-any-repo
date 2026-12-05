"""Generate the stress fixture: a tree and a map with every budget of schema v2 at its maximum.

    python tests/fixtures/make_stress.py TREE_DIR [MAP_PATH]

The tree is written to TREE_DIR (it is not checked in); the map is printed or written to MAP_PATH.
tests/fixtures/maps/stress.json is the output of this script and a test checks that it still is.
Deterministic: same script, same bytes.
"""
from __future__ import annotations

import json
import os
import sys

LAYERS = 6
TOPS_PER_LAYER = 2
CJK = "東京大阪名古屋札幌福岡港"          # 12 wide glyphs = 24 display columns


def pad(text: str, n: int, filler: str = " · stress fixture text that fills the field to its limit") -> str:
    while len(text) < n:
        text += filler
    return text[:n]


def label(text: str) -> str:
    return pad(text, 24, " abcdefghijklmnopqrstuvwxyz")


def build():
    files: dict[str, str] = {}
    layers = [{"id": f"l{i}", "label": label(f"Layer {i}"), "hint": pad(f"Hint {i}", 80)} for i in range(1, LAYERS + 1)]
    tops = []
    child_counts = [12] + [8] * 7 + [7] * 4          # 12 + 56 + 28 = 96 children
    for t in range(1, LAYERS * TOPS_PER_LAYER + 1):
        tid = f"t{t:02d}"
        layer = f"l{(t - 1) // TOPS_PER_LAYER + 1}"
        node = {"id": tid, "label": CJK if t == 1 else label(f"Top part {t:02d}"), "role": "library", "layer": layer,
                "summary": pad(f"Summary of {tid}", 200), "paths": [f"{tid}/"],
                "entry_points": [{"path": f"{tid}/main.py", "line": 3, "match": f"def main_{tid}(", "label": label("main")}],
                "children": []}
        files[f"{tid}/main.py"] = f'"""Entry of {tid}."""\n\ndef main_{tid}():\n    return "{tid}"\n'
        for c in range(1, child_counts[t - 1] + 1):
            cid = f"{tid}-c{c:02d}"
            child = {"id": cid, "label": label(f"Child {t:02d}.{c:02d}"), "role": "library", "paths": [f"{tid}/c{c:02d}/"]}
            files[f"{tid}/c{c:02d}/mod.py"] = f'NAME = "{cid}"\n'
            if t == 1 and c == 1:
                child["children"] = []
                for g in range(1, 13):
                    gid = f"{cid}-g{g:02d}"
                    child["children"].append({"id": gid, "label": label(f"Grandchild {g:02d}"), "role": "library",
                                              "paths": [f"{tid}/c{c:02d}/g{g:02d}/"]})
                    files[f"{tid}/c{c:02d}/g{g:02d}/mod.py"] = f'NAME = "{gid}"\n'
            node["children"].append(child)
        tops.append(node)

    externals = [{"id": f"x{i}", "label": label(f"Outside system {i}"), "role": "service",
                  "summary": pad(f"External {i}", 200), "location": pad(f"region-{i}", 40)} for i in range(1, 9)]

    def descendants(top):
        out = []
        for c in top["children"]:
            out.append(c["id"])
            out += [g["id"] for g in c.get("children", [])]
        return out

    by_layer = {f"l{i}": [t for t in tops if t["layer"] == f"l{i}"] for i in range(1, LAYERS + 1)}
    pairs = [(i, j) for i in range(1, LAYERS + 1) for j in range(i, LAYERS + 1)]      # 21 layer pairs
    edge_specs = []
    k = 0
    while len(edge_specs) < 52:
        i, j = pairs[k % len(pairs)]
        rnd = k // len(pairs)
        a_top = by_layer[f"l{i}"][rnd % 2]
        b_top = by_layer[f"l{j}"][(rnd + 1) % 2]
        a = descendants(a_top)[rnd % len(descendants(a_top))]
        b = descendants(b_top)[(rnd + 2) % len(descendants(b_top))]
        kind = "call" if k % 2 == 0 else "data"
        edge_specs.append((a, b, kind))
        k += 1
    for i in range(1, 9):
        t = tops[(i * 3) % len(tops)]
        edge_specs.append((descendants(t)[i % len(descendants(t))], f"x{i}", "call" if i % 2 else "data"))
    wiring = ['"""Every authored link of the stress map, one per line."""', "", "def connect(a, b, kind):", "    return (a, b, kind)", ""]
    edges = []
    for n, (a, b, kind) in enumerate(edge_specs):
        call = f'connect("{a}", "{b}", "{kind}")'
        wiring.append(f"LINK_{n:02d} = {call}")
        edges.append({"from": a, "to": b, "kind": kind, "label": pad(f"link {n:02d}", 40, " carries stress payloads"),
                      "evidence": {"path": "wiring/links.py", "line": len(wiring), "match": call,
                                   "note": pad(f"Link {n:02d}", 200)}})
    files["wiring/links.py"] = "\n".join(wiring) + "\n"

    all_ids = [t["id"] for t in tops]
    tours = []
    for t in range(3):
        steps = []
        for s in range(10):
            focus = [all_ids[(t * 10 + s + f * 3) % len(all_ids)] for f in range(4)]
            if t == 0 and s == 0:
                focus = ["t01", "t01-c01", "t01-c01-g01", "x1"]
            steps.append({"title": pad(f"Step {s + 1}", 60), "body": pad(f"Tour {t + 1}, step {s + 1}.", 320), "focus": focus})
        tours.append({"title": pad(f"Tour {t + 1}", 60), "steps": steps})

    doc = {
        "schema_version": 2,
        "repo": {"name": "stress", "root": ".", "archetype": "Mixed monorepo", "tagline": pad("Every budget at its maximum", 120),
                 "purpose": pad("A generated repository whose map sits exactly on every budget of schema v2.", 400), "lang": "en",
                 "unmapped": [{"path": "wiring/", "why": "Evidence lines for the generated links"}]},
        "layers": layers, "nodes": tops, "externals": externals, "edges": edges, "tours": tours,
    }
    return doc, files


def write_tree(root: str, files: dict[str, str]):
    for rel, text in sorted(files.items()):
        full = os.path.join(root, rel)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(text)


def map_text(doc) -> str:
    return json.dumps(doc, indent=2, ensure_ascii=False) + "\n"


def main(argv):
    if not argv:
        print(__doc__, file=sys.stderr)
        return 2
    doc, files = build()
    write_tree(argv[0], files)
    text = map_text(doc)
    if len(argv) > 1:
        with open(argv[1], "w", encoding="utf-8", newline="\n") as fh:
            fh.write(text)
    else:
        sys.stdout.write(text)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
