#!/usr/bin/env python3
"""Compile each style preview into one offline HTML file.

    python3 previews/build.py            # every style
    python3 previews/build.py atelier    # one style

Output is deterministic: no timestamps, no absolute paths. The vendored three.js bundle is
checked against its recorded SHA-256 before it is inlined.
"""
import hashlib
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
SRC, DIST, VENDOR = HERE / "src", HERE / "dist", HERE / "vendor"
THREE = VENDOR / "three.r170.iife.min.js"
STYLES = {
    "atelier": "Atelier",
    "blueprint": "Blueprint",
    "diorama": "Diorama",
    "orrery": "Orrery",
}
# First-party code must stay offline and deterministic. The vendor bundle is exempt: it is pinned by hash instead.
BANNED = ("http://", "https://", "fetch(", "XMLHttpRequest", "WebSocket", "EventSource", "sendBeacon", "innerHTML", "Math.random", "@import")


def read(path: pathlib.Path) -> str:
    return path.read_text(encoding="utf-8")


def inline_js(code: str) -> str:
    return code.replace("</script", "<\\/script")


def audit(name: str, code: str) -> None:
    for token in BANNED:
        if token in code.replace("http://www.w3.org/", ""):
            raise SystemExit(f"audit: {name} contains banned token {token!r}")


def build(style_id: str) -> pathlib.Path:
    style_path = SRC / f"style-{style_id}.js"
    parts = {
        "/*__CSS__*/": read(SRC / "core.css"),
        "/*__CORE__*/": read(SRC / "core.js"),
        "/*__SAMPLES__*/": read(SRC / "samples.js"),
        "/*__STYLE__*/": read(style_path),
    }
    for marker, code in parts.items():
        audit(marker, code)
    three = read(THREE)
    want = read(THREE.with_suffix(".js.sha256")).split()[0]
    got = hashlib.sha256(three.encode("utf-8")).hexdigest()
    if got != want:
        raise SystemExit(f"vendor hash mismatch: {got} != {want}")
    html = read(SRC / "shell.html")
    html = html.replace("__TITLE__", f"repo3d {STYLES[style_id]} preview").replace("__STYLE_ID__", style_id)
    html = html.replace("/*__THREE__*/", inline_js(three))
    for marker, code in parts.items():
        html = html.replace(marker, code if marker == "/*__CSS__*/" else inline_js(code))
    DIST.mkdir(exist_ok=True)
    out = DIST / f"{style_id}.html"
    out.write_text(html, encoding="utf-8")
    return out


def main() -> None:
    wanted = sys.argv[1:] or [s for s in STYLES if (SRC / f"style-{s}.js").exists()]
    for style_id in wanted:
        out = build(style_id)
        print(f"{out.relative_to(HERE.parent)}  {out.stat().st_size / 1024:.0f} KiB")
    (DIST / "index.html").write_text(read(SRC / "gallery.html"), encoding="utf-8")


if __name__ == "__main__":
    main()
