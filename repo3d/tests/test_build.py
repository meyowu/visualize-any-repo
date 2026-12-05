"""Milestone 3b: build, the template contract, escaping, the vendored bundle, the source audit."""
from __future__ import annotations

import hashlib
import html as htmlmod
import json
import os
import re
import shutil

import pytest

from conftest import MAPS, TEMPLATES, load_map, run_cli
from repo3d import audit, build

MAP_RX = re.compile(r'<script type="application/json" id="repo-map">(.*?)</script>', re.S)


def do_build(doc, out, **kw):
    kw.setdefault("templates_dir", TEMPLATES)
    return build.build(doc, str(out), **kw)


def read(path) -> str:
    with open(path, encoding="utf-8", newline="") as fh:
        return fh.read()


def embedded_map(page: str) -> dict:
    found = MAP_RX.findall(page)
    assert len(found) == 1
    return json.loads(found[0])


@pytest.fixture
def tpl(tmp_path):
    """A writable copy of the fixture templates."""
    dst = tmp_path / "templates"
    shutil.copytree(TEMPLATES, dst)
    return dst


def errcodes(exc) -> list[str]:
    return [e["code"] for e in exc.value.errors]


# ---------------------------------------------------------------------------------------------
# Assembly

def test_build_sample(tmp_path):
    res = do_build(load_map("sample.json"), tmp_path)
    page = read(res["outputs"]["html"])
    assert os.path.basename(res["outputs"]["html"]) == "harbor.repo3d.html"
    assert res["outputs"]["html_bytes"] == os.path.getsize(res["outputs"]["html"])
    for marker in build.SHELL_MARKERS:
        assert marker not in page
    assert build.CSP_META in page
    assert embedded_map(page) == load_map("sample.json")
    assert '<html lang="en">' in page
    assert "<title>harbor · repo3d</title>" in page
    assert "Repo3D.boot();" in page


def test_build_is_byte_identical(tmp_path):
    a = do_build(load_map("stress.json"), tmp_path / "a", card=True)
    b = do_build(load_map("stress.json"), tmp_path / "b", card=True)
    for key in ("html", "card"):
        with open(a["outputs"][key], "rb") as fa, open(b["outputs"][key], "rb") as fb:
            assert fa.read() == fb.read()
    page = read(a["outputs"]["html"])
    assert str(tmp_path) not in page


def test_map_is_embedded_with_sorted_keys():
    doc = {"b": 1, "a": {"d": 2, "c": "x"}}
    assert build.map_json(doc) == '{"a":{"c":"x","d":2},"b":1}'


def test_map_json_escapes():
    s = build.map_json({"t": "</script><!--&\u2028\u2029"})
    assert "<" not in s and ">" not in s and "&" not in s and "\u2028" not in s and "\u2029" not in s
    assert "\\u003c/script\\u003e\\u003c!--\\u0026\\u2028\\u2029" in s
    assert json.loads(s) == {"t": "</script><!--&\u2028\u2029"}


def test_hostile_map_round_trips(tmp_path):
    doc = load_map("hostile.json")
    res = do_build(doc, tmp_path, card=True)
    for key in ("html", "card"):
        page = read(res["outputs"][key])
        assert embedded_map(page) == doc
        body = MAP_RX.search(page).group(1)
        assert "<" not in body and "\u2028" not in body and "\u2029" not in body
        # Exactly the template's own script elements close: nothing from the map closes one early.
        template = read(os.path.join(TEMPLATES, "shell.html" if key == "html" else "card.html"))
        assert page.lower().count("</script") == template.lower().count("</script")
        assert page.count("<!--") == template.count("<!--")
    page = read(res["outputs"]["html"])
    name = doc["repo"]["name"]
    assert f"<title>{htmlmod.escape(name + ' · repo3d', quote=True)}</title>" in page


def test_markers_in_map_text_are_not_substituted(tmp_path):
    doc = load_map("minimal.json")
    doc["repo"]["tagline"] = "__TITLE__ /*__ENGINE__*/ __REPO_MAP__ __LANG__"
    page = read(do_build(doc, tmp_path)["outputs"]["html"])
    assert embedded_map(page)["repo"]["tagline"] == doc["repo"]["tagline"]
    assert page.count("Repo3D = {") == 1


