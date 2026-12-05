"""`repo3d derive`: write the measurable fields of a map, idempotently and in place.

Exactly the fields of docs/schema.md "Fields written by derive": repo.revision, repo.stats,
nodes[*].stats at every depth, role and role_inferred for parts whose author left role out, and the
static edges. Nothing authored is changed; running it twice changes nothing.
"""
from __future__ import annotations

import copy

from . import scan as scanmod
from .schema import norm_dir

MAX_LANGUAGES = 6


# =============================================================================================
# Ownership

def _walk(nodes, depth=1, parent=None, out=None):
    out = [] if out is None else out
    for n in nodes or []:
        if not isinstance(n, dict) or not isinstance(n.get("id"), str):
            continue
        out.append((n, depth, parent))
        _walk(n.get("children"), depth + 1, n["id"], out)
    return out


def owner_table(doc) -> tuple[list, dict]:
    """[(normalized path, depth, node id)] sorted longest first, and id -> parent id."""
    rows = []
    parents = {}
    for n, depth, parent in _walk(doc.get("nodes")):
        parents[n["id"]] = parent
        for p in n.get("paths") or []:
            if isinstance(p, str):
                rows.append((norm_dir(p), depth, n["id"]))
    rows.sort(key=lambda r: (-len(r[0]) if r[0] else 1, -r[1]))
    return rows, parents


def owner_of(rows, path: str) -> str | None:
    """The deepest owning node: longest matching path prefix, then the deeper node."""
    best = None
    for d, depth, nid in rows:
        if d == "" or path == d or path.startswith(d + "/"):
            key = (len(d), depth)
            if best is None or key > best[0]:
                best = (key, nid)
    return best[1] if best else None


def ancestors(parents: dict, nid: str) -> list[str]:
    out = []
    cur = parents.get(nid)
    while cur is not None:
        out.append(cur)
        cur = parents.get(cur)
    return out


# =============================================================================================
# Stats

def stats_for(files) -> dict:
    src = [f for f in files if f.cls == "source"]
    tests = [f for f in files if f.cls == "test"]
    lines = sum(f.lines for f in src)
    by_lang: dict[str, list[int]] = {}
    for f in src:
        name = f.lang or "Other"
        rec = by_lang.setdefault(name, [0, 0])
        rec[0] += f.lines
        rec[1] += 1
    use_lines = lines > 0
    total = lines if use_lines else len(src)
    ranked = sorted(by_lang.items(), key=lambda kv: (-(kv[1][0] if use_lines else kv[1][1]), kv[0]))
    langs = []
    if total:
        def share(v):
            return round(v / total, 3)
        weights = [(name, rec[0] if use_lines else rec[1]) for name, rec in ranked]
        if len(weights) > MAX_LANGUAGES:
            head, tail = weights[:MAX_LANGUAGES - 1], weights[MAX_LANGUAGES - 1:]
            weights = head + [("Other", sum(w for _, w in tail))]
        langs = [{"name": name, "share": share(w)} for name, w in weights]
    return {"files": len(src), "lines": lines, "test_files": len(tests), "languages": langs}


# =============================================================================================
# Roles

ROLE_WORDS = (
    ("contract", {"proto", "protos", "protobuf", "schema", "schemas", "contracts", "contract", "idl", "openapi",
                  "graphql", "types", "ast", "ir", "api-spec", "specs"}),
    ("storage", {"migrations", "migration", "db", "database", "store", "storage", "cache", "persistence",
                 "repository", "repositories", "sql", "models-db", "checkpoints"}),
    ("tooling", {"scripts", "script", "tools", "tooling", "bin", "devtools", "ci", "hack", "lint", "benchmarks",
                 "bench", "admin", "xtask"}),
    ("platform", {"infra", "infrastructure", "deploy", "deployment", "deployments", "terraform", "k8s",
                  "kubernetes", "helm", "charts", "platform", "hal", "bsp", "ops", "runtime", "kernel", "os",
                  "drivers", "board", "providers", "environments", "docker"}),
    ("pipeline", {"pipeline", "pipelines", "jobs", "job", "etl", "workflows", "dags", "dag", "passes", "ingest",
                  "batch", "training", "train", "codegen", "build"}),
    ("interface", {"web", "ui", "frontend", "front-end", "app", "apps", "cli", "client", "clients", "mobile",
                   "site", "www", "dashboard", "screens", "views", "pages", "commands", "sdk", "public-api"}),
    ("service", {"server", "service", "services", "daemon", "worker", "workers", "api", "gateway", "backend",
                 "svc", "lsp", "agent"}),
)
LANG_ROLE = {"Protocol Buffers": "contract", "GraphQL": "contract", "SQL": "storage", "HCL": "platform",
             "Shell": "tooling"}


