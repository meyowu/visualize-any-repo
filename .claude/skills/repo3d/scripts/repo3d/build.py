"""`repo3d build`: assemble one offline HTML file from a map and the fixed templates.

The template contract (docs/schema.md) is the whole interface: build replaces markers and does
nothing else to template text. It refuses a map that fails validation, a template that fails the
source audit or lacks the content security policy, and a vendored bundle whose hash does not match.

The look is one of several styles, each two files under templates/styles/: `<id>.js` for the studio and
`<id>.card.css` for the card's skin. Neumorph is the default. A style never learns about a repository;
the map is the same whichever style draws it.
"""
from __future__ import annotations

import hashlib
import html
import json
import os
import re

from . import audit, schema

PACKAGE_DIR = os.path.dirname(os.path.abspath(__file__))
TEMPLATES_DIR = os.path.join(PACKAGE_DIR, "templates")
STYLES = "styles"
DEFAULT_STYLE = "neumorph"
STYLE_ID = re.compile(r"[a-z][a-z0-9-]{0,31}")
VENDOR_DIR = os.path.join(PACKAGE_DIR, "vendor", "three")
THREE_BUNDLE = "three.r170.iife.min.js"
CSP = ("default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
       "img-src data: blob:")
CSP_META = f'<meta http-equiv="Content-Security-Policy" content="{CSP}">'
MAX_HTML_BYTES = int(2.5 * 1024 * 1024)
MAX_CARD_BYTES = 150 * 1024

SHELL_MARKERS = ("__LANG__", "__TITLE__", "/*__CSS__*/", "__REPO_MAP__", "/*__THREE__*/", "/*__ENGINE__*/", "/*__STYLE__*/")
CARD_MARKERS = ("__LANG__", "__TITLE__", "__REPO_MAP__", "/*__CARD_CSS__*/")


class BuildError(Exception):
    def __init__(self, errors: list[dict], usage: bool = False):
        super().__init__(errors[0]["message"] if errors else "build failed")
        self.errors = errors
        self.usage = usage


def _err(code, path, message, hint) -> dict:
    return {"code": code, "path": path, "message": message, "hint": hint}