def test_title_and_lang_are_escaped(tmp_path):
    doc = load_map("minimal.json")
    doc["repo"]["name"] = 'A <b> & "C"'
    doc["repo"]["lang"] = "pt-BR"
    res = do_build(doc, tmp_path)
    page = read(res["outputs"]["html"])
    assert "<title>A &lt;b&gt; &amp; &quot;C&quot; · repo3d</title>" in page
    assert '<html lang="pt-BR">' in page
    assert os.path.basename(res["outputs"]["html"]) == "a-b-c.repo3d.html"


def test_default_lang_is_en(tmp_path):
    doc = load_map("minimal.json")
    del doc["repo"]["lang"]
    assert '<html lang="en">' in read(do_build(doc, tmp_path)["outputs"]["html"])


@pytest.mark.parametrize("name,slug", [("harbor", "harbor"), ("My Repo 2", "my-repo-2"), ("--x__y--", "x-y"),
                                       ("東京", "repo"), ("a.b/c", "a-b-c")])
def test_slug(name, slug):
    assert build.slug(name) == slug


def test_inlined_script_and_style_cannot_close_early(tmp_path):
    page = read(do_build(load_map("minimal.json"), tmp_path)["outputs"]["html"])
    assert 'closing: "<\\/script>"' in page
    assert 'content: "<\\/style>"' in page
    assert page.lower().count("</style") == 1
    assert build.script_text("a</SCRIPT>b") == "a<\\/SCRIPT>b"


def test_template_line_endings_are_kept(tpl, tmp_path):
    shell = tpl / "shell.html"
    shell.write_bytes(shell.read_bytes().replace(b"\n", b"\r\n"))
    res = build.build(load_map("minimal.json"), str(tmp_path / "out"), templates_dir=str(tpl), no_three=True)
    with open(res["outputs"]["html"], "rb") as fh:
        assert b"</head>\r\n<body>" in fh.read()


# ---------------------------------------------------------------------------------------------
# three.js

def test_three_is_inlined_after_hash_check(tmp_path):
    res = do_build(load_map("minimal.json"), tmp_path / "with")
    no = do_build(load_map("minimal.json"), tmp_path / "without", no_three=True)
    with open(os.path.join(build.VENDOR_DIR, build.THREE_BUNDLE), "rb") as fh:
        bundle = fh.read().decode("utf-8")
    assert res["outputs"]["html_bytes"] - no["outputs"]["html_bytes"] >= len(bundle.encode()) * 0.9
    page = read(no["outputs"]["html"])
    assert "<script></script>" in page            # the THREE marker became the empty string


def test_vendor_hash_mismatch(tmp_path):
    vendor = tmp_path / "vendor"
    shutil.copytree(build.VENDOR_DIR, vendor)
    bundle = vendor / build.THREE_BUNDLE
    data = bundle.read_bytes()
    assert hashlib.sha256(data).hexdigest() == (vendor / (build.THREE_BUNDLE + ".sha256")).read_text().split()[0]
    bundle.write_bytes(data + b"\n")
    with pytest.raises(build.BuildError) as exc:
        do_build(load_map("minimal.json"), tmp_path / "out", vendor_dir=str(vendor))
    assert errcodes(exc) == ["build.vendor_hash"]
    # --no-three never reads the bundle.
    do_build(load_map("minimal.json"), tmp_path / "out", vendor_dir=str(vendor), no_three=True)
    bundle.unlink()
    with pytest.raises(build.BuildError) as exc:
        do_build(load_map("minimal.json"), tmp_path / "out", vendor_dir=str(vendor))
    assert errcodes(exc) == ["build.vendor_missing"]


# ---------------------------------------------------------------------------------------------
# Card

def test_card(tmp_path):
    res = do_build(load_map("sample.json"), tmp_path, card=True)
    card = read(res["outputs"]["card"])
    assert os.path.basename(res["outputs"]["card"]) == "harbor.card.html"
    assert embedded_map(card) == load_map("sample.json")
    assert build.CSP_META in card
    assert "THREE" not in card and "Repo3D" not in card
    for marker in build.CARD_MARKERS:
        assert marker not in card


def test_no_card_unless_asked(tmp_path):
    res = do_build(load_map("sample.json"), tmp_path)
    assert "card" not in res["outputs"]
    assert os.listdir(tmp_path) == ["harbor.repo3d.html"]


# ---------------------------------------------------------------------------------------------
# Refusals

