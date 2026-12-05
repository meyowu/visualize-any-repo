import re


def slugify(path: str) -> str:
    return re.sub(r"\.md$", "", path)
