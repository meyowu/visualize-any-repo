"""Stage 1: `repo3d scan`. Facts about a tree, never meaning.

Discovery (git or a bounded walk), classification, units and static links in three tiers
(manifests, imports, co-change hints), and the signals an author needs. The same analysis feeds
`derive` (file-level references and line counts) and `validate --root` (which files are source).

The scanner degrades, it never refuses: an unreadable manifest is a warning, an unknown language is
counted in `coverage`, and every truncation is reported.
"""
from __future__ import annotations

import fnmatch
import os
import posixpath
import re
import subprocess
from dataclasses import dataclass, field

from . import extractors as X
from .textutil import dumps_sorted, redact

DEFAULT_MAX_FILES = 60_000
SCAN_MAX_BYTES = 1 << 20
MAX_READ = 2 << 20               # files larger than this are counted, not read
HEAD_BYTES = 8192
WALK_IGNORE = {".git", "node_modules", "dist", "build", "target", ".venv", "__pycache__", "vendor", "Pods",
               ".gradle", ".terraform", ".hg", ".svn"}
CONTAINERS = {"src", "lib", "libs", "pkg", "packages", "apps", "app", "services", "crates", "cmd", "internal",
              "modules", "components", "source", "Sources", "projects", "plugins", "extensions"}
COCHANGE_COMMITS = 400
COCHANGE_MAX_UNITS_PER_COMMIT = 8
MAX_LEADS = 400
MAX_EXTERNAL_DEPS = 30


class ScanError(Exception):
    """A problem with the inputs (exit code 2), not with the tree's contents."""


@dataclass
class FileInfo:
    path: str
    cls: str
    lang: str | None
    size: int
    lines: int = 0
    lfs: bool = False


@dataclass(frozen=True)
class Ref:
    src: str
    dst: str
    kind: str
    line: int
    test: bool


@dataclass
class Unit:
    dir: str
    names: list = field(default_factory=list)
    manifests: list = field(default_factory=list)
    ecosystems: set = field(default_factory=set)
    deps: list = field(default_factory=list)          # (Dep, manifest path)
    externals: list = field(default_factory=list)     # (name, test, ecosystem)
    files: list = field(default_factory=list)
    from_manifest: bool = False

    @property
    def id(self) -> str:
        return self.dir or "."


@dataclass
class Analysis:
    root: str
    mode: str
    revision: str | None
    scope: str | None
    files: dict
    listed: int
    refs: list = field(default_factory=list)
    unresolved: list = field(default_factory=list)    # (src, lang, spec)
    manifests: list = field(default_factory=list)
    units: list = field(default_factory=list)
    unit_of: dict = field(default_factory=dict)
    entries: list = field(default_factory=list)
    leads: list = field(default_factory=list)
    warnings: list = field(default_factory=list)
    submodules: list = field(default_factory=list)
    action_externals: list = field(default_factory=list)
    understood: set = field(default_factory=set)      # source files some extractor read
    git_prefix: str = ""
    loose: list = field(default_factory=list)          # files no unit owns
    manifest_links: list = field(default_factory=list)  # (from unit, to unit, test)
    declared_externals: list = field(default_factory=list)  # (name, ecosystem, unit, test)
    fixture_manifests: int = 0                          # manifests of test fixtures, set aside
    python_roots: list = field(default_factory=list)

    def warn(self, code: str, message: str, path: str | None = None):
        w = {"code": code, "message": message}
        if path is not None:
            w["path"] = path
        self.warnings.append(w)


# =============================================================================================
# Discovery

def _git(root: str, *args: str) -> tuple[int, bytes]:
    env = dict(os.environ, LC_ALL="C", GIT_OPTIONAL_LOCKS="0")
    try:
        proc = subprocess.run(["git", "-C", root, *args], capture_output=True, env=env, timeout=120)
    except (OSError, subprocess.SubprocessError):
        return 1, b""
    return proc.returncode, proc.stdout


def git_revision(root: str) -> str | None:
    rc, out = _git(root, "rev-parse", "--is-inside-work-tree")
    if rc != 0 or out.strip() != b"true":
        return None
    rc, out = _git(root, "rev-parse", "--short", "HEAD")
    return out.decode().strip() or None if rc == 0 else None


def _is_git(root: str) -> bool:
    rc, out = _git(root, "rev-parse", "--is-inside-work-tree")
    return rc == 0 and out.strip() == b"true"


def _norm_rel(path: str) -> str | None:
    p = path.replace("\\", "/").strip()
    while p.startswith("./"):
        p = p[2:]
    p = posixpath.normpath(p) if p else p
    if not p or p == "." or p.startswith("../") or p == ".." or p.startswith("/"):
        return None
    return p


def _gitignore(root: str):
    path = os.path.join(root, ".gitignore")
    pats = []
    if os.path.isfile(path):
        with open(path, encoding="utf-8", errors="replace") as fh:
            for line in fh:
                s = line.strip()
                if not s or s.startswith("#") or s.startswith("!"):
                    continue
                dir_only = s.endswith("/")
                s = s.rstrip("/")
                anchored = s.startswith("/") or "/" in s
                pats.append((s.lstrip("/"), dir_only, anchored))

    def ignored(rel: str, is_dir: bool) -> bool:
        base = rel.rsplit("/", 1)[-1]
        for s, dir_only, anchored in pats:
            if dir_only and not is_dir:
                continue
            if anchored:
                if fnmatch.fnmatchcase(rel, s):
                    return True
            elif fnmatch.fnmatchcase(base, s):
                return True
        return False
    return ignored


