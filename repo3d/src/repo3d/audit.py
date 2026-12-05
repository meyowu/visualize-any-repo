"""Source audit of first-party template code (PROMPT.md §6).

The content security policy in the output is what guarantees that a page cannot reach the network;
this audit keeps the template honest about it, so a violation fails the build instead of failing
silently in a browser. It runs over the template files only. The vendored three.js bundle is pinned
by hash and not audited: it legitimately contains strings this audit bans.
"""
from __future__ import annotations

import os
import re

SHARED_FILES = ("shell.html", "studio.css", "engine.js", "card.html")
STYLE_SUFFIXES = (".js", ".card.css")


def audited_files(templates_dir: str) -> list[str]:
    """Every first-party template file: the shared ones and each style's two files."""
    names = list(SHARED_FILES)
    try:
        names += sorted(f"styles/{n}" for n in os.listdir(os.path.join(templates_dir, "styles"))
                        if n.endswith(STYLE_SUFFIXES))
    except OSError:
        pass
    return names
ALLOWED_URLS = ("http://www.w3.org/2000/svg", "http://www.w3.org/1999/xhtml")

# (code suffix, what it is, regex)
BANNED: tuple[tuple[str, str, re.Pattern], ...] = tuple((name, what, re.compile(rx)) for name, what, rx in (
    ("protocol_relative", "a protocol-relative URL", r"""(?:["'`(=]|url\()\s*//[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+"""),
    ("import", "@import", r"@import\b"),
    ("fetch", "fetch(", r"\bfetch\s*\("),
    ("xhr", "XMLHttpRequest", r"XMLHttpRequest"),
    ("websocket", "WebSocket", r"WebSocket"),
    ("eventsource", "EventSource", r"EventSource"),
    ("beacon", "sendBeacon", r"sendBeacon"),
    ("iframe", "<iframe>", r"(?i)<\s*iframe\b|createElement(?:NS)?\s*\([^)]*['\"]iframe['\"]"),
    ("object", "<object>", r"(?i)<\s*object\b|createElement(?:NS)?\s*\([^)]*['\"]object['\"]"),
    ("embed", "<embed>", r"(?i)<\s*embed\b|createElement(?:NS)?\s*\([^)]*['\"]embed['\"]"),
    ("base", "<base>", r"(?i)<\s*base\b|createElement(?:NS)?\s*\([^)]*['\"]base['\"]"),
    ("eval", "eval", r"\beval\b"),
    ("new_function", "new Function", r"\bnew\s+Function\b"),
    ("inner_html", "innerHTML", r"innerHTML"),
    ("outer_html", "outerHTML", r"outerHTML"),
    ("insert_adjacent_html", "insertAdjacentHTML", r"insertAdjacentHTML"),
    ("document_write", "document.write", r"document\s*\.\s*write(?:ln)?\b"),
    ("math_random", "Math.random", r"Math\s*\.\s*random\b"),
))
URL_RX = re.compile(r"[A-Za-z][A-Za-z0-9+.-]*://[^\s\"'`)<>]*")


def audit_text(name: str, text: str) -> list[dict]:
    """Findings for one template file, as error objects."""
    out = []
    for no, line in enumerate(text.split("\n"), 1):
        for m in URL_RX.finditer(line):
            url = m.group(0).rstrip(".,;")
            if url not in ALLOWED_URLS:
                out.append(_finding(name, no, "url", f"a URL ({url[:60]})"))
        for code, what, rx in BANNED:
            if rx.search(line):
                out.append(_finding(name, no, code, what))
    return out


def _finding(name, line, code, what) -> dict:
    hint = {
        "url": "Templates may not name any URL except the SVG and XHTML namespaces. Inline what you need; never load it.",
        "inner_html": "Build DOM with createElement / createElementNS and set text with textContent.",
        "outer_html": "Build DOM with createElement / createElementNS and set text with textContent.",
        "insert_adjacent_html": "Build DOM with createElement / createElementNS and set text with textContent.",
        "document_write": "Build DOM with createElement / createElementNS and set text with textContent.",
        "math_random": "Output must be deterministic: derive variation from the map (e.g. a hash of an id).",
        "eval": "Never evaluate strings as code.",
        "new_function": "Never evaluate strings as code.",
    }.get(code, "The page is offline: remove the construct; nothing may load or send anything.")
    return {"code": f"audit.{code}", "path": f"templates/{name}:{line}",
            "message": f"{what} in first-party template code ({name}, line {line})", "hint": hint}


def audit_templates(templates_dir: str, names=None) -> list[dict]:
    """Audit the named files (paths relative to templates_dir, with `/`), or every template file."""
    findings = []
    for name in (audited_files(templates_dir) if names is None else names):
        path = os.path.join(templates_dir, *name.split("/"))
        if not os.path.isfile(path):
            continue
        with open(path, encoding="utf-8") as fh:
            findings += audit_text(name, fh.read())
    return findings
