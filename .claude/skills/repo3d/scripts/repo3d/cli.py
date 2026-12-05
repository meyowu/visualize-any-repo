"""`repo3d scan | derive | validate | build | check`.

Each command prints exactly one JSON object to stdout, ``{ok, command, outputs, warnings, errors}``,
and exits 0 (ok), 1 (validation failed) or 2 (usage or I/O). Progress for people goes to stderr.
"""
from __future__ import annotations

import argparse
import json
import os
import sys

from . import __version__
from . import build as buildmod
from . import derive as derivemod
from . import scan as scanmod
from . import schema
from .textutil import dumps_file

EXIT_OK, EXIT_INVALID, EXIT_USAGE = 0, 1, 2


class UsageError(Exception):
    pass


class _Parser(argparse.ArgumentParser):
    def error(self, message):
        raise UsageError(message)


def _progress(msg: str):
    print(f"repo3d: {msg}", file=sys.stderr)


def _result(command, ok, outputs=None, warnings=None, errors=None) -> dict:
    return {"ok": ok, "command": command, "outputs": outputs or {}, "warnings": warnings or [], "errors": errors or []}


def _usage(command, message, code="usage", hint="Run `repo3d --help` for the commands and their options.") -> tuple[dict, int]:
    return _result(command, False, errors=[{"code": code, "path": "", "message": message, "hint": hint}]), EXIT_USAGE


def _load(path, command):
    if not os.path.isfile(path):
        raise UsageError(f"map not found: {path}")
    doc, rep = schema.load_map(path)
    return doc, rep


def _need_root(root):
    if root is None:
        return None
    if not os.path.isdir(root):
        raise UsageError(f"--root is not a directory: {root}")
    return root


def cmd_scan(a) -> tuple[dict, int]:
    root = _need_root(a.root)
    _progress(f"scanning {a.root}")
    doc = scanmod.scan(root, out=a.out, scope=a.scope, files_from=a.files_from, max_files=a.max_files)
    _progress(f"{doc['files']['scanned']} files, {len(doc['units'])} units, discovery by {doc['discovery']}; wrote {a.out}")
    outputs = {"scan": a.out, "revision": doc["revision"], "discovery": doc["discovery"],
               "files": doc["files"]["scanned"], "units": len(doc["units"]),
               "not_understood_share": doc["coverage"]["not_understood_share"]}
    return _result("scan", True, outputs, doc["warnings"]), EXIT_OK