def discover(root: str, scope: str | None, files_from: str | None, max_files: int, an: Analysis) -> list[str]:
    """Relative POSIX paths of the files to analyse, sorted."""
    listed: list[str] = []
    if files_from is not None:
        an.mode = "files-from"
        try:
            with open(files_from, encoding="utf-8") as fh:
                raw = fh.read().splitlines()
        except OSError as exc:
            raise ScanError(f"cannot read --files-from list: {exc.strerror}") from None
        missing = 0
        for line in raw:
            rel = _norm_rel(line)
            if rel is None:
                continue
            full = os.path.join(root, rel)
            if os.path.isfile(full) and not os.path.islink(full):
                listed.append(rel)
            else:
                missing += 1
        if missing:
            an.warn("scan.files_from_missing", f"{missing} entries of the --files-from list are not files under the root and were skipped")
        an.revision = git_revision(root)
    elif _is_git(root):
        an.mode = "git"
        an.revision = git_revision(root)
        rc, out = _git(root, "ls-files", "-z", "--stage")
        if rc != 0:
            raise ScanError("git ls-files failed")
        for rec in out.split(b"\0"):
            if not rec:
                continue
            meta, _, name = rec.partition(b"\t")
            rel = name.decode("utf-8", "surrogateescape")
            mode = meta.split(b" ")[0]
            if mode == b"160000":
                full = os.path.join(root, rel)
                checked_out = os.path.isdir(full) and bool(os.listdir(full))
                an.submodules.append({"path": rel, "checked_out": checked_out})
                if not checked_out:
                    an.warn("scan.submodule_missing", f"submodule {rel} is not checked out; its files are not scanned", rel)
                continue
            if mode == b"120000":
                continue
            listed.append(rel)
        rc, out = _git(root, "ls-files", "-z", "--others", "--exclude-standard")
        listed += [r.decode("utf-8", "surrogateescape") for r in out.split(b"\0") if r]
        sub_prefixes = tuple(s["path"] + "/" for s in an.submodules)
        listed = sorted({p for p in listed
                         if not p.startswith(sub_prefixes)
                         and os.path.isfile(os.path.join(root, p))
                         and not os.path.islink(os.path.join(root, p))})
        rc, out = _git(root, "rev-parse", "--show-prefix")
        an.git_prefix = out.decode().strip() if rc == 0 else ""
    else:
        an.mode = "walk"
        ignored = _gitignore(root)
        top = os.path.join(root, scope) if scope else root
        stopped = False
        for dirpath, dirnames, filenames in os.walk(top, followlinks=False):
            rel_dir = os.path.relpath(dirpath, root).replace(os.sep, "/")
            rel_dir = "" if rel_dir == "." else rel_dir
            dirnames[:] = sorted(d for d in dirnames
                                 if d not in WALK_IGNORE
                                 and not os.path.islink(os.path.join(dirpath, d))
                                 and not ignored(posixpath.join(rel_dir, d) if rel_dir else d, True))
            for fn in sorted(filenames):
                rel = posixpath.join(rel_dir, fn) if rel_dir else fn
                if os.path.islink(os.path.join(dirpath, fn)) or ignored(rel, False):
                    continue
                listed.append(rel)
                if len(listed) >= max_files:
                    stopped = True
                    break
            if stopped:
                break
        if stopped:
            an.warn("scan.truncated", f"the directory walk stopped after --max-files={max_files} files; "
                                      "map one product at a time with --scope <dir>")
        listed.sort()
    if scope:
        prefix = scope.rstrip("/") + "/"
        listed = [p for p in listed if p.startswith(prefix)]
    an.listed = len(listed)
    if len(listed) > max_files:
        listed = _fair_share(listed, max_files)
        an.warn("scan.truncated", f"scanned {len(listed)} of {an.listed} files (--max-files={max_files}), "
                                  "shared evenly between workspace packages; map one product at a time with --scope <dir>")
    return listed


def _fair_share(paths: list[str], budget: int) -> list[str]:
    """At most `budget` paths, taken round-robin from each workspace package so that every package
    is represented. Deterministic."""
    manifest_dirs = sorted({posixpath.dirname(p) for p in paths if X.manifest_parser(p)}, key=lambda d: -len(d))

    def group(p):
        for d in manifest_dirs:
            if d == "" or p.startswith(d + "/"):
                if d:
                    return d
        return p.split("/", 1)[0] if "/" in p else ""
    groups: dict[str, list[str]] = {}
    for p in paths:
        groups.setdefault(group(p), []).append(p)
    keys = sorted(groups)
    picked = []
    i = 0
    while len(picked) < budget:
        progressed = False
        for k in keys:
            if i < len(groups[k]):
                picked.append(groups[k][i])
                progressed = True
                if len(picked) >= budget:
                    break
        if not progressed:
            break
        i += 1
    return sorted(picked)


# =============================================================================================
# Analysis

def _count_lines(data: bytes) -> int:
    if not data:
        return 0
    return data.count(b"\n") + (0 if data.endswith(b"\n") else 1)