def test_invalid_map_is_refused(tmp_path):
    doc = load_map("minimal.json")
    doc["layers"] = []
    with pytest.raises(build.BuildError) as exc:
        do_build(doc, tmp_path)
    assert "budget.layers" in errcodes(exc)
    assert os.listdir(tmp_path) == []


def test_credential_in_map_is_refused(tmp_path):
    doc = load_map("minimal.json")
    doc["nodes"][0]["entry_points"][0]["match"] = "ghp_" + "c" * 36
    with pytest.raises(build.BuildError) as exc:
        do_build(doc, tmp_path)
    assert errcodes(exc) == ["secret.credential"]


def test_missing_csp_and_marker(tpl, tmp_path):
    shell = tpl / "shell.html"
    text = shell.read_text(encoding="utf-8")
    shell.write_text(text.replace(build.CSP_META, "").replace("/*__STYLE__*/", ""), encoding="utf-8")
    with pytest.raises(build.BuildError) as exc:
        build.build(load_map("minimal.json"), str(tmp_path / "out"), templates_dir=str(tpl))
    assert sorted(errcodes(exc)) == ["build.csp_missing", "build.marker_missing"]


def test_card_needs_its_markers(tpl, tmp_path):
    card = tpl / "card.html"
    card.write_text(card.read_text(encoding="utf-8").replace("__REPO_MAP__", "{}"), encoding="utf-8")
    build.build(load_map("minimal.json"), str(tmp_path / "a"), templates_dir=str(tpl), no_three=True)
    with pytest.raises(build.BuildError) as exc:
        build.build(load_map("minimal.json"), str(tmp_path / "b"), templates_dir=str(tpl), no_three=True, card=True)
    assert errcodes(exc) == ["build.marker_missing"]


def test_missing_template_is_a_usage_error(tpl, tmp_path):
    (tpl / "engine.js").unlink()
    with pytest.raises(build.BuildError) as exc:
        build.build(load_map("minimal.json"), str(tmp_path / "out"), templates_dir=str(tpl))
    assert errcodes(exc) == ["build.template_missing"] and exc.value.usage


def test_size_limits(tmp_path, monkeypatch):
    res = do_build(load_map("sample.json"), tmp_path / "ok", card=True, no_three=True)
    monkeypatch.setattr(build, "MAX_HTML_BYTES", res["outputs"]["html_bytes"] - 1)
    with pytest.raises(build.BuildError) as exc:
        do_build(load_map("sample.json"), tmp_path / "big", no_three=True)
    assert errcodes(exc) == ["build.too_large"]
    monkeypatch.setattr(build, "MAX_HTML_BYTES", res["outputs"]["html_bytes"])
    monkeypatch.setattr(build, "MAX_CARD_BYTES", res["outputs"]["card_bytes"] - 1)
    with pytest.raises(build.BuildError) as exc:
        do_build(load_map("sample.json"), tmp_path / "big", no_three=True, card=True)
    assert errcodes(exc) == ["build.card_too_large"]


def test_limits_are_the_documented_ones():
    assert build.MAX_HTML_BYTES == int(2.5 * 1024 * 1024)
    assert build.MAX_CARD_BYTES == 150 * 1024


def test_stress_map_fits_with_three(tmp_path):
    res = do_build(load_map("stress.json"), tmp_path, card=True)
    assert res["outputs"]["html_bytes"] <= build.MAX_HTML_BYTES
    assert res["outputs"]["card_bytes"] <= build.MAX_CARD_BYTES


# ---------------------------------------------------------------------------------------------
# Source audit

BANNED_SAMPLES = {
    "url": 'var u = "https://cdn.example.com/x.js";',
    "protocol_relative": 'var u = "//cdn.example.com/x.js";',
    "import": '@import "other.css";',
    "fetch": "fetch('/data.json');",
    "xhr": "var x = new XMLHttpRequest();",
    "websocket": "var w = new WebSocket(addr);",
    "eventsource": "var e = new EventSource(addr);",
    "beacon": "navigator.sendBeacon(addr, data);",
    "iframe": "var f = document.createElement('iframe');",
    "object": "<object data=x></object>",
    "embed": "<embed src=x>",
    "base": "<base href=x>",
    "eval": "eval(code);",
    "new_function": "var f = new Function('return 1');",
    "inner_html": "el.innerHTML = s;",
    "outer_html": "el.outerHTML = s;",
    "insert_adjacent_html": "el.insertAdjacentHTML('beforeend', s);",
    "document_write": "document.write(s);",
    "math_random": "var r = Math.random();",
}


