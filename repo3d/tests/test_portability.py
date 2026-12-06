"""The CLI runs on Python 3.9 and later, and what it writes does not depend on which Python runs it."""
from __future__ import annotations

import ast
import pathlib
import sys

import pytest

from repo3d import extractors as X
from repo3d.pystdlib import PYTHON_STDLIB
from repo3d.vendor import tomli

ROOT = pathlib.Path(__file__).resolve().parent.parent
PACKAGE = ROOT / "src" / "repo3d"
FIXTURES = ROOT / "tests" / "fixtures"


@pytest.mark.parametrize("path", sorted(PACKAGE.rglob("*.py")), ids=lambda p: p.relative_to(PACKAGE).as_posix())
def test_every_module_is_python_3_9_syntax(path):
    ast.parse(path.read_text(encoding="utf-8"), str(path), feature_version=(3, 9))


def test_vendored_tomli_reads_every_fixture_manifest_like_tomllib():
    tomllib = pytest.importorskip("tomllib")
    manifests = sorted(FIXTURES.rglob("*.toml")) + [ROOT / "pyproject.toml"]
    assert len(manifests) >= 5
    for f in manifests:
        text = f.read_text(encoding="utf-8")
        assert tomli.loads(text) == tomllib.loads(text), f


def test_vendored_tomli_is_toml_1_0_like_tomllib():
    """tomli 2.4 and later read TOML 1.1, which tomllib in 3.11 to 3.13 rejects: keep 2.3.x."""
    assert tomli.__version__.startswith("2.3."), tomli.__version__
    with pytest.raises(tomli.TOMLDecodeError):
        tomli.loads("a = { b = 1, }")  # a trailing comma in an inline table is TOML 1.1


def test_tomllib_falls_back_to_the_vendored_copy_only_when_missing():
    expected = "tomllib" if sys.version_info >= (3, 11) else "repo3d.vendor.tomli"
    assert X.tomllib.__name__ == expected


@pytest.mark.skipif(not hasattr(sys, "stdlib_module_names") or sys.version_info[:2] > (3, 14),
                    reason="the list is the union of 3.11 to 3.14")
def test_the_stdlib_list_covers_this_python():
    missing = set(sys.stdlib_module_names) - PYTHON_STDLIB
    assert not missing, f"add to src/repo3d/pystdlib.py: {sorted(missing)}"


def test_the_stdlib_list_keeps_modules_newer_pythons_removed():
    """Code being mapped may target an older Python; `import imp` there is not a package."""
    assert {"distutils", "imp", "asyncore", "cgi", "telnetlib", "tomllib", "__future__"} <= PYTHON_STDLIB
    for spec in ("distutils.core", "imp", "telnetlib", "tomllib", "json.decoder", "__future__"):
        assert X.external_name("Python", spec) is None, spec
    assert X.external_name("Python", "requests.adapters") == "requests"


def test_no_module_asks_the_running_python_what_its_stdlib_is():
    for f in PACKAGE.rglob("*.py"):
        assert "stdlib_module_names" not in f.read_text(encoding="utf-8") or f.name == "pystdlib.py", f