def analyse(root: str, scope: str | None = None, files_from: str | None = None,
            max_files: int = DEFAULT_MAX_FILES, light: bool = False) -> Analysis:
    """Everything the scanner knows about `root`. With `light`, only discovery and classification
    (what `validate --root` needs)."""
    if not os.path.isdir(root):
        raise ScanError(f"root is not a directory: {root}")
    root = os.path.realpath(root)
    if scope:
        s = _norm_rel(scope)
        if s is None or not os.path.isdir(os.path.join(root, s)):
            raise ScanError(f"--scope must be a directory inside the root: {scope}")
        scope = s
    an = Analysis(root=root, mode="walk", revision=None, scope=scope, files={}, listed=0)
    paths = discover(root, scope, files_from, max_files, an)

    specs: list[tuple[str, str, str, X.Spec, str]] = []   # (src, lang, kind, spec, resolver key)
    declared: dict[str, list[str]] = {}
    sql_models: dict[str, list[str]] = {}
    unreadable = 0
    for rel in paths:
        full = os.path.join(root, rel)
        try:
            size = os.path.getsize(full)
            with open(full, "rb") as fh:
                head = fh.read(HEAD_BYTES)
                cls, lang, lfs = X.classify(rel, head)
                data = head
                manifest = cls == "config" and X.manifest_parser(rel) is not None
                need_text = not lfs and size <= MAX_READ and (manifest or (not light and cls in ("source", "test", "config")))
                if (need_text or cls in ("source", "test")) and size > len(head) and size <= MAX_READ and not lfs:
                    data = head + fh.read()
        except OSError:
            unreadable += 1
            continue
        info = FileInfo(rel, cls, lang, size, lfs=lfs)
        an.files[rel] = info
        if cls in ("source", "test") and not lfs:
            info.lines = _count_lines(data) if size <= MAX_READ else 0
        if rel.endswith(".sql"):
            sql_models.setdefault(posixpath.basename(rel)[:-4], []).append(rel)
        if lfs or size > MAX_READ or cls not in ("source", "test", "config") or (light and not manifest):
            continue
        _read_text(an, rel, cls, lang, data.decode("utf-8", errors="replace"), specs, declared, light)
    if unreadable:
        an.warn("scan.unreadable", f"{unreadable} files could not be read and were skipped")
    for rel in _member_code_in_docs_dirs(an):
        info = an.files[rel]
        info.cls = "source"
        if info.size > MAX_READ:
            continue
        try:
            with open(os.path.join(root, rel), "rb") as fh:
                data = fh.read()
        except OSError:
            continue
        info.lines = _count_lines(data)
        if not light:
            _read_text(an, rel, "source", info.lang, data.decode("utf-8", errors="replace"), specs, declared, light)
    if light:
        return an

    _drop_fixture_manifests(an)
    index = _build_index(an, declared, sql_models)
    readers = {"reader:" + r.name: r for r in X.FORMAT_READERS}
    seen = set()
    for src, lang, kind, sp, key in specs:
        resolver = readers[key].resolve if key in readers else X.ROW_BY_NAME[key].resolve
        try:
            targets = resolver(index, src, sp.text)
        except Exception:
            targets = []
        if not targets:
            if kind == "import":
                an.unresolved.append((src, lang, sp.text))
            continue
        test = an.files[src].cls == "test"
        for dst in targets:
            if dst == src or dst not in an.files:
                continue
            if not test and an.files[dst].cls == "test":
                continue    # production code does not import test fixtures: a name collision

            key2 = (src, dst, kind, sp.line)
            if key2 in seen:
                continue
            seen.add(key2)
            an.refs.append(Ref(src, dst, "import" if kind == "import" else kind, sp.line, test))
    _build_units(an)
    return an


def _read_text(an: Analysis, rel: str, cls: str, lang: str | None, text: str, specs: list, declared: dict,
               light: bool):
    """Read one source, test or config file: its manifest, imports, references, entries and leads.
    With `light`, manifests only."""
    parse = X.manifest_parser(rel)
    if parse is not None:
        try:
            an.manifests.append(parse(rel, text))
            if cls in ("source", "test"):
                an.understood.add(rel)      # e.g. Terraform: read by its manifest tier
        except Exception as exc:   # degrade, never refuse
            an.warn("scan.manifest_unparseable", f"could not read {rel}: {type(exc).__name__}: {str(exc)[:160]}", rel)
    if light:
        return
    if cls in ("source", "test"):
        row = X.row_for(rel, lang)
        if row is not None:
            an.understood.add(rel)
            for sp in row.extract(text):
                specs.append((rel, lang or row.name, "import", sp, row.name))
            if row.declares:
                for name in row.declares(rel, text):
                    declared.setdefault(name, []).append(rel)
    for reader in X.FORMAT_READERS:
        if reader.applies(rel):
            found = reader.extract(text)
            if found or (cls == "source" and lang in ("Protocol Buffers", "SQL")):
                if cls in ("source", "test"):
                    an.understood.add(rel)
            for sp in found:
                specs.append((rel, lang or "", reader.name, sp, "reader:" + reader.name))
    if rel.startswith(".github/") or posixpath.basename(rel) in ("action.yml", "action.yaml"):
        for m in X.ACTIONS_EXTERNAL.finditer(text):
            an.action_externals.append(m.group(1))
    if cls == "source":
        an.entries += X.find_entries(rel, lang, text)
        an.leads += X.find_leads(rel, text)


def _rel_to_scope(path_dir: str, scope: str | None) -> str:
    if scope and (path_dir == scope or path_dir.startswith(scope + "/")):
        return path_dir[len(scope):].lstrip("/")
    return path_dir


def _workspace_lists(an: Analysis, d: str, outside) -> bool:
    """Whether a workspace manifest for which `outside(manifest dir)` holds lists `d` as a member."""
    for m in an.manifests:
        if not m.members or not outside(m.dir):
            continue
        for pat in m.members:
            full = posixpath.normpath(posixpath.join(m.dir, pat)) if m.dir else posixpath.normpath(pat)
            if X.glob_match(d, full):
                return True
    return False


def _in_docs_dir(path_dir: str, scope: str | None) -> bool:
    rel = _rel_to_scope(path_dir, scope)
    return any(c in X.DOCS_DIRS for c in rel.split("/")) if rel else False


def _member_code_in_docs_dirs(an: Analysis) -> list[str]:
    """Code under a `docs/` directory is documentation (snippets, a site's theme), unless the
    directory is a package that a workspace outside it lists as a member (typst's `docs` crate, the
    program that generates the documentation). Those files are source."""
    dirs = sorted({m.dir for m in an.manifests if m.dir and _in_docs_dir(m.dir, an.scope)
                   and _workspace_lists(an, m.dir, lambda d: not _in_docs_dir(d, an.scope))})
    if not dirs:
        return []
    out = []
    for rel, f in an.files.items():
        if f.cls == "docs" and f.lang and not f.lfs and any(rel.startswith(d + "/") for d in dirs):
            out.append(rel)
    return sorted(out)


def _in_test_dir(path_dir: str, scope: str | None) -> bool:
    rel = path_dir
    if scope and (rel == scope or rel.startswith(scope + "/")):
        rel = rel[len(scope):].lstrip("/")
    return any(c in X.TEST_DIRS for c in rel.split("/")) if rel else False


def _drop_fixture_manifests(an: Analysis):
    """Manifests inside test directories (`tests/fixtures/app/pyproject.toml`) describe test data,
    not parts of this repository. Unless a workspace outside the tests lists them as members, they
    define no unit, no import root and no dependency; their files stay with the enclosing unit."""
    kept = []
    for m in an.manifests:
        if _in_test_dir(m.dir, an.scope) and not _workspace_lists(an, m.dir, lambda d: not _in_test_dir(d, an.scope)):
            an.fixture_manifests += 1
            continue
        kept.append(m)
    an.manifests = kept


