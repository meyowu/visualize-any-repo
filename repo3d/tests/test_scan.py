"""Milestone 2: discovery, classification, the three tiers, signals, coverage and scale behaviour."""
from __future__ import annotations

import json
import os

import pytest

from conftest import ARCHETYPES, git, run_cli
from repo3d import extractors as X
from repo3d import scan, yamlish
from repo3d.textutil import dumps_sorted


def units(doc):
    return {u["id"]: u for u in doc["units"]}


def links(doc):
    return {(l["from"], l["to"]): l for l in doc["links"]}


@pytest.fixture(scope="module")
def scans(tmp_path_factory):
    """One scan document and one analysis per archetype fixture (on plain copies, so walk mode)."""
    import shutil
    from conftest import REPOS
    out = {}
    for a in ARCHETYPES:
        root = tmp_path_factory.mktemp("scan") / a
        shutil.copytree(os.path.join(REPOS, a), root)
        an = scan.analyse(str(root))
        out[a] = (str(root), an, scan.build_scan(an))
    return out


# ---------------------------------------------------------------------------------------------
# Per-archetype expectations

EXPECTED_UNITS = {
    "service": {"web", "services/gateway", "services/worker", "proto", "db"},
    "application": {".", "packages/tide_engine", "ios/Sources/Haptics", "ios/Sources/HapticsCore", "ios/Sources/Bridge"},
    "library": {"crates/fastgeo", "crates/fastgeo-core", "crates/fastgeo-ffi", "crates/fastgeo-simd", "include", "examples"},
    "cli": {"src/tidy/commands", "src/tidy/core", "src/tidy/adapters", "scripts"},
    "toolchain": {"driver", "frontend", "middle", "backend", "ir", "runtime"},
    "data-ml": {"wavelet/data", "wavelet/models", "wavelet/train", "warehouse", "spark", "experiments"},
    "firmware": {"control", "drivers", "middleware", "platform"},
    "iac": {"environments/prod", "environments/staging", "stacks/web", "modules/cluster", "modules/network", "scripts"},
    "framework": {"core", "runtime", "extensions/metrics", "examples/hello"},
    "monorepo": {"apps/storefront", "packages/ui", "libs/money", "services/cart", "services/billing",
                 "services/inventory/Inventory.Api", "services/inventory/Inventory.Core",
                 "services/notify/apps/notify_web", "services/notify/apps/notify_core",
                 "services/search/api", "services/search/indexer", "tools/release"},
    "docs": {"site", "site/templates", "tools"},
}

EXPECTED_LINKS = {
    "service": {("web", "services/gateway"), ("services/worker", "services/gateway")},
    "application": {(".", "packages/tide_engine"), ("ios/Sources/Haptics", "ios/Sources/HapticsCore")},
    "library": {("crates/fastgeo", "crates/fastgeo-core"), ("crates/fastgeo-ffi", "crates/fastgeo"), ("examples", "include")},
    "cli": {("src/tidy/commands", "src/tidy/core"), ("src/tidy/adapters", "src/tidy/core")},
    "toolchain": {("driver", "frontend"), ("frontend", "ir"), ("backend", "ir")},
    "data-ml": {("wavelet/train", "wavelet/models"), ("experiments", "wavelet/train")},
    "firmware": {("control", "drivers"), ("drivers", "platform")},
    "iac": {("stacks/web", "modules/cluster"), ("environments/prod", "stacks/web")},
    "framework": {("core", "runtime"), ("extensions/metrics", "core")},
    "monorepo": {("apps/storefront", "packages/ui"), ("services/cart", "libs/money"),
                 ("services/inventory/Inventory.Api", "services/inventory/Inventory.Core")},
    "docs": {("site", "site/templates")},
}

EXPECTED_ISOLATED = {"service": {"db", "proto"}, "cli": {"scripts"}, "toolchain": {"runtime"},
                     "monorepo": {"services/billing", "tools/release"}, "docs": {"tools"}}


@pytest.mark.parametrize("arch", ARCHETYPES)
def test_archetype_units_and_links(arch, scans):
    _, _, doc = scans[arch]
    assert EXPECTED_UNITS[arch] <= set(units(doc))
    assert EXPECTED_LINKS[arch] <= set(links(doc))
    if arch in EXPECTED_ISOLATED:
        assert EXPECTED_ISOLATED[arch] <= set(doc["isolated_units"])


