#!/usr/bin/env python3
"""Assemble the installable repo3d skill from this repository.

    python3 tools/pack_skill.py              # refresh .claude/skills/repo3d/ from PROMPT.md and previews/
    python3 tools/pack_skill.py --check      # exit 1 if the skill folder is out of date
    python3 tools/pack_skill.py --pack DIR   # refresh, then write DIR/repo3d.skill for uploading

SKILL.md is written by hand and lives in the skill folder. Everything else in the folder is a copy of
a file that has its home elsewhere in the repository, so that the skill carries its specification and
the reference implementation of the look wherever it is installed. The package is a plain zip with
fixed timestamps: the same inputs give the same bytes.
"""
import pathlib
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
SKILL = ROOT / ".claude" / "skills" / "repo3d"
COPIES = {
    "references/spec.md": "PROMPT.md",
    "assets/reference/neumorph.html": "previews/dist/neumorph.html",
    "assets/reference/style-neumorph.js": "previews/src/style-neumorph.js",
    "assets/reference/core.js": "previews/src/core.js",
    "assets/reference/core.css": "previews/src/core.css",
    "assets/reference/samples.js": "previews/src/samples.js",
    "assets/reference/shell.html": "previews/src/shell.html",
    "assets/reference/vendor/three.r170.iife.min.js": "previews/vendor/three.r170.iife.min.js",
    "assets/reference/vendor/three.r170.iife.min.js.sha256": "previews/vendor/three.r170.iife.min.js.sha256",
    "assets/reference/vendor/THREE-LICENSE": "previews/vendor/THREE-LICENSE",
}


def stale() -> list[str]:
    """Copies that are missing or differ from their source, and files in the folder that have no source."""
    out = [dst for dst, src in COPIES.items()
           if not (SKILL / dst).exists() or (SKILL / dst).read_bytes() != (ROOT / src).read_bytes()]
    known = set(COPIES) | {"SKILL.md"}
    out += [f"{rel} (not listed)" for rel in sorted(str(f.relative_to(SKILL)) for f in SKILL.rglob("*") if f.is_file())
            if rel not in known]
    return out


def refresh() -> None:
    for dst, src in COPIES.items():
        target = SKILL / dst
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes((ROOT / src).read_bytes())


def pack(out_dir: pathlib.Path) -> pathlib.Path:
    head = (SKILL / "SKILL.md").read_text(encoding="utf-8")
    if not head.startswith("---\nname: repo3d\n"):
        raise SystemExit("SKILL.md must start with front matter naming the skill repo3d")
    out_dir.mkdir(parents=True, exist_ok=True)
    out = out_dir / "repo3d.skill"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for rel in sorted(["SKILL.md", *COPIES]):
            info = zipfile.ZipInfo(f"repo3d/{rel}", date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, (SKILL / rel).read_bytes())
    return out


def main() -> None:
    args = sys.argv[1:]
    if "--check" in args:
        bad = stale()
        if bad:
            raise SystemExit("skill folder is out of date; run tools/pack_skill.py\n  " + "\n  ".join(bad))
        print("skill folder is up to date")
        return
    refresh()
    left = stale()
    if left:
        raise SystemExit("unexpected files in the skill folder:\n  " + "\n  ".join(left))
    print(f"refreshed {SKILL.relative_to(ROOT)} ({len(COPIES)} copies)")
    if "--pack" in args:
        out = pack(pathlib.Path(args[args.index("--pack") + 1]).resolve())
        print(f"{out}  {out.stat().st_size / 1024:.0f} KiB")


if __name__ == "__main__":
    main()