def _build_index(an: Analysis, declared: dict, sql_models: dict) -> X.Index:
    index = X.Index(set(an.files))
    index.test_files = {p for p, f in an.files.items() if f.cls == "test"}
    index.declared = declared
    index.sql_models = {k: sorted(v, key=lambda p: (not p.startswith("models/") and "/models/" not in p, p))
                        for k, v in sql_models.items()}
    files = index.sorted_files
    dirs = set()
    for f in files:
        d = posixpath.dirname(f)
        while d:
            dirs.add(d)
            d = posixpath.dirname(d)
    py_roots = {""}
    for d in dirs:
        if posixpath.basename(d) in ("src", "lib", "python"):
            py_roots.add(d)
    for m in an.manifests:
        if m.ecosystem == "python":
            py_roots.add(m.dir)
            if posixpath.join(m.dir, "src") in dirs or (not m.dir and "src" in dirs):
                py_roots.add(posixpath.join(m.dir, "src") if m.dir else "src")
    declared_roots = {r for r in py_roots if r}

    def under_declared_root(d: str) -> bool:
        a = posixpath.dirname(d)
        while a:
            if a in declared_roots:
                return True
            a = posixpath.dirname(a)
        return False
    for f in files:
        if f.endswith("/__init__.py"):
            pkg = posixpath.dirname(f)
            parent = posixpath.dirname(pkg)
            if posixpath.join(parent, "__init__.py") not in index.files if parent else "__init__.py" not in index.files:
                # The directory above a top-level package is an import root, unless it sits inside a
                # root already: then it is a namespace package (PEP 420), as `src/poetry/` is in a
                # project whose packages are `poetry.console`, `poetry.json`, ...
                if not under_declared_root(parent):
                    py_roots.add(parent)
    index.python_roots = sorted(py_roots)
    an.python_roots = index.python_roots
    index.ruby_roots = sorted({""} | {d for d in dirs if posixpath.basename(d) == "lib"})
    tsconfigs = {}
    for m in an.manifests:
        if m.ecosystem == "npm" and m.name:
            index.js_packages[m.name] = m.dir
        elif m.ecosystem == "tsconfig":
            tsconfigs[m.path] = m
        elif m.ecosystem == "go" and m.name:
            index.go_modules[m.name] = m.dir
        elif m.ecosystem == "cargo" and m.unit:
            index.rust_crate_dirs.append(m.dir)
            if m.name:
                index.rust_crates[m.name.replace("-", "_")] = m.dir
        elif m.ecosystem == "swiftpm":
            for tdir, tname in m.targets:
                index.swift_targets[tname] = tdir
        elif m.ecosystem == "dart" and m.name:
            index.dart_packages[m.name] = m.dir
        elif m.ecosystem == "composer":
            index.psr4 += m.extra.get("psr4", [])
    for name, d in index.js_packages.items():
        pkg = next(m for m in an.manifests if m.ecosystem == "npm" and m.name == name)
        entry = None
        for field_name in ("source", "types", "main"):
            val = pkg.extra.get(field_name)
            if val:
                entry = X._try_js(index, posixpath.join(d, val))
                if entry:
                    break
        entry = entry or X._try_js(index, posixpath.join(d, "src", "index")) or X._try_js(index, posixpath.join(d, "index"))
        if entry:
            index.js_entries[name] = entry
    for path, m in sorted(tsconfigs.items()):
        base_url = m.extra.get("baseUrl")
        paths = m.extra.get("paths") or {}
        ext = m.extra.get("extends")
        if (base_url is None and not paths) and isinstance(ext, str) and ext.startswith("."):
            parent = tsconfigs.get(posixpath.normpath(posixpath.join(m.dir, ext if ext.endswith(".json") else ext + ".json")))
            if parent is not None:
                base_url = parent.extra.get("baseUrl")
                paths = parent.extra.get("paths") or {}
                cfg_dir = parent.dir
            else:
                cfg_dir = m.dir
        else:
            cfg_dir = m.dir
        if base_url is None and not paths:
            index.tsconfigs.setdefault(m.dir, (None, []))
            continue
        base_dir = posixpath.normpath(posixpath.join(cfg_dir, base_url or "."))
        base_dir = "" if base_dir == "." else base_dir
        plist = [(k, [t for t in v if isinstance(t, str)]) for k, v in sorted(paths.items()) if isinstance(v, list)]
        index.tsconfigs[m.dir] = (base_dir, plist)
    images = {}
    for f in files:
        b = posixpath.basename(f)
        if b == "Dockerfile" or b == "Containerfile":
            d = posixpath.dirname(f)
            images.setdefault(posixpath.basename(d) if d else "", f)
    for m in an.manifests:
        if m.ecosystem == "compose":
            for name, tdir in sorted(m.extra.get("services", {}).items()):
                if tdir is None:
                    continue
                df = posixpath.join(tdir, "Dockerfile") if tdir else "Dockerfile"
                if df in index.files:
                    images.setdefault(name, df)
    index.images = images
    return index


# =============================================================================================
# Units

def _norm_name(name: str) -> str:
    return re.sub(r"[-_.]+", "-", name.strip().lower())


def _split(paths: list[str], base: str, files: dict) -> tuple[str, dict[str, list[str]]]:
    """Group files into child directories of `base`, after descending from `base` through
    directories that are the only home of all source files. Files outside the final base are
    grouped by their first path component."""
    for _ in range(6):
        prefix = base + "/" if base else ""
        src = [p for p in paths if files[p].cls == "source" and p.startswith(prefix)]
        tops = {p[len(prefix):].split("/", 1)[0] for p in src if "/" in p[len(prefix):]}
        root_src = any("/" not in p[len(prefix):] for p in src)
        if src and not root_src and len(tops) == 1:
            base = prefix + tops.pop()
            continue
        break
    prefix = base + "/" if base else ""
    groups: dict[str, list[str]] = {}
    for p in paths:
        if base and not p.startswith(prefix):
            key = p.split("/", 1)[0] if "/" in p else ""
        else:
            rest = p[len(prefix):]
            key = prefix + rest.split("/", 1)[0] if "/" in rest else base
        groups.setdefault(key, []).append(p)
    return base, groups