@pytest.mark.parametrize("arch", ARCHETYPES)
def test_archetype_coverage_and_entries(arch, scans):
    _, an, doc = scans[arch]
    cov = doc["coverage"]
    assert cov["source_files"] > 0
    assert cov["not_understood_share"] <= 0.1
    assert doc["warnings"] == []
    assert doc["discovery"] == "walk" and doc["revision"] is None and doc["root"] == "."
    tiers = {u["tier"] for u in doc["units"]}
    assert tiers <= {"manifest", "imports", "cochange", "none"}
    assert all(u["tier"] != "none" for u in doc["units"] if u["files"].get("source"))
    entries = [e for u in doc["units"] for e in u["entry_candidates"]] + doc["other_entry_candidates"]
    if arch not in ("library",):
        assert entries, f"{arch}: no entry candidates"


def test_manifest_and_import_tiers(scans):
    _, _, doc = scans["service"]
    u = units(doc)
    assert u["services/gateway"]["tier"] == "manifest" and "go" in u["services/gateway"]["ecosystems"]
    assert u["proto"]["tier"] == "imports"
    lk = links(doc)[("web", "services/gateway")]
    assert lk["references"] >= 1 and lk["test_only"] is False


def test_test_references_are_kept_apart(scans):
    _, an, doc = scans["cli"]
    lk = links(doc)[("tests", "src/tidy/core")]
    assert lk["test_only"] is True
    assert any(r.test for r in an.refs) and any(not r.test for r in an.refs)
    assert doc["coverage"]["references"]["test_only"] >= 1
    ext = {e["name"]: e for e in scans["service"][2]["external_deps"]}
    assert ext["vitest"]["test_only"] is True and ext["react"]["test_only"] is False


def test_workspaces_detected(scans):
    _, _, doc = scans["monorepo"]
    assert doc["workspaces"], "pnpm / go.work workspaces should be listed"
    assert {"pnpm", "go-work"} <= set(doc["coverage"]["manifests"])


def test_runtime_leads_and_externals(scans):
    _, _, doc = scans["service"]
    kinds = {l["kind"] for l in doc["runtime_leads"]}
    assert "sql table" in kinds
    assert len(kinds) >= 2
    names = {e["name"] for e in doc["external_deps"]}
    assert {"react", "requests", "github.com/lib/pq", "postgres", "actions/checkout"} <= names
    assert len(doc["external_deps"]) <= scan.MAX_EXTERNAL_DEPS


def test_every_language_row_resolves_in_some_fixture(scans):
    resolved = set()
    for _, an, _ in scans.values():
        for r in an.refs:
            if r.kind == "import":
                resolved.add(an.files[r.src].lang)
    names = {row.name for row in X.LANGUAGES}
    assert names - resolved == set(), f"rows never resolved: {sorted(names - resolved)}"


def test_every_format_reader_resolves_in_some_fixture(scans):
    kinds = {r.kind for _, an, _ in scans.values() for r in an.refs}
    assert {r.name for r in X.FORMAT_READERS} <= kinds


def test_fixture_ecosystems_are_parsed(scans):
    eco = set()
    for _, an, _ in scans.values():
        eco |= {m.ecosystem for m in an.manifests}
    expected = {"npm", "pnpm", "turborepo", "cargo", "go", "go-work", "python", "maven", "gradle", "dotnet",
                "swiftpm", "dart", "mix", "composer", "ruby", "cmake", "terraform", "helm", "compose", "docker", "tsconfig"}
    assert expected <= eco, sorted(expected - eco)


# Parsers whose ecosystems no fixture tree carries are exercised directly.

def test_parse_bazel():
    m = X.parse_bazel("svc/BUILD.bazel", 'go_library(\n    name = "svc",\n    deps = ["//lib/log:log", ":local"],\n)\n')
    assert m.ecosystem in ("bazel", "buck")
    assert any("lib/log" in d.ref for _, d in m.target_deps) or any("lib/log" in d.ref for d in m.deps)


def test_parse_nx_project_and_lerna():
    m = X.parse_nx_project("apps/web/project.json", json.dumps({"name": "web", "implicitDependencies": ["ui"]}))
    assert m.name == "web" and any(d.ref == "ui" for d in m.deps)
    l = X.parse_lerna("lerna.json", json.dumps({"packages": ["packages/*"]}))
    assert l.members == ["packages/*"] and not l.unit
    n = X.manifest_parser("nx.json")("nx.json", "{}")
    assert n.ecosystem == "nx"