def infer_role(node: dict, files) -> str:
    words = set()
    for p in node.get("paths") or []:
        if isinstance(p, str):
            words |= {w.lower() for w in norm_dir(p).split("/") if w}
    for key in ("id", "label"):
        if isinstance(node.get(key), str):
            words |= {w for w in node[key].lower().replace("_", "-").replace(" ", "-").split("-") if w}
    for role, vocab in ROLE_WORDS:
        if words & vocab:
            return role
    src = [f for f in files if f.cls == "source"]
    if src:
        counts: dict[str, int] = {}
        for f in src:
            counts[f.lang or ""] = counts.get(f.lang or "", 0) + 1
        lang = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))[0][0]
        if lang in LANG_ROLE:
            return LANG_ROLE[lang]
    return "library"


# =============================================================================================
# Static edges

def static_edges(doc, an) -> list[dict]:
    rows, parents = owner_table(doc)
    pairs: dict[tuple[str, str], set] = {}
    cache: dict[str, str | None] = {}

    def own(p):
        if p not in cache:
            cache[p] = owner_of(rows, p)
        return cache[p]
    for ref in an.refs:
        if ref.test:
            continue
        a, b = own(ref.src), own(ref.dst)
        if a is None or b is None or a == b:
            continue
        if a in ancestors(parents, b) or b in ancestors(parents, a):
            continue
        pairs.setdefault((a, b), set()).add((ref.src, ref.dst))
    return [{"from": a, "to": b, "kind": "static", "weight": len(refs)} for (a, b), refs in sorted(pairs.items())]


# =============================================================================================
# derive

def derive(doc: dict, root: str, analysis=None) -> dict:
    """A derived copy of `doc`. The input is not modified."""
    out = copy.deepcopy(doc)
    an = analysis or scanmod.analyse(root)
    repo = out.setdefault("repo", {})
    base = norm_dir(repo.get("root", ".")) if isinstance(repo.get("root", "."), str) else ""
    in_base = [f for p, f in sorted(an.files.items()) if not base or p.startswith(base + "/")]
    repo["revision"] = an.revision
    repo["stats"] = stats_for(in_base)

    rows, parents = owner_table(out)
    per_node: dict[str, list] = {}
    for f in in_base:
        nid = owner_of(rows, f.path)
        if nid is None:
            continue
        for x in [nid] + ancestors(parents, nid):
            per_node.setdefault(x, []).append(f)
    for n, depth, parent in _walk(out.get("nodes")):
        files = per_node.get(n["id"], [])
        n["stats"] = stats_for(files)
        if "role" not in n or n.get("role_inferred") is True:
            n["role"] = infer_role(n, files)
            n["role_inferred"] = True

    edges = out.get("edges")
    kept = [e for e in (edges or []) if not (isinstance(e, dict) and e.get("kind") == "static")]
    new = static_edges(out, an)
    if edges is not None or new:
        out["edges"] = kept + new
    return out


def changed_fields(before: dict, after: dict) -> list[str]:
    """Which derived fields differ: what `check` reports as drift."""
    out = []
    rb, ra = before.get("repo") or {}, after.get("repo") or {}
    for k in ("revision", "stats"):
        if rb.get(k) != ra.get(k):
            out.append(f"$.repo.{k}")
    nb = {n["id"]: n for n, _, _ in _walk(before.get("nodes"))}
    for n, _, _ in _walk(after.get("nodes")):
        old = nb.get(n["id"], {})
        for k in ("stats", "role", "role_inferred"):
            if old.get(k) != n.get(k):
                out.append(f"node '{n['id']}' {k}")
    sb = [e for e in before.get("edges") or [] if isinstance(e, dict) and e.get("kind") == "static"]
    sa = [e for e in after.get("edges") or [] if isinstance(e, dict) and e.get("kind") == "static"]
    if sb != sa:
        out.append("static edges")
    return out


# =============================================================================================
# --suggest-layers

AUTHORED_WEIGHT = 1000     # an authored call says which way the dependency runs: it outweighs imports


def _graph_from_map(doc, an):
    tops = [n["id"] for n in doc.get("nodes") or [] if isinstance(n, dict) and isinstance(n.get("id"), str)]
    rows, parents = owner_table(doc)

    def top_of(nid):
        chain = [nid] + ancestors(parents, nid)
        return chain[-1]
    weights: dict[tuple[str, str], int] = {}
    for e in static_edges(doc, an):
        a, b = top_of(e["from"]), top_of(e["to"])
        if a != b:
            weights[(a, b)] = weights.get((a, b), 0) + e["weight"]
    for e in doc.get("edges") or []:
        # a `call` is a dependency of `from` on `to`; a `data` link follows the flow and says nothing
        # about which side depends on the other, so it does not weigh in (as for lint.inversion)
        if isinstance(e, dict) and e.get("kind") == "call" and e.get("from") in parents and e.get("to") in parents:
            a, b = top_of(e["from"]), top_of(e["to"])
            if a != b:
                weights[(a, b)] = weights.get((a, b), 0) + AUTHORED_WEIGHT
    return tops, set(weights), weights


def _graph_from_scan(an):
    doc = scanmod.build_scan(an)
    nodes = [u["id"] for u in doc["units"]]
    weights = {(l["from"], l["to"]): l["references"] for l in doc["links"] if not l["test_only"]}
    return nodes, set(weights), weights