def _subdivide(paths: list[str], base: str, files: dict, depth: int = 0) -> dict[str, list[str]]:
    """Directory units for a tree with no useful manifest structure. A group that holds most of the
    source files is split again, so `src/pkg/{a,b,c}` yields a, b and c rather than `src`."""
    base, groups = _split(paths, base, files)
    total = sum(1 for p in paths if files[p].cls == "source")
    out: dict[str, list[str]] = {}
    for key, ps in sorted(groups.items()):
        n_src = sum(1 for p in ps if files[p].cls == "source")
        nested = any(files[p].cls == "source" and "/" in p[len(key) + 1:] for p in ps) if key else False
        if depth < 3 and key and key != base and total and n_src * 2 >= total and nested:
            sub = _subdivide(ps, key, files, depth + 1)
            if len(sub) > 1:
                out.update(sub)
                continue
        out[key] = ps
    return out


def _build_units(an: Analysis):
    by_dir: dict[str, Unit] = {}
    target_dir: dict[str, str] = {}        # cmake / swift / bazel target name -> unit dir
    names: dict[str, str] = {}             # normalised package name -> unit dir
    go_mods: dict[str, str] = {}
    gradle_projects: dict[str, str] = {}

    def unit(d: str) -> Unit:
        d = "" if d in (".", "") else d
        if d not in by_dir:
            by_dir[d] = Unit(d)
        return by_dir[d]

    for m in an.manifests:
        if m.ecosystem == "gradle" and "gradle_projects" in m.extra:
            for gp, d in m.extra["gradle_projects"].items():
                gradle_projects[gp] = posixpath.normpath(posixpath.join(m.dir, d)) if m.dir else posixpath.normpath(d)
    for m in an.manifests:
        if m.ecosystem == "tsconfig":
            continue
        if m.unit:
            u = unit(m.unit_dir if m.unit_dir is not None else m.dir)
            u.from_manifest = True
            u.manifests.append(m.path)
            u.ecosystems.add(m.ecosystem)
            if m.name:
                u.names.append(m.name)
                names.setdefault(_norm_name(m.name), u.dir)
            for a in m.aliases:
                names.setdefault(_norm_name(a), u.dir)
                target_dir.setdefault(a, u.dir)
            if m.ecosystem == "go" and m.name:
                go_mods[m.name] = u.dir
            for dep in m.deps:
                u.deps.append((dep, m))
            for name, test in m.externals:
                u.externals.append((name, test, m.ecosystem))
        for tdir, tname in m.targets:
            u = unit(tdir)
            u.from_manifest = True
            u.manifests.append(m.path)
            u.ecosystems.add(m.ecosystem)
            u.names.append(tname)
            target_dir.setdefault(tname, u.dir)
            names.setdefault(_norm_name(tname), u.dir)
        if m.ecosystem == "gradle" and m.path.endswith(("build.gradle", "build.gradle.kts")):
            for gp, d in gradle_projects.items():
                if d == m.dir:
                    names.setdefault(_norm_name(gp.strip(":").replace(":", "-")), m.dir)
    # Target-level dependencies (Package.swift, CMake, compose) belong to the unit of the target.
    for m in an.manifests:
        for tname, dep in m.target_deps:
            src_dir = target_dir.get(tname)
            if m.ecosystem == "compose":
                src_dir = m.extra.get("services", {}).get(tname)
            elif m.ecosystem == "cmake":
                src_dir = m.dir if tname in m.aliases else target_dir.get(tname, m.dir)
            if src_dir is None:
                continue
            unit(src_dir).deps.append((dep, m))
        if m.ecosystem != "tsconfig" and not m.unit:
            for name, test in m.externals:
                an.declared_externals.append((name, m.ecosystem, None, test))

    # Assign files to the deepest unit that contains them.
    unit_dirs = sorted(by_dir, key=lambda d: -len(d))

    def owner(path: str) -> str | None:
        for d in unit_dirs:
            if d == "" or path.startswith(d + "/"):
                return d
        return None

    assigned: dict[str, list[str]] = {}
    loose: list[str] = []
    for p in sorted(an.files):
        d = owner(p)
        if d is None:
            loose.append(p)
        else:
            assigned.setdefault(d, []).append(p)

    def has_code(ps):
        return any(an.files[p].cls in ("source", "test") for p in ps)

    code_units = [d for d in by_dir if has_code(assigned.get(d, []))]
    # Units without code fold into their parent or become loose files.
    for d in sorted(by_dir, key=lambda d: -len(d)):
        if d in code_units:
            continue
        files_here = assigned.pop(d, [])
        parent = None
        for cand in sorted(code_units, key=lambda c: -len(c)):
            if cand == "" or d.startswith(cand + "/"):
                parent = cand
                break
        if parent is not None:
            assigned.setdefault(parent, []).extend(files_here)
        else:
            loose.extend(files_here)
    final: dict[str, Unit] = {d: by_dir[d] for d in code_units}
    if len(final) < 2:
        # One package (or none): split it into directory units so the author has something to read.
        base = code_units[0] if code_units else ""
        pool = assigned.pop(base, []) + loose
        loose = []
        groups = _subdivide(sorted(pool), base, an.files)
        for d, ps in groups.items():
            if d in final:
                assigned.setdefault(d, []).extend(ps)
                continue
            if not has_code(ps):
                loose.extend(ps)
                continue
            if d == base and base in by_dir:
                final[d] = by_dir[base]
            else:
                final[d] = Unit(d)
            assigned.setdefault(d, []).extend(ps)
    else:
        groups: dict[str, list[str]] = {}
        for p in loose:
            parts = p.split("/")
            if len(parts) == 1:
                key = ""
            elif parts[0] in CONTAINERS and len(parts) > 2:
                key = parts[0] + "/" + parts[1]
            else:
                key = parts[0]
            groups.setdefault(key, []).append(p)
        loose = []
        for key, ps in sorted(groups.items()):
            if key in final or not has_code(ps):
                if key in final:
                    assigned.setdefault(key, []).extend(ps)
                else:
                    loose.extend(ps)
                continue
            final[key] = Unit(key)
            assigned.setdefault(key, []).extend(ps)
    for d, u in final.items():
        u.files = sorted(assigned.get(d, []))
        for p in u.files:
            an.unit_of[p] = u.id
    an.units = [final[d] for d in sorted(final)]
    an.loose = sorted(loose)

    # Manifest-declared dependencies become file references between manifests.
    primary = {u.id: sorted(u.manifests)[0] for u in an.units if u.manifests}
    def unit_for_dir(d: str) -> str | None:
        d = posixpath.normpath(d) if d else ""
        d = "" if d == "." else d
        best = None
        for u in an.units:
            if u.dir == d or (u.dir and d.startswith(u.dir + "/")) or u.dir == "":
                if best is None or len(u.dir) > len(best.dir):
                    best = u
        return best.id if best is not None else None

    for u in an.units:
        for dep, m in u.deps:
            target = None
            if dep.how == "name":
                d = names.get(_norm_name(dep.ref))
                if d is None and m.ecosystem == "go":
                    for mod, md in go_mods.items():
                        if dep.ref == mod:
                            d = md
                if d is not None:
                    target = unit_for_dir(d)
                else:
                    an.declared_externals.append((dep.ref, m.ecosystem, u.id, dep.test))
            elif dep.how == "path":
                target = unit_for_dir(posixpath.normpath(posixpath.join(m.dir, dep.ref)))
            elif dep.how == "target":
                ref = dep.ref
                if m.ecosystem == "bazel":
                    if ref.startswith("//"):
                        pkg = ref[2:].split(":")[0]
                    elif ref.startswith(":"):
                        pkg = m.dir
                    else:
                        pkg = posixpath.join(m.dir, ref.split(":")[0])
                    target = unit_for_dir(pkg)
                elif ref in target_dir:
                    target = unit_for_dir(target_dir[ref])
                else:
                    an.declared_externals.append((ref, m.ecosystem, u.id, dep.test))
            elif dep.how == "gradle":
                d = gradle_projects.get(dep.ref, dep.ref.strip(":").replace(":", "/"))
                target = unit_for_dir(d)
            elif dep.how == "compose":
                d = m.extra.get("services", {}).get(dep.ref)
                if d is not None:
                    target = unit_for_dir(d)
            if target is None or target == u.id:
                continue
            an.manifest_links.append((u.id, target, dep.test))
            src_file = m.path
            dst_file = primary.get(target)
            if dst_file and src_file in an.files and dst_file != src_file:
                an.refs.append(Ref(src_file, dst_file, "manifest", 1, dep.test))
        for name, test, eco in u.externals:
            an.declared_externals.append((name, eco, u.id, test))