def slug(name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return s or "repo"


def map_json(doc: dict) -> str:
    """The map as embedded: sorted keys, and <, >, &, U+2028, U+2029 escaped so that no string can
    leave its <script> container or break a JavaScript parser."""
    text = json.dumps(doc, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return (text.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
            .replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"))


def script_text(js: str) -> str:
    """Inline script text: `</script` cannot close the element early."""
    return re.sub(r"</(script)", r"<\\/\1", js, flags=re.I)


def style_text(css: str) -> str:
    return re.sub(r"</(style)", r"<\\/\1", css, flags=re.I)


def available_styles(templates_dir: str = TEMPLATES_DIR) -> list[str]:
    """The styles a templates directory offers: every `styles/<id>.js`, sorted, default first."""
    try:
        names = os.listdir(os.path.join(templates_dir, STYLES))
    except OSError:
        return []
    ids = sorted(n[:-3] for n in names if n.endswith(".js") and STYLE_ID.fullmatch(n[:-3]))
    return sorted(ids, key=lambda s: s != DEFAULT_STYLE)


def style_files(style: str, card: bool) -> tuple[str, ...]:
    return (f"{STYLES}/{style}.js",) + ((f"{STYLES}/{style}.card.css",) if card else ())


def _read(path: str) -> str:
    with open(path, encoding="utf-8", newline="") as fh:
        return fh.read()


def verify_vendor(vendor_dir: str = VENDOR_DIR) -> bytes:
    bundle = os.path.join(vendor_dir, THREE_BUNDLE)
    pin = bundle + ".sha256"
    try:
        with open(bundle, "rb") as fh:
            data = fh.read()
        with open(pin, encoding="utf-8") as fh:
            expected = fh.read().split()[0].strip().lower()
    except (OSError, IndexError):
        raise BuildError([_err("build.vendor_missing", f"vendor/three/{THREE_BUNDLE}",
                               "the pinned three.js bundle or its .sha256 is missing",
                               "Restore src/repo3d/vendor/three/ from the repository, or build with --no-three.")])
    actual = hashlib.sha256(data).hexdigest()
    if actual != expected:
        raise BuildError([_err("build.vendor_hash", f"vendor/three/{THREE_BUNDLE}",
                               f"the three.js bundle does not match its pinned SHA-256 (expected {expected[:12]}…, found {actual[:12]}…)",
                               "Never edit the vendored bundle. Restore it from the repository; to upgrade, replace bundle, hash and licence together.")])
    return data


def _substitute(template: str, values: dict[str, str]) -> str:
    """Replace every marker in one pass, so text inserted for one marker is never scanned for
    another (a map may contain the string '__TITLE__')."""
    rx = re.compile("|".join(re.escape(k) for k in sorted(values, key=len, reverse=True)))
    return rx.sub(lambda m: values[m.group(0)], template)


def _check_template(name: str, text: str, markers) -> list[dict]:
    errs = []
    for mk in markers:
        if mk not in text:
            errs.append(_err("build.marker_missing", f"templates/{name}", f"{name} has no {mk} marker",
                             "Templates must carry every marker of the template contract (docs/schema.md)."))
    if CSP_META not in text:
        errs.append(_err("build.csp_missing", f"templates/{name}", f"{name} does not carry the content security policy",
                         f"Add {CSP_META} to its <head>."))
    return errs


def build(doc: dict, out_dir: str = ".", *, templates_dir: str = TEMPLATES_DIR, vendor_dir: str = VENDOR_DIR,
          no_three: bool = False, card: bool = False, style: str = DEFAULT_STYLE) -> dict:
    """Write `<slug>.repo3d.html` (and `<slug>.card.html` with `card`) in the given style. Returns
    {"outputs": {...}, "warnings": [...]}. Raises BuildError."""
    offered = available_styles(templates_dir)
    if style not in offered:
        raise BuildError([_err("build.style_unknown", "--style", f"there is no style '{style}'",
                               "Choose one of: " + (", ".join(offered) or "(none found)") + ".")], usage=True)
    report = schema.validate(doc)
    if not report.ok:
        raise BuildError(report.errors)
    names = ("shell.html", "studio.css", "engine.js") + (("card.html",) if card else ()) + style_files(style, card)
    try:
        parts = {n: _read(os.path.join(templates_dir, *n.split("/"))) for n in names}
    except OSError as exc:
        raise BuildError([_err("build.template_missing", "templates", f"cannot read template: {exc.filename}",
                               "Point --templates at a directory holding shell.html, studio.css, engine.js, card.html "
                               "and styles/<style>.js with styles/<style>.card.css.")],
                         usage=True)
    errors = audit.audit_templates(templates_dir, list(parts))
    errors += _check_template("shell.html", parts["shell.html"], SHELL_MARKERS)
    if card:
        errors += _check_template("card.html", parts["card.html"], CARD_MARKERS)
    if errors:
        raise BuildError(errors)
    three = "" if no_three else script_text(verify_vendor(vendor_dir).decode("utf-8"))

    repo = doc.get("repo") or {}
    name = repo.get("name") or "repo"
    common = {
        "__LANG__": html.escape(repo.get("lang") or "en", quote=True),
        "__TITLE__": html.escape(f"{name} · repo3d", quote=True),
        "__REPO_MAP__": map_json(doc),
    }
    page = _substitute(parts["shell.html"], {
        **common,
        "/*__CSS__*/": style_text(parts["studio.css"]),
        "/*__THREE__*/": three,
        "/*__ENGINE__*/": script_text(parts["engine.js"]),
        "/*__STYLE__*/": script_text(parts[f"{STYLES}/{style}.js"]),
    })
    outputs = {"style": style}
    s = slug(name)
    data = page.encode("utf-8")
    if len(data) > MAX_HTML_BYTES:
        raise BuildError([_err("build.too_large", "$", f"the page is {len(data)} bytes; the limit is {MAX_HTML_BYTES}",
                               "Shrink the map (fewer links, shorter text); the template and bundle are fixed.")])
    pages = [(f"{s}.repo3d.html", data, "html")]
    if card:
        card_data = _substitute(parts["card.html"], {
            **common, "/*__CARD_CSS__*/": style_text(parts[f"{STYLES}/{style}.card.css"])}).encode("utf-8")
        if len(card_data) > MAX_CARD_BYTES:
            raise BuildError([_err("build.card_too_large", "$", f"the card is {len(card_data)} bytes; the limit is {MAX_CARD_BYTES}",
                                   "Shrink the map; the card embeds it whole.")])
        pages.append((f"{s}.card.html", card_data, "card"))
    try:
        os.makedirs(out_dir, exist_ok=True)
        for fname, blob, key in pages:
            path = os.path.join(out_dir, fname)
            with open(path, "wb") as fh:
                fh.write(blob)
            outputs[key] = path
            outputs[key + "_bytes"] = len(blob)
    except OSError as exc:
        raise BuildError([_err("build.write_failed", out_dir, f"cannot write output: {exc.strerror}",
                               "Choose a writable --out directory.")], usage=True)
    return {"outputs": outputs, "warnings": report.warnings}