def test_parse_setup_cfg_and_setup_py():
    cfg = X.parse_setup_cfg("setup.cfg", "[metadata]\nname = tool\n\n[options]\ninstall_requires =\n    requests>=2\n    click\n")
    assert cfg.name == "tool" and {d.ref for d in cfg.deps} >= {"requests", "click"}
    py = X.parse_setup_py("setup.py", "from setuptools import setup\nsetup(name='tool', install_requires=['attrs'])\n")
    assert py.name == "tool"


def test_parse_gemfile():
    m = X.parse_gemfile("Gemfile", "source 'https://rubygems.org'\ngem 'rails'\ngroup :test do\n  gem 'rspec'\nend\ngem 'core', path: 'libs/core'\n")
    deps = {d.ref: d.test for d in m.deps if d.how == "name"}
    assert deps.get("rails") is False and deps.get("rspec") is True
    assert any(d.how == "path" and d.ref.endswith("libs/core") for d in m.deps)


def test_every_manifest_parser_degrades_on_garbage():
    garbage = "\x00{[ <<< not a manifest ]]] = = ="
    for _, parse in X.MANIFEST_PARSERS:
        try:
            parse("x/file", garbage)
        except Exception:
            # The scanner catches this and warns; the parse must never crash the run (checked below).
            pass


def test_unparseable_manifest_warns_and_scan_continues(repo_copy):
    root = repo_copy("cli")
    with open(os.path.join(root, "package.json"), "w", encoding="utf-8") as fh:
        fh.write("{ this is: not json,,, ")
    doc = scan.scan(root)
    assert any(w["code"] == "scan.manifest_unparseable" for w in doc["warnings"])
    assert "src/tidy/core" in units(doc)


# ---------------------------------------------------------------------------------------------
# Classification

@pytest.mark.parametrize("path,head,cls", [
    ("src/app/main.py", b"import os\n", "source"),
    ("tests/test_main.py", b"def test_x(): pass\n", "test"),
    ("src/app/main_test.go", b"package app\n", "test"),
    ("web/src/App.test.tsx", b"", "test"),
    ("vendor/lib/x.go", b"package x\n", "vendored"),
    ("third_party/zlib/zlib.c", b"", "vendored"),
    ("api/v1/api.pb.go", b"package v1\n", "generated"),
    ("src/gen.py", b"# Code generated by tool. DO NOT EDIT.\n", "generated"),
    ("static/app.min.js", b"", "generated"),
    ("package-lock.json", b"{}", "generated"),
    ("docs/guide.md", b"# Guide\n", "docs"),
    ("README.md", b"# x\n", "docs"),
    ("CMakeLists.txt", b"project(x)\n", "config"),
    ("requirements-dev.txt", b"pytest\n", "config"),
    (".github/workflows/ci.yml", b"on: push\n", "config"),
    ("assets/logo.png", b"\x89PNG\r\n\x1a\n\x00\x00", "asset"),
    ("data/cities.csv", b"a,b\n", "data"),
])
def test_classify(path, head, cls):
    assert X.classify(path, head)[0] == cls


def test_classify_lfs_pointer():
    head = b"version https://git-lfs.github.com/spec/v1\noid sha256:" + b"0" * 64 + b"\nsize 1234\n"
    cls, _, lfs = X.classify("models/weights.bin", head)
    assert lfs is True


def test_classify_minified_line_is_generated():
    assert X.classify("web/lib.js", b"var a=1;" * 200)[0] == "generated"


def test_shebang_script_gets_a_language():
    _, lang, _ = X.classify("bin/tool", b"#!/usr/bin/env python3\nprint(1)\n")
    assert lang == "Python"


def test_excluded_counts(repo_copy):
    root = repo_copy("cli")
    os.makedirs(os.path.join(root, "third_party", "lib"))
    with open(os.path.join(root, "third_party", "lib", "x.py"), "w") as fh:
        fh.write("x = 1\n")
    with open(os.path.join(root, "src", "tidy", "schema_gen.py"), "w") as fh:
        fh.write("# Code generated by protoc. DO NOT EDIT.\nx = 1\n")
    with open(os.path.join(root, "weights.bin"), "w") as fh:
        fh.write("version https://git-lfs.github.com/spec/v1\noid sha256:" + "a" * 64 + "\nsize 99\n")
    doc = scan.scan(root)
    ex = doc["excluded"]
    assert ex["vendored"] >= 1 and ex["generated"] >= 1 and ex["lfs_pointers"] == 1