def _deepest(by_dir: dict, d: str) -> str | None:
    best = None
    for k in by_dir:
        if k == "" or k == d or d.startswith(k + "/"):
            if best is None or len(k) > len(best):
                best = k
    return best


# =============================================================================================
# Co-change hints (tier 3)

def cochange(an: Analysis) -> list[dict]:
    if an.mode != "git" or an.revision is None:
        return []
    rc, out = _git(an.root, "log", f"-n{COCHANGE_COMMITS}", "--name-only", "--no-renames", "--format=%x1e")
    if rc != 0:
        return []
    prefix = an.git_prefix
    understood = an.understood
    counts: dict[tuple[str, str], int] = {}
    for commit in out.decode("utf-8", "replace").split("\x1e"):
        touched = set()
        hint = False
        for line in commit.splitlines():
            line = line.strip()
            if not line or (prefix and not line.startswith(prefix)):
                continue
            rel = line[len(prefix):]
            unit = an.unit_of.get(rel)
            if unit is None:
                continue
            touched.add(unit)
            info = an.files.get(rel)
            if info is not None and info.cls in ("source", "config") and rel not in understood \
                    and not X.manifest_parser(rel):
                hint = True
        if not hint or len(touched) < 2 or len(touched) > COCHANGE_MAX_UNITS_PER_COMMIT:
            continue
        ts = sorted(touched)
        for i in range(len(ts)):
            for j in range(i + 1, len(ts)):
                counts[(ts[i], ts[j])] = counts.get((ts[i], ts[j]), 0) + 1
    pairs = [{"units": [a, b], "commits": n} for (a, b), n in counts.items() if n >= 2]
    pairs.sort(key=lambda p: (-p["commits"], p["units"]))
    return pairs[:40]


# =============================================================================================
# scan.json

def _languages(files: list[FileInfo], key: str = "files") -> list[dict]:
    agg: dict[str, list[int]] = {}
    for f in files:
        if f.cls == "source" and f.lang:
            a = agg.setdefault(f.lang, [0, 0])
            a[0] += 1
            a[1] += f.lines
    return [{"name": k, "files": v[0], "lines": v[1]} for k, v in sorted(agg.items(), key=lambda kv: (-kv[1][1], -kv[1][0], kv[0]))]