def cmd_derive(a) -> tuple[dict, int]:
    root = _need_root(a.root)
    doc = None
    if a.map:
        doc, rep = _load(a.map, "derive")
        if doc is None:
            return _result("derive", False, errors=rep.errors), EXIT_INVALID
    elif not a.suggest_layers:
        raise UsageError("derive needs a map file (or --suggest-layers)")
    if a.suggest_layers:
        _progress("suggesting layers from the static graph (nothing is written)")
        sug = derivemod.suggest(doc, root)
        return _result("derive", True, {"suggested_layers": sug["layers"], "basis": sug["basis"],
                                        "set_aside": sug["set_aside"]}), EXIT_OK
    if not isinstance(doc, dict):
        return _result("derive", False, errors=[{"code": "schema.type", "path": "$", "message": "the map is not a JSON object",
                                                 "hint": "A map is one JSON object; see docs/schema.md."}]), EXIT_INVALID
    _progress(f"deriving {a.map} against {a.root}")
    new = derivemod.derive(doc, root)
    changed = derivemod.changed_fields(doc, new)
    if changed:
        with open(a.map, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(dumps_file(new))
    statics = sum(1 for e in new.get("edges") or [] if isinstance(e, dict) and e.get("kind") == "static")
    _progress(f"{'updated' if changed else 'unchanged'}: {statics} static edges")
    return _result("derive", True, {"map": a.map, "changed": changed, "static_edges": statics,
                                    "revision": new["repo"].get("revision")}), EXIT_OK


def cmd_validate(a) -> tuple[dict, int]:
    root = _need_root(a.root)
    doc, rep = _load(a.map, "validate")
    if doc is None:
        return _result("validate", False, errors=rep.errors), EXIT_INVALID
    _progress(f"validating {a.map}" + (f" against {a.root}" if root else " (shape, budgets and structure only; add --root to ground it)"))
    rep = schema.validate(doc, root=root)
    outputs = {"map": a.map, "grounded": root is not None, **rep.info}
    _progress(f"{len(rep.errors)} errors, {len(rep.warnings)} warnings")
    return _result("validate", rep.ok, outputs, rep.warnings, rep.errors), (EXIT_OK if rep.ok else EXIT_INVALID)


def cmd_check(a) -> tuple[dict, int]:
    root = _need_root(a.root)
    doc, rep = _load(a.map, "check")
    if doc is None:
        return _result("check", False, errors=rep.errors), EXIT_INVALID
    if not isinstance(doc, dict):
        rep = schema.validate(doc)
        return _result("check", False, errors=rep.errors), EXIT_INVALID
    _progress(f"checking {a.map} against {a.root} (derive + validate, nothing written)")
    an = scanmod.analyse(root)
    new = derivemod.derive(doc, root, analysis=an)
    rep = schema.validate(new, root=root, analysis=an)
    drift = derivemod.changed_fields(doc, new)
    errors = list(rep.errors)
    if drift:
        errors.append({"code": "drift.derived", "path": "$",
                       "message": "derived fields no longer match the code: " + ", ".join(drift[:10]) + (" …" if len(drift) > 10 else ""),
                       "hint": "Run `repo3d derive --root <repo> <map>` and commit the result; then re-check the authored claims it affects."})
    outputs = {"map": a.map, "drift": drift, **rep.info}
    _progress(f"{len(errors)} errors, {len(rep.warnings)} warnings")
    return _result("check", not errors, outputs, rep.warnings, errors), (EXIT_OK if not errors else EXIT_INVALID)


def cmd_build(a) -> tuple[dict, int]:
    doc, rep = _load(a.map, "build")
    if doc is None:
        return _result("build", False, errors=rep.errors), EXIT_INVALID
    templates = a.templates or buildmod.TEMPLATES_DIR
    if not os.path.isdir(templates):
        raise UsageError(f"--templates is not a directory: {templates}")
    _progress(f"building {a.map} in the {a.style} style")
    try:
        res = buildmod.build(doc, a.out, templates_dir=templates, no_three=a.no_three, card=a.card, style=a.style)
    except buildmod.BuildError as exc:
        return _result("build", False, errors=exc.errors), (EXIT_USAGE if exc.usage else EXIT_INVALID)
    _progress("wrote " + ", ".join(v for k, v in res["outputs"].items() if k in ("html", "card")))
    return _result("build", True, res["outputs"], res["warnings"]), EXIT_OK


def make_parser() -> argparse.ArgumentParser:
    p = _Parser(prog="repo3d", description="Turn a repository into one offline, interactive 3D architecture explorer.")
    p.add_argument("--version", action="version", version=f"repo3d {__version__}")
    sub = p.add_subparsers(dest="command", parser_class=_Parser)

    s = sub.add_parser("scan", help="facts about a tree: units, links, signals, coverage -> scan.json")
    s.add_argument("--root", required=True)
    s.add_argument("--out", default="scan.json")
    s.add_argument("--scope", default=None, help="map one product: a directory inside the root")
    s.add_argument("--files-from", default=None, help="a file listing the paths to scan, one per line")
    s.add_argument("--max-files", type=int, default=scanmod.DEFAULT_MAX_FILES)
    s.set_defaults(func=cmd_scan)

    d = sub.add_parser("derive", help="write stats, revision, inferred roles and static edges into a map")
    d.add_argument("--root", required=True)
    d.add_argument("--suggest-layers", action="store_true", help="print a layering from the static graph; writes nothing")
    d.add_argument("map", nargs="?")
    d.set_defaults(func=cmd_derive)

    v = sub.add_parser("validate", help="schema, budgets, structure; with --root, grounding against the tree")
    v.add_argument("--root", default=None)
    v.add_argument("map")
    v.set_defaults(func=cmd_validate)

    c = sub.add_parser("check", help="derive + validate without writing: fails when the map has drifted")
    c.add_argument("--root", required=True)
    c.add_argument("map")
    c.set_defaults(func=cmd_check)

    b = sub.add_parser("build", help="one offline <slug>.repo3d.html (and --card)")
    b.add_argument("map")
    b.add_argument("--out", default=".", help="output directory")
    b.add_argument("--no-three", action="store_true", help="omit three.js; the page starts in the flat SVG view")
    b.add_argument("--card", action="store_true", help="also write <slug>.card.html")
    b.add_argument("--style", default=buildmod.DEFAULT_STYLE, metavar="STYLE",
                   help="the look: " + ", ".join(buildmod.available_styles()) + f" (default {buildmod.DEFAULT_STYLE})")
    b.add_argument("--templates", default=None, help=argparse.SUPPRESS)
    b.set_defaults(func=cmd_build)
    return p


def run(argv: list[str]) -> tuple[dict, int]:
    parser = make_parser()
    command = argv[0] if argv and not argv[0].startswith("-") else ""
    try:
        a = parser.parse_args(argv)
        if not getattr(a, "func", None):
            return _usage(command, "no command given; use one of scan, derive, validate, build, check")
        if getattr(a, "max_files", 1) is not None and getattr(a, "max_files", 1) < 1:
            raise UsageError("--max-files must be at least 1")
        return a.func(a)
    except UsageError as exc:
        return _usage(command, str(exc))
    except scanmod.ScanError as exc:
        return _usage(command, str(exc), code="io", hint="Check the paths you passed.")
    except OSError as exc:
        return _usage(command, f"{exc.strerror or exc}: {exc.filename or ''}".strip(), code="io",
                      hint="Check that the paths exist and are readable or writable.")


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    if argv and argv[0] in ("-h", "--help", "--version"):
        try:
            make_parser().parse_args(argv)
        except SystemExit as exc:
            return int(exc.code or 0)
        except UsageError:
            pass
    result, code = run(argv)
    sys.stdout.write(json.dumps(result, ensure_ascii=False, sort_keys=True) + "\n")
    sys.stdout.flush()
    return code


if __name__ == "__main__":
    sys.exit(main())