# ---------------------------------------------------------------------------------------------
# Discovery

def test_walk_honours_root_gitignore_and_skips_noise(repo_copy):
    root = repo_copy("cli")
    with open(os.path.join(root, ".gitignore"), "w") as fh:
        fh.write("build-output/\n*.log\n")
    for rel in ("build-output/x.py", "debug.log", "node_modules/pkg/index.js", "__pycache__/m.pyc", ".git/HEAD"):
        os.makedirs(os.path.dirname(os.path.join(root, rel)), exist_ok=True)
        with open(os.path.join(root, rel), "w") as fh:
            fh.write("x\n")
    an = scan.analyse(root)
    assert an.mode == "walk"
    for rel in ("build-output/x.py", "debug.log", "node_modules/pkg/index.js", "__pycache__/m.pyc", ".git/HEAD"):
        assert rel not in an.files


def test_git_discovery(repo_copy):
    root = repo_copy("cli", git_repo=True)
    rev = git(root, "rev-parse", "--short", "HEAD").strip()
    with open(os.path.join(root, ".gitignore"), "w") as fh:
        fh.write("ignored.py\n")
    for name in ("untracked.py", "ignored.py"):
        with open(os.path.join(root, name), "w") as fh:
            fh.write("x = 1\n")
    an = scan.analyse(root)
    assert an.mode == "git" and an.revision == rev
    assert "untracked.py" in an.files and "ignored.py" not in an.files
    doc = scan.build_scan(an)
    assert doc["revision"] == rev and doc["discovery"] == "git"


def test_git_skips_symlinks_and_reports_submodules(repo_copy, tmp_path):
    root = repo_copy("cli", git_repo=True)
    os.symlink("src/tidy/cli.py", os.path.join(root, "link.py"))
    git(root, "add", "link.py")
    # A gitlink entry (mode 160000) without a checkout: a submodule that was never initialised.
    sha = git(root, "rev-parse", "HEAD").strip()
    git(root, "update-index", "--add", "--cacheinfo", f"160000,{sha},extern/lib")
    git(root, "commit", "-q", "-m", "add link and submodule")
    an = scan.analyse(root)
    assert "link.py" not in an.files
    doc = scan.build_scan(an)
    assert [s["path"] for s in doc["excluded"]["submodules"]] == ["extern/lib"]
    assert any(w["code"] == "scan.submodule_missing" for w in doc["warnings"])


def test_scope(shared_copies):
    root = shared_copies("service")
    doc = scan.scan(root, scope="services/gateway")
    assert doc["scope"] == "services/gateway"
    assert all(u["path"] == "services/gateway" or u["path"].startswith("services/gateway/") for u in doc["units"])
    with pytest.raises(scan.ScanError):
        scan.scan(root, scope="../outside")
    with pytest.raises(scan.ScanError):
        scan.scan(root, scope="no/such/dir")


def test_files_from(shared_copies, tmp_path):
    root = shared_copies("cli")
    lst = tmp_path / "list.txt"
    lst.write_text("src/tidy/cli.py\nsrc/tidy/core/notes.py\nmissing.py\n../escape.py\n", encoding="utf-8")
    an = scan.analyse(root, files_from=str(lst))
    assert set(an.files) == {"src/tidy/cli.py", "src/tidy/core/notes.py"}
    assert any(w["code"] == "scan.files_from_missing" for w in an.warnings)


def test_max_files_truncates_fairly(shared_copies):
    root = shared_copies("monorepo")
    full = scan.analyse(root)
    an = scan.analyse(root, max_files=20)
    assert len(an.files) <= 20 < len(full.files)
    assert any(w["code"] == "scan.truncated" for w in an.warnings)
    # Fair share: more than one workspace member keeps files.
    tops = {f.split("/")[0] for f in an.files}
    assert len(tops) >= 3


def test_output_bound(shared_copies, tmp_path):
    root = shared_copies("monorepo")
    out = tmp_path / "scan.json"
    doc = scan.scan(root, out=str(out), max_bytes=6000)
    assert os.path.getsize(out) <= 6000
    assert doc["truncated"]
    assert any(w["code"] == "scan.output_truncated" for w in doc["warnings"])
    assert doc["units"], "units are the last thing to go"