def build_scan(an: Analysis, max_bytes: int = SCAN_MAX_BYTES) -> dict:
    files = an.files
    by_class = {c: 0 for c in X.CLASSES}
    for f in files.values():
        by_class[f.cls] += 1
    lfs = sum(1 for f in files.values() if f.lfs)

    # unit-level links
    links: dict[tuple[str, str], dict] = {}
    for r in an.refs:
        a, b = an.unit_of.get(r.src), an.unit_of.get(r.dst)
        if a is None or b is None or a == b:
            continue
        rec = links.setdefault((a, b), {"tiers": set(), "prod": set(), "test": set()})
        rec["tiers"].add("manifest" if r.kind == "manifest" else "imports")
        (rec["test"] if r.test else rec["prod"]).add((r.src, r.dst))
    for a, b, test in an.manifest_links:
        rec = links.setdefault((a, b), {"tiers": set(), "prod": set(), "test": set()})
        rec["tiers"].add("manifest")
        (rec["test"] if test else rec["prod"]).add(("manifest", a, b))
    link_list = []
    for (a, b), rec in sorted(links.items()):
        link_list.append({"from": a, "to": b, "tiers": sorted(rec["tiers"]),
                          "references": len(rec["prod"]) + len(rec["test"]),
                          "test_only": not rec["prod"]})

    entries_by_unit: dict[str, list] = {}
    other_entries = []
    for path, line, kind, text in sorted(an.entries + [e for m in an.manifests for e in m.entries]):
        rec = {"path": path, "line": line, "kind": kind, "text": redact(text)}
        u = an.unit_of.get(path)
        if u is None:
            # manifests and Dockerfiles may sit above the code they describe
            d = posixpath.dirname(path)
            cands = [x.id for x in an.units if x.dir == d or (d and x.dir.startswith(d + "/"))]
            u = cands[0] if len(cands) == 1 else None
        if u is None:
            other_entries.append(rec)
        else:
            entries_by_unit.setdefault(u, []).append(rec)

    prod_partners: dict[str, set] = {u.id: set() for u in an.units}
    for link in link_list:
        if not link["test_only"]:
            prod_partners[link["from"]].add(link["to"])
            prod_partners[link["to"]].add(link["from"])
    code_units = [u for u in an.units if any(files[p].cls == "source" for p in u.files)]
    isolated = sorted(u.id for u in code_units if not prod_partners[u.id]) if len(code_units) >= 2 else []

    git_ok = an.mode == "git" and an.revision is not None
    units_out = []
    tiers_count = {"manifest": 0, "imports": 0, "cochange": 0, "none": 0}
    for u in an.units:
        ufiles = [files[p] for p in u.files]
        counts = {}
        for f in ufiles:
            counts[f.cls] = counts.get(f.cls, 0) + 1
        src = [f for f in ufiles if f.cls == "source"]
        if u.manifests:
            tier = "manifest"
        elif any(f.path in an.understood for f in ufiles):
            tier = "imports"
        elif git_ok:
            tier = "cochange"
        else:
            tier = "none"
        tiers_count[tier] += 1
        deps = sorted({l["to"] for l in link_list if l["from"] == u.id and not l["test_only"]})
        tdeps = sorted({l["to"] for l in link_list if l["from"] == u.id and l["test_only"]})
        units_out.append({
            "id": u.id,
            "path": u.id,
            "name": sorted(set(u.names))[0] if u.names else (posixpath.basename(u.dir) or "."),
            "ecosystems": sorted(u.ecosystems),
            "manifests": sorted(set(u.manifests)),
            "tier": tier,
            "files": dict(sorted(counts.items())),
            "lines": sum(f.lines for f in src),
            "languages": [{"name": l["name"], "files": l["files"]} for l in _languages(ufiles)],
            "entry_candidates": entries_by_unit.get(u.id, [])[:12],
            "depends_on": deps,
            "test_depends_on": tdeps,
        })

    ext: dict[tuple[str, str], dict] = {}

    def ext_rec(name: str, eco: str) -> dict:
        # One package, however it is spelled: Cargo declares `rustc-hash` and code says `rustc_hash`;
        # Python declares `requests-toolbelt` and imports `requests_toolbelt`. The declared spelling wins.
        key = (_norm_name(name) if eco in ("cargo", "python") else name, eco)
        return ext.setdefault(key, {"name": name, "units": set(), "files": set(), "test_only": True})
    for name, eco, unit_id, test in an.declared_externals:
        rec = ext_rec(name, eco)
        if unit_id is not None:
            rec["units"].add(unit_id)
        rec["test_only"] &= test
    # Top-level Python packages of this repository (regular or namespace): an unresolved
    # `poetry.core.x` in a repository whose own package is `poetry` names the namespace package
    # `poetry.core` (poetry-core), not the repository itself.
    local_py = set()
    for p, f in files.items():
        if f.cls != "source" or f.lang != "Python":
            continue
        for r in an.python_roots:
            if r == "" or p.startswith(r + "/"):
                rest = p[len(r):].lstrip("/")
                if "/" in rest:
                    local_py.add(rest.split("/", 1)[0])
    for src, lang, spec in an.unresolved:
        name = X.external_name(lang, spec)
        if not name:
            continue
        if lang == "Python" and name in local_py and spec.count(".") >= 1:
            name = ".".join(spec.split(".")[:2])
        eco = {"Python": "python", "JavaScript": "npm", "TypeScript": "npm", "Go": "go", "Rust": "cargo"}.get(lang, lang)
        rec = ext_rec(name, eco)
        rec["files"].add(src)
        if files[src].cls != "test":
            rec["test_only"] = False
        u = an.unit_of.get(src)
        if u:
            rec["units"].add(u)
    for name in an.action_externals:
        rec = ext.setdefault((name, "github-actions"), {"name": name, "units": set(), "files": set(), "test_only": False})
        rec["files"].add(name)
    ext_list = [{"name": r["name"], "ecosystem": e, "units": len(r["units"]), "files": len(r["files"]), "test_only": r["test_only"]}
                for (n, e), r in ext.items()]
    ext_list.sort(key=lambda d: (-(d["units"] * 3 + d["files"]), d["name"], d["ecosystem"]))
    ext_dropped = max(0, len(ext_list) - MAX_EXTERNAL_DEPS)
    ext_list = ext_list[:MAX_EXTERNAL_DEPS]

    src_files = [f for f in files.values() if f.cls == "source"]
    lang_cov = {}
    resolved_by_lang: dict[str, int] = {}
    for r in an.refs:
        lang = files[r.src].lang
        if lang:
            resolved_by_lang[lang] = resolved_by_lang.get(lang, 0) + 1
    for f in src_files:
        if not f.lang:
            continue
        rec = lang_cov.setdefault(f.lang, {"language": f.lang, "files": 0, "lines": 0, "understood": 0})
        rec["files"] += 1
        rec["lines"] += f.lines
        if f.path in an.understood:
            rec["understood"] += 1
    lang_list = []
    for rec in sorted(lang_cov.values(), key=lambda r: (-r["files"], r["language"])):
        rec["tier"] = "imports" if rec["understood"] else ("cochange" if git_ok else "none")
        rec["references"] = resolved_by_lang.get(rec["language"], 0)
        lang_list.append(rec)
    understood = sum(1 for f in src_files if f.path in an.understood)
    eco_count: dict[str, int] = {}
    for m in an.manifests:
        eco_count[m.ecosystem] = eco_count.get(m.ecosystem, 0) + 1

    leads = sorted({(p, l, k, redact(t)) for p, l, k, t in an.leads})
    leads_dropped = max(0, len(leads) - MAX_LEADS)
    leads = [{"path": p, "line": l, "kind": k, "text": t} for p, l, k, t in leads[:MAX_LEADS]]

    workspaces = []
    for m in an.manifests:
        if m.members:
            members = sorted({u.id for u in an.units for pat in m.members
                              if X.glob_match(u.dir, posixpath.normpath(posixpath.join(m.dir, pat)) if m.dir else pat)})
            workspaces.append({"manifest": m.path, "ecosystem": m.ecosystem, "members": members})

    doc = {
        "scan_version": 1,
        "tool": "repo3d",
        "root": ".",
        "scope": an.scope,
        "revision": an.revision,
        "discovery": an.mode,
        "files": {"listed": an.listed, "scanned": len(files), "by_class": by_class,
                  "lines": sum(f.lines for f in src_files), "unassigned": len(an.loose)},
        "excluded": {"vendored": by_class["vendored"], "generated": by_class["generated"],
                     "lfs_pointers": lfs, "submodules": sorted(an.submodules, key=lambda s: s["path"]),
                     "fixture_manifests": an.fixture_manifests},
        "units": units_out,
        "links": link_list,
        "workspaces": sorted(workspaces, key=lambda w: w["manifest"]),
        "isolated_units": isolated,
        "cochange": cochange(an),
        "runtime_leads": leads,
        "external_deps": ext_list,
        "other_entry_candidates": other_entries[:20],
        "coverage": {
            "source_files": len(src_files),
            "understood_files": understood,
            "not_understood_share": round(1 - understood / len(src_files), 3) if src_files else 0.0,
            "languages": lang_list,
            "units_by_tier": tiers_count,
            "manifests": dict(sorted(eco_count.items())),
            "references": {"production": sum(1 for r in an.refs if not r.test),
                           "test_only": sum(1 for r in an.refs if r.test)},
        },
        "warnings": sorted(an.warnings, key=lambda w: (w["code"], w.get("path", ""), w["message"])),
        "truncated": [],
    }
    if leads_dropped:
        doc["truncated"].append({"field": "runtime_leads", "kept": MAX_LEADS, "dropped": leads_dropped})
    if ext_dropped:
        doc["truncated"].append({"field": "external_deps", "kept": MAX_EXTERNAL_DEPS, "dropped": ext_dropped})
    return bound(doc, max_bytes)


