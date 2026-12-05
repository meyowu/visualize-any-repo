"""Shared fixtures for the Python suite.

Fixture repositories live in tests/fixtures/repos/ and are never scanned in place: the repository
that holds them is itself a git checkout, so every test works on a copy in a temporary directory
(plain directory, or a fresh git repository with a fixed author and date when a test needs git).
"""
from __future__ import annotations

import copy
import importlib.util
import json
import os
import shutil
import subprocess
import sys

import pytest

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.dirname(HERE)
SRC = os.path.join(PROJECT, "src")
FIXTURES = os.path.join(HERE, "fixtures")
REPOS = os.path.join(FIXTURES, "repos")
MAPS = os.path.join(FIXTURES, "maps")
TEMPLATES = os.path.join(FIXTURES, "templates")

if SRC not in sys.path:
    sys.path.insert(0, SRC)

# Fixture trees hold their own (fake) test files: never collect them. The browser suite is someone
# else's and needs Playwright; skip collecting it when Playwright is absent.
collect_ignore = ["fixtures"] + ([] if importlib.util.find_spec("playwright") else ["e2e"])

ARCHETYPES = ("service", "application", "library", "cli", "toolchain", "data-ml", "firmware", "iac",
              "framework", "monorepo", "docs")

# Which tree each fixture map is grounded against. "stress" is generated (make_stress.py).
MAP_ROOTS = {"sample.json": "service", "minimal.json": "cli", "stress.json": "@stress",
             **{f"archetype-{a}.json": a for a in ARCHETYPES}}

GIT_ENV = {
    "GIT_AUTHOR_NAME": "repo3d tests", "GIT_AUTHOR_EMAIL": "tests@example.invalid",
    "GIT_COMMITTER_NAME": "repo3d tests", "GIT_COMMITTER_EMAIL": "tests@example.invalid",
    "GIT_AUTHOR_DATE": "2026-01-01T00:00:00Z", "GIT_COMMITTER_DATE": "2026-01-01T00:00:00Z",
    "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": os.devnull,
}


def git(cwd: str, *args: str) -> str:
    env = dict(os.environ, **GIT_ENV)
    out = subprocess.run(["git", "-c", "init.defaultBranch=main", "-c", "commit.gpgsign=false", *args],
                         cwd=cwd, env=env, capture_output=True, text=True, check=True)
    return out.stdout


def git_init(path: str, message: str = "initial") -> str:
    git(path, "init", "-q")
    git(path, "add", "-A")
    git(path, "commit", "-q", "-m", message)
    return git(path, "rev-parse", "--short", "HEAD").strip()


def load_map(name: str) -> dict:
    with open(os.path.join(MAPS, name), encoding="utf-8") as fh:
        return json.load(fh)


def _load_make_stress():
    spec = importlib.util.spec_from_file_location("make_stress", os.path.join(FIXTURES, "make_stress.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


@pytest.fixture(scope="session")
def make_stress():
    return _load_make_stress()


@pytest.fixture(scope="session")
def stress_tree(tmp_path_factory, make_stress):
    root = tmp_path_factory.mktemp("stress") / "stress"
    _, files = make_stress.build()
    make_stress.write_tree(str(root), files)
    return str(root)


@pytest.fixture
def repo_copy(tmp_path):
    """repo_copy("cli") -> path of a fresh, non-git copy of tests/fixtures/repos/cli."""
    def make(name: str, git_repo: bool = False) -> str:
        dst = tmp_path / name
        shutil.copytree(os.path.join(REPOS, name), dst)
        if git_repo:
            git_init(str(dst))
        return str(dst)
    return make


@pytest.fixture(scope="session")
def shared_copies(tmp_path_factory):
    """Read-only copies shared by tests that never modify the tree."""
    cache: dict[str, str] = {}

    def get(name: str) -> str:
        if name not in cache:
            dst = tmp_path_factory.mktemp("repos") / name
            shutil.copytree(os.path.join(REPOS, name), dst)
            cache[name] = str(dst)
        return cache[name]
    return get


@pytest.fixture
def map_root(shared_copies, stress_tree):
    def get(map_name: str) -> str:
        target = MAP_ROOTS[map_name]
        return stress_tree if target == "@stress" else shared_copies(target)
    return get


@pytest.fixture
def stress_map():
    return copy.deepcopy(load_map("stress.json"))


def run_cli(*args: str, cwd: str | None = None) -> tuple[int, dict, str]:
    """Run `python -m repo3d ...` in a subprocess: (exit code, parsed stdout, stderr)."""
    env = dict(os.environ, PYTHONPATH=SRC)
    proc = subprocess.run([sys.executable, "-m", "repo3d", *args], cwd=cwd, env=env, capture_output=True, text=True)
    lines = [ln for ln in proc.stdout.splitlines() if ln.strip()]
    assert len(lines) == 1, f"expected exactly one JSON line on stdout, got: {proc.stdout!r}"
    return proc.returncode, json.loads(lines[0]), proc.stderr