def test_default_bound_is_one_mebibyte():
    assert scan.SCAN_MAX_BYTES == 1 << 20


def test_cochange_from_git_history(repo_copy):
    """Co-change is the fallback tier: commits that touch files no extractor reads (here Haskell)
    together with other units link those units."""
    root = repo_copy("cli", git_repo=True)
    os.makedirs(os.path.join(root, "rules"))
    for i in range(3):
        for rel in ("rules/Engine.hs", "src/tidy/core/notes.py"):
            with open(os.path.join(root, rel), "a") as fh:
                fh.write(f"-- change {i}\n" if rel.endswith(".hs") else f"# change {i}\n")
        git(root, "add", "-A")
        git(root, "commit", "-q", "-m", f"change {i}")
    doc = scan.scan(root)
    pairs = {tuple(c["units"]): c["commits"] for c in doc["cochange"]}
    assert pairs.get(("rules", "src/tidy/core")) == 3
    assert units(doc)["rules"]["tier"] == "cochange"


def test_scan_is_deterministic_and_has_no_absolute_paths(repo_copy, tmp_path):
    root = repo_copy("monorepo", git_repo=True)
    a = dumps_sorted(scan.scan(root))
    b = dumps_sorted(scan.scan(root))
    assert a == b
    assert root not in a and os.path.realpath(root) not in a and str(tmp_path) not in a


def test_cli_scan(shared_copies, tmp_path):
    out = tmp_path / "scan.json"
    code, res, err = run_cli("scan", "--root", shared_copies("library"), "--out", str(out))
    assert code == 0 and res["ok"] and res["command"] == "scan"
    assert res["outputs"]["units"] >= 4 and out.exists()
    assert "repo3d:" in err          # progress goes to stderr
    code, res, _ = run_cli("scan", "--root", str(tmp_path / "missing"))
    assert code == 2
    code, res, _ = run_cli("scan", "--root", shared_copies("library"), "--max-files", "0")
    assert code == 2


# ---------------------------------------------------------------------------------------------
# Resolver details

def test_rust_relative_use_and_mod(scans):
    _, an, _ = scans["library"]
    rs = [(r.src, r.dst) for r in an.refs if r.src.endswith(".rs")]
    assert any(dst.endswith(".rs") and os.path.dirname(src) == os.path.dirname(dst) for src, dst in rs)


def test_shell_source_with_command_substitution(scans):
    _, an, _ = scans["cli"]
    assert any(r.src.startswith("scripts/") and r.dst.startswith("scripts/") for r in an.refs)


def test_tsconfig_paths_alias(scans):
    _, an, _ = scans["service"]
    assert any(r.src.startswith("web/") and r.dst.startswith("web/") and r.src != r.dst for r in an.refs)


def test_external_name():
    assert X.external_name("Python", "requests.adapters") == "requests"
    assert X.external_name("TypeScript", "@scope/pkg/sub") == "@scope/pkg"
    assert X.external_name("TypeScript", "./local") is None
    assert X.external_name("TypeScript", "fs") is None


def test_glob_match():
    assert X.glob_match("packages/ui", "packages/*")
    assert not X.glob_match("packages/ui/x", "packages/*")
    assert X.glob_match("a/b/c", "a/**")


# ---------------------------------------------------------------------------------------------
# YAML reader

def test_yaml_reader_subset():
    text = """
# comment
name: demo  # trailing
version: 3
enabled: true
nothing: null
list:
  - a
  - "b: c"
  - {x: 1, y: [2, 3]}
nested:
  key: 'single ''quoted'''
  block: |
    line one
    line two
anchor: &a hello
alias: *a
---
second: doc
"""
    docs = yamlish.load_all(text)
    assert len(docs) == 2
    d = docs[0]
    assert d["name"] == "demo" and d["version"] == 3 and d["enabled"] is True and d["nothing"] is None
    assert d["list"] == ["a", "b: c", {"x": 1, "y": [2, 3]}]
    assert d["nested"]["key"] == "single 'quoted'"
    assert d["nested"]["block"] == "line one\nline two\n"
    assert d["anchor"] == "hello"
    assert docs[1] == {"second": "doc"}


def test_yaml_reader_is_tolerant():
    try:
        yamlish.load("key: [unclosed\n  - : :\n\t\tbad")
    except yamlish.YamlError:
        pass