def _size(doc) -> int:
    return len(dumps_sorted(doc).encode("utf-8"))


def bound(doc: dict, max_bytes: int) -> dict:
    """Trim `doc` until its serialized form fits in `max_bytes`, recording what was dropped."""
    if _size(doc) <= max_bytes:
        return doc

    def note(field_name, kept, dropped):
        for t in doc["truncated"]:
            if t["field"] == field_name:
                t["dropped"] += dropped
                t["kept"] = kept
                return
        doc["truncated"].append({"field": field_name, "kept": kept, "dropped": dropped})

    def shrink_list(key, floor):
        lst = doc[key]
        while len(lst) > floor and _size(doc) > max_bytes:
            keep = max(floor, len(lst) // 2)
            note(key, keep, len(lst) - keep)
            del lst[keep:]

    shrink_list("runtime_leads", 0)
    shrink_list("cochange", 0)
    shrink_list("other_entry_candidates", 0)
    shrink_list("external_deps", 0)
    for limit in (3, 1, 0):
        if _size(doc) <= max_bytes:
            break
        dropped = 0
        for u in doc["units"]:
            if len(u["entry_candidates"]) > limit:
                dropped += len(u["entry_candidates"]) - limit
                del u["entry_candidates"][limit:]
        if dropped:
            note("units[].entry_candidates", limit, dropped)
    if _size(doc) > max_bytes:
        dropped = sum(len(u["languages"]) for u in doc["units"])
        for u in doc["units"]:
            u["languages"] = []
        note("units[].languages", 0, dropped)
    if _size(doc) > max_bytes:
        before = len(doc["links"])
        doc["links"] = [l for l in doc["links"] if not l["test_only"]]
        if before - len(doc["links"]):
            note("links (test-only)", len(doc["links"]), before - len(doc["links"]))
    if _size(doc) > max_bytes:
        units = sorted(doc["units"], key=lambda u: (-sum(u["files"].values()), u["id"]))
        while len(units) > 1 and _size(doc) > max_bytes:
            keep = max(1, len(units) // 2)
            gone = {u["id"] for u in units[keep:]}
            units = units[:keep]
            doc["units"] = sorted(units, key=lambda u: u["id"])
            doc["links"] = [l for l in doc["links"] if l["from"] not in gone and l["to"] not in gone]
            note("units", keep, len(gone))
    doc["warnings"].append({"code": "scan.output_truncated",
                            "message": f"scan.json was trimmed to fit {max_bytes} bytes; see `truncated` for what was dropped"})
    return doc


def scan(root: str, out: str | None = None, scope: str | None = None, files_from: str | None = None,
         max_files: int = DEFAULT_MAX_FILES, max_bytes: int = SCAN_MAX_BYTES) -> dict:
    an = analyse(root, scope=scope, files_from=files_from, max_files=max_files)
    doc = build_scan(an, max_bytes=max_bytes)
    if out:
        with open(out, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(dumps_sorted(doc))
    return doc
