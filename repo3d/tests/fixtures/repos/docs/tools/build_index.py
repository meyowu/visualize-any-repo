import json
from pathlib import Path

from tools.slugs import slugify

CONTENT = Path("content")


def main():
    pages = sorted(p.relative_to(CONTENT).as_posix() for p in CONTENT.rglob("*.md"))
    Path("site/index.json").write_text(json.dumps([slugify(p) for p in pages]))


if __name__ == "__main__":
    main()