def break_cycles(nodes: list[str], edges: set, weights: dict) -> tuple[set, list]:
    """Real code is full of small cycles (a type imported back up the stack, an exception class
    raised from below), and condensing them can fold a whole repository into one layer. Before
    condensing, set aside the lighter direction of every two-way pair, then, inside each remaining
    cycle, its lightest edge, for as long as a cycle's edges differ in weight. A cycle whose edges
    all weigh the same is left whole and condensed. Deterministic."""
    w = lambda e: weights.get(e, 1)   # noqa: E731
    kept = set(edges)
    aside = sorted(e for e in kept if (e[1], e[0]) in kept and w(e) < w((e[1], e[0])))
    kept -= set(aside)
    while True:
        progressed = False
        for comp in _sccs(sorted(nodes), kept):
            if len(comp) < 2:
                continue
            members = set(comp)
            inner = sorted((w(e), e) for e in kept if e[0] in members and e[1] in members)
            if inner and inner[0][0] < inner[-1][0]:
                kept.discard(inner[0][1])
                aside.append(inner[0][1])
                progressed = True
        if not progressed:
            break
    return kept, aside


def _sccs(nodes, edges):
    """Tarjan, iterative, deterministic: components in a stable order."""
    succ = {n: sorted({b for a, b in edges if a == n}) for n in nodes}
    index, low, on, stack, comps = {}, {}, set(), [], []
    counter = [0]
    for start in nodes:
        if start in index:
            continue
        work = [(start, 0)]
        while work:
            v, i = work.pop()
            if i == 0:
                index[v] = low[v] = counter[0]
                counter[0] += 1
                stack.append(v)
                on.add(v)
            recurse = False
            for j in range(i, len(succ[v])):
                w = succ[v][j]
                if w not in index:
                    work.append((v, j + 1))
                    work.append((w, 0))
                    recurse = True
                    break
                if w in on:
                    low[v] = min(low[v], index[w])
            if recurse:
                continue
            if low[v] == index[v]:
                comp = []
                while True:
                    w = stack.pop()
                    on.discard(w)
                    comp.append(w)
                    if w == v:
                        break
                comps.append(sorted(comp))
            if work:
                parent = work[-1][0]
                low[parent] = min(low[parent], low[v])
    return comps


def suggest_layers(nodes: list[str], edges: set, max_layers: int = 6, linked_by: set | None = None) -> list[dict]:
    """Condense cycles, then layer by longest dependency path: the foundation is what depends on
    nothing, and each component sits one above the deepest thing it depends on. Parts with no
    links at all are placed on the surface layer."""
    nodes = sorted(nodes)
    comps = _sccs(nodes, edges)
    comp_of = {n: i for i, c in enumerate(comps) for n in c}
    csucc: dict[int, set] = {i: set() for i in range(len(comps))}
    for a, b in edges:
        if a in comp_of and b in comp_of and comp_of[a] != comp_of[b]:
            csucc[comp_of[a]].add(comp_of[b])
    linked = {a for a, _ in (linked_by or edges)} | {b for _, b in (linked_by or edges)}
    level: dict[int, int] = {}

    def depth(c):
        if c in level:
            return level[c]
        stack = [(c, iter(sorted(csucc[c])))]
        while stack:
            v, it = stack[-1]
            nxt = next((w for w in it if w not in level), None)
            if nxt is not None:
                stack.append((nxt, iter(sorted(csucc[nxt]))))
                continue
            stack.pop()
            level[v] = 0 if not csucc[v] else 1 + max(level[w] for w in csucc[v])
        return level[c]
    for i in range(len(comps)):
        depth(i)
    top_level = max(level.values(), default=0)
    for i, comp in enumerate(comps):
        if not any(n in linked for n in comp):
            level[i] = top_level
    levels = sorted(set(level.values()), reverse=True)     # surface first
    if len(levels) > max_layers:
        span = len(levels)
        bucket = {lv: min(max_layers - 1, (rank * max_layers) // span) for rank, lv in enumerate(levels)}
    else:
        bucket = {lv: rank for rank, lv in enumerate(levels)}
    layers: dict[int, list] = {}
    for i, comp in enumerate(comps):
        layers.setdefault(bucket[level[i]], []).extend(comp)
    out = []
    count = len(layers)
    for rank in sorted(layers):
        members = sorted(layers[rank])
        cycles = [c for c in comps if len(c) > 1 and set(c) <= set(members)]
        out.append({"id": f"layer-{rank + 1}", "label": "Surface" if rank == 0 else ("Foundation" if rank == count - 1 else f"Layer {rank + 1}"),
                    "members": members, "cycles": cycles})
    return out


def suggest(doc: dict | None, root: str, analysis=None) -> dict:
    an = analysis or scanmod.analyse(root)
    if doc and doc.get("nodes"):
        nodes, edges, weights = _graph_from_map(doc, an)
        basis = "top-level parts of the map"
    else:
        nodes, edges, weights = _graph_from_scan(an)
        basis = "units of the scan"
    kept, aside = break_cycles(nodes, edges, weights)
    return {"basis": basis, "layers": suggest_layers(nodes, kept, linked_by=edges),
            "set_aside": [{"from": a, "to": b, "weight": weights.get((a, b), 1)} for a, b in aside]}