def test_every_banned_construct_has_a_sample():
    assert set(BANNED_SAMPLES) == {"url"} | {name for name, _, _ in audit.BANNED}


@pytest.mark.parametrize("code", sorted(BANNED_SAMPLES))
def test_audit_finds_banned_construct(code, tpl, tmp_path):
    engine = tpl / "engine.js"
    lines = engine.read_text(encoding="utf-8").split("\n")
    lines.insert(2, BANNED_SAMPLES[code])
    engine.write_text("\n".join(lines), encoding="utf-8")
    with pytest.raises(build.BuildError) as exc:
        build.build(load_map("minimal.json"), str(tmp_path / "out"), templates_dir=str(tpl), no_three=True)
    found = [e for e in exc.value.errors if e["code"] == f"audit.{code}"]
    assert found and found[0]["path"] == "templates/engine.js:3"
    assert not os.path.exists(tmp_path / "out" / "tidy.repo3d.html")


def test_audit_covers_card_and_css(tpl, tmp_path):
    (tpl / "studio.css").write_text("@import url(x.css);\n", encoding="utf-8")
    (tpl / "card.html").write_text((tpl / "card.html").read_text(encoding="utf-8").replace(
        "list.appendChild(li);", "list.appendChild(li); li.innerHTML = '';"), encoding="utf-8")
    with pytest.raises(build.BuildError) as exc:
        build.build(load_map("minimal.json"), str(tmp_path / "out"), templates_dir=str(tpl), no_three=True, card=True)
    paths = {(e["code"], e["path"].split(":")[0]) for e in exc.value.errors}
    assert ("audit.import", "templates/studio.css") in paths and ("audit.inner_html", "templates/card.html") in paths


def test_audit_allows_namespaces_and_ordinary_code():
    text = ("var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');\n"
            "var x = 'http://www.w3.org/1999/xhtml';\nel.textContent = 'evaluate';\n"
            "var d = a / b; // a comment\n")
    assert audit.audit_text("engine.js", text) == []


def test_fixture_templates_pass_the_audit():
    assert audit.audit_templates(TEMPLATES) == []


# ---------------------------------------------------------------------------------------------
# Styles: the look is chosen at build time; the map and the shared templates are the same

def test_styles_offered_are_the_style_files_present_default_first(tpl):
    assert build.available_styles(TEMPLATES) == ["neumorph", "plain"]
    (tpl / "styles" / "zebra.js").write_text("var z = 1;\n", encoding="utf-8")
    (tpl / "styles" / "Not A Style.js").write_text("var z = 1;\n", encoding="utf-8")
    assert build.available_styles(str(tpl)) == ["neumorph", "plain", "zebra"]
    assert build.available_styles(str(tpl / "nope")) == []


def test_default_style_is_neumorph(tmp_path):
    res = do_build(load_map("minimal.json"), tmp_path, card=True)
    assert res["outputs"]["style"] == build.DEFAULT_STYLE == "neumorph"
    assert "palette: [" in read(res["outputs"]["html"])
    assert "--base: #eef;" in read(res["outputs"]["card"])


def test_style_picks_its_page_script_and_card_skin(tmp_path):
    res = do_build(load_map("minimal.json"), tmp_path, card=True, style="plain")
    page, card = read(res["outputs"]["html"]), read(res["outputs"]["card"])
    assert res["outputs"]["style"] == "plain"
    assert 'id: "plain"' in page and "palette: [" not in page
    assert "--base: #fff;" in card and "--base: #eef;" not in card
    for marker in build.CARD_MARKERS:
        assert marker not in card
    assert embedded_map(page) == embedded_map(card) == load_map("minimal.json")


def test_unknown_style_is_a_usage_error_naming_the_styles(tmp_path):
    with pytest.raises(build.BuildError) as exc:
        do_build(load_map("minimal.json"), tmp_path, style="baroque")
    assert errcodes(exc) == ["build.style_unknown"] and exc.value.usage
    assert "neumorph, plain" in exc.value.errors[0]["hint"]
    assert not os.listdir(tmp_path)


