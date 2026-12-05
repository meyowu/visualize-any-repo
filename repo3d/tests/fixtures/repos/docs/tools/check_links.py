import re
from pathlib import Path

from tools.slugs import slugify

LINK = re.compile(r"\]\(([^)]+)\)")


def main():
    known = {slugify(p.relative_to("content").as_posix()) for p in Path("content").rglob("*.md")}
    for page in Path("content").rglob("*.md"):
        for target in LINK.findall(page.read_text()):
            assert target in known, f"{page}: broken link {target}"


if __name__ == "__main__":
    main()
