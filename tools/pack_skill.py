#!/usr/bin/env python3
"""Assemble the installable repo3d skill from this repository.

    python3 tools/pack_skill.py              # refresh skills/repo3d/ from repo3d/
    python3 tools/pack_skill.py --check      # exit 1 if the skill folder is out of date
    python3 tools/pack_skill.py --pack DIR   # refresh, then write DIR/repo3d.skill for uploading

Everything in the skill folder is generated; nothing there is edited by hand. The skill follows the open
Agent Skills format (a folder with SKILL.md, scripts/ and references/), so any agent that reads skills can
install it: `npx skills add <owner>/visualize-any-repo` finds it under skills/, or the folder is copied into
the agent's skills folder. It carries the tool itself, so an agent can map any repository with it:

    SKILL.md                    repo3d/SKILL.md, with the lines that say how to run the CLI and where
                                the schema is rewritten for the installed layout
    scripts/repo3d.py           a launcher: python3 scripts/repo3d.py <command> ...
    scripts/repo3d/             the package (standard library only), templates and pinned three.js
    references/schema.md        repo3d/docs/schema.md
    references/example-map.json a real, validated map (Poetry) to learn the shape from
    LICENSE                     repo3d/LICENSE (MIT); three.js and tomli carry theirs under scripts/repo3d/vendor/

The package is a plain zip with fixed timestamps: the same inputs give the same bytes.
"""
import pathlib
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
TOOL = ROOT / "repo3d"
PKG = TOOL / "src" / "repo3d"
SKILL = ROOT / "skills" / "repo3d"

LAUNCHER = '''#!/usr/bin/env python3
"""Run the repo3d CLI bundled with this skill: python3 scripts/repo3d.py <command> [options]."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from repo3d.cli import main  # noqa: E402

if __name__ == "__main__":
    sys.exit(main())
'''

RUN_SOURCE = """Run the CLI as `repo3d ...` if installed (`pip install -e repo3d`), otherwise from `repo3d/` as
`PYTHONPATH=src python3 -m repo3d ...`. Every command prints one JSON object
`{ok, command, outputs, warnings, errors}`; exit 0 is ok, 1 a failed check, 2 a usage or I/O error.
The schema is `repo3d/docs/schema.md`; read its budgets before writing."""

RUN_SKILL = """The CLI ships inside this skill and needs only Python 3.9 or later: run
`python3 <this skill's folder>/scripts/repo3d.py <command> ...` (on Windows, `python` or `py -3` in
place of `python3`). Below, `repo3d` stands for that command. Never `pip install repo3d` from a
package index: a package of that name there is someone else's. Every command prints one JSON object
`{ok, command, outputs, warnings, errors}`; exit 0 is ok, 1 a failed check, 2 a usage or I/O error.
The schema is `references/schema.md`; read its budgets before writing. `references/example-map.json`
is a real, validated map (Poetry) to learn the shape from. Write `repo_map.json` and the built page
into the repository being mapped (or wherever the user asks), never into this skill's folder."""


def skill_md() -> str:
    text = (TOOL / "SKILL.md").read_text(encoding="utf-8")
    if RUN_SOURCE not in text:
        raise SystemExit("repo3d/SKILL.md no longer has the paragraph on how to run the CLI; update tools/pack_skill.py")
    text = text.replace(RUN_SOURCE, RUN_SKILL)
    text = text.replace("Compare with `docs/schema.md`", "Compare with `references/schema.md`")
    text = text.replace("Poetry, Typst and Excalidraw (`examples/`)", "Poetry, Typst and Excalidraw")
    return text


def wanted() -> dict[str, bytes]:
    """Every file of the skill folder, by path inside it."""
    files = {
        "SKILL.md": skill_md().encode("utf-8"),
        "scripts/repo3d.py": LAUNCHER.encode("utf-8"),
        "references/schema.md": (TOOL / "docs" / "schema.md").read_bytes(),
        "references/example-map.json": (TOOL / "examples" / "poetry" / "repo_map.json").read_bytes(),
        "LICENSE": (TOOL / "LICENSE").read_bytes(),
    }
    for f in sorted(PKG.rglob("*")):
        rel = f.relative_to(PKG)
        if f.is_file() and "__pycache__" not in rel.parts and f.suffix != ".pyc":
            files[f"scripts/repo3d/{rel.as_posix()}"] = f.read_bytes()
    return files


def stale(want: dict[str, bytes]) -> list[str]:
    have = {f.relative_to(SKILL).as_posix() for f in SKILL.rglob("*") if f.is_file()} if SKILL.exists() else set()
    out = [rel for rel, data in want.items() if rel not in have or (SKILL / rel).read_bytes() != data]
    out += [f"{rel} (not generated)" for rel in sorted(have - set(want))]
    return out


def refresh(want: dict[str, bytes]) -> None:
    if SKILL.exists():
        for f in sorted(SKILL.rglob("*"), reverse=True):
            if f.is_file() and f.relative_to(SKILL).as_posix() not in want:
                f.unlink()
            elif f.is_dir() and not any(f.iterdir()):
                f.rmdir()
    for rel, data in want.items():
        target = SKILL / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)


def pack(want: dict[str, bytes], out_dir: pathlib.Path) -> pathlib.Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    out = out_dir / "repo3d.skill"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for rel in sorted(want):
            info = zipfile.ZipInfo(f"repo3d/{rel}", date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = (0o755 if rel == "scripts/repo3d.py" else 0o644) << 16
            z.writestr(info, want[rel])
    return out


def main() -> None:
    args = sys.argv[1:]
    want = wanted()
    if "--check" in args:
        bad = stale(want)
        if bad:
            raise SystemExit("skill folder is out of date; run tools/pack_skill.py\n  " + "\n  ".join(bad))
        print("skill folder is up to date")
        return
    refresh(want)
    assert not stale(want)
    (SKILL / "scripts" / "repo3d.py").chmod(0o755)
    print(f"refreshed {SKILL.relative_to(ROOT)} ({len(want)} files)")
    if "--pack" in args:
        out = pack(want, pathlib.Path(args[args.index("--pack") + 1]).resolve())
        print(f"{out}  {out.stat().st_size / 1024:.0f} KiB")


if __name__ == "__main__":
    main()