def test_a_style_without_its_card_skin_cannot_build_a_card(tmp_path, tpl):
    (tpl / "styles" / "plain.card.css").unlink()
    do_build(load_map("minimal.json"), tmp_path / "a", templates_dir=str(tpl), style="plain")
    with pytest.raises(build.BuildError) as exc:
        do_build(load_map("minimal.json"), tmp_path / "b", templates_dir=str(tpl), style="plain", card=True)
    assert errcodes(exc) == ["build.template_missing"]


def test_audit_covers_every_style_and_build_audits_what_it_inlines(tmp_path, tpl):
    (tpl / "styles" / "plain.js").write_text("el.innerHTML = x;\n", encoding="utf-8")
    assert [(f["code"], f["path"]) for f in audit.audit_templates(str(tpl))] == [("audit.inner_html", "templates/styles/plain.js:1")]
    do_build(load_map("minimal.json"), tmp_path / "a", templates_dir=str(tpl))
    with pytest.raises(build.BuildError) as exc:
        do_build(load_map("minimal.json"), tmp_path / "b", templates_dir=str(tpl), style="plain")
    assert errcodes(exc) == ["audit.inner_html"]


# ---------------------------------------------------------------------------------------------
# The packaged templates (owned by the studio author)

def test_packaged_templates_offer_neumorph_first():
    assert build.available_styles()[0] == "neumorph"


@pytest.mark.parametrize("style", build.available_styles())
def test_sample_builds_with_packaged_templates(tmp_path, style):
    """If this fails only because the studio templates are mid-edit, that is the studio's to fix;
    do not weaken the checks here."""
    assert audit.audit_templates(build.TEMPLATES_DIR) == []
    res = build.build(load_map("sample.json"), str(tmp_path), card=True, style=style)
    assert res["outputs"]["style"] == style
    for key, markers in (("html", build.SHELL_MARKERS), ("card", build.CARD_MARKERS)):
        page = read(res["outputs"][key])
        for marker in markers:
            assert marker not in page, (key, marker)
        assert build.CSP_META in page
        assert embedded_map(page) == load_map("sample.json")


# ---------------------------------------------------------------------------------------------
# CLI

def test_cli_build(tmp_path):
    code, out, err = run_cli("build", os.path.join(MAPS, "sample.json"), "--out", str(tmp_path),
                             "--templates", TEMPLATES, "--card", "--no-three")
    assert code == 0 and out["ok"] and out["command"] == "build"
    assert os.path.isfile(out["outputs"]["html"]) and os.path.isfile(out["outputs"]["card"])
    assert "repo3d:" in err


def test_cli_build_failures(tmp_path, tpl):
    doc = load_map("minimal.json")
    doc["tours"] = []
    p = tmp_path / "bad.json"
    p.write_text(json.dumps(doc), encoding="utf-8")
    code, out, _ = run_cli("build", str(p), "--out", str(tmp_path / "o"), "--templates", TEMPLATES)
    assert code == 1 and "budget.tours" in [e["code"] for e in out["errors"]]
    (tpl / "engine.js").write_text("eval('1');\n", encoding="utf-8")
    code, out, _ = run_cli("build", os.path.join(MAPS, "minimal.json"), "--out", str(tmp_path / "o"), "--templates", str(tpl))
    assert code == 1 and out["errors"][0]["code"] == "audit.eval"
    code, out, _ = run_cli("build", os.path.join(MAPS, "minimal.json"), "--templates", str(tmp_path / "nope"))
    assert code == 2
    code, out, _ = run_cli("build", str(tmp_path / "missing.json"))
    assert code == 2
    code, out, _ = run_cli("build", os.path.join(MAPS, "minimal.json"), "--templates", TEMPLATES, "--style", "baroque")
    assert code == 2 and out["errors"][0]["code"] == "build.style_unknown"


def test_cli_build_style(tmp_path):
    code, out, err = run_cli("build", os.path.join(MAPS, "minimal.json"), "--out", str(tmp_path),
                             "--templates", TEMPLATES, "--style", "plain", "--no-three")
    assert code == 0 and out["outputs"]["style"] == "plain"
    assert 'id: "plain"' in read(out["outputs"]["html"])
    assert "plain style" in err


def test_cli_build_with_packaged_templates(tmp_path):
    code, out, _ = run_cli("build", os.path.join(MAPS, "minimal.json"), "--out", str(tmp_path))
    assert code == 0, out["errors"]
    assert out["outputs"]["html_bytes"] <= build.MAX_HTML_BYTES
