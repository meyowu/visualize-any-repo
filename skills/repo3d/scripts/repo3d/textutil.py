"""Small text helpers shared by the scanner and the validator.

Display-column counting for label budgets, credential detection for evidence text, and the
canonical JSON forms used for files repo3d writes.
"""
from __future__ import annotations

import json
import math
import re
import unicodedata

# ---------------------------------------------------------------------------------------------
# Display columns

def display_width(text: str) -> int:
    """Columns a string occupies in a monospace terminal: wide and full-width glyphs count 2,
    combining marks and format characters (zero-width joiners, variation selectors) count 0."""
    width = 0
    for ch in text:
        cat = unicodedata.category(ch)
        if cat in ("Mn", "Me", "Cf"):
            continue
        width += 2 if unicodedata.east_asian_width(ch) in ("W", "F") else 1
    return width


# ---------------------------------------------------------------------------------------------
# Credentials

_KNOWN_TOKENS = [
    re.compile(r"AKIA[0-9A-Z]{16}"),                      # AWS access key id
    re.compile(r"\bgh[pousr]_[A-Za-z0-9]{20,}"),           # GitHub tokens
    re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}"),
    re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}"),         # Slack
    re.compile(r"\bsk-[A-Za-z0-9_-]{20,}"),                # OpenAI-style secret keys
    re.compile(r"\b[sr]k_live_[A-Za-z0-9]{10,}"),          # Stripe
    re.compile(r"\bAIza[0-9A-Za-z_-]{35}"),                # Google API key
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\."),  # JWT
]

# NAME=value or NAME: value where NAME is, or ends in, a secret-ish word.
_ASSIGN = re.compile(
    r"(?i)(?:^|[^A-Za-z0-9])"
    r"((?:[A-Za-z0-9]+[_.-])*(?:api[_-]?key|apikey|secret[_-]?key|secret|access[_-]?key|private[_-]?key"
    r"|auth[_-]?token|token|passw(?:or)?d|pwd|credentials?|key))"
    r"[\"']?\s*(?::=|=|:)\s*(?P<q>[\"']?)(?P<val>[^\s\"'`,;]*)(?P=q)"
)
_NOT_A_VALUE = {"none", "null", "nil", "true", "false", "undefined", "env", "os", "self", "this"}


def _entropy(token: str) -> float:
    counts: dict[str, int] = {}
    for ch in token:
        counts[ch] = counts.get(ch, 0) + 1
    n = len(token)
    return -sum(c / n * math.log2(c / n) for c in counts.values())


def _random_looking(token: str) -> bool:
    if len(token) < 20:
        return False
    digits = sum(c.isdigit() for c in token)
    upper = sum(c.isupper() for c in token)
    lower = sum(c.islower() for c in token)
    if digits < 2 or upper < 2 or lower < 2:
        return False
    if _entropy(token) < 3.7:
        return False
    # Identifiers are made of words; random tokens break into very short segments.
    segments = re.findall(r"[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+", token)
    if not segments:
        return True
    mean = sum(len(s) for s in segments) / len(segments)
    return mean < 3.0


def credential_reason(text: str) -> str | None:
    """Why `text` looks like it carries a credential, or None. Deliberately conservative about
    code (``API_KEY = os.environ[...]`` is fine) and strict about literal values."""
    if not text:
        return None
    for rx in _KNOWN_TOKENS:
        if rx.search(text):
            return "it contains a token in a well-known credential format"
    for m in _ASSIGN.finditer(text):
        val = m.group("val")
        quoted = bool(m.group("q"))
        if quoted:
            if len(val) >= 4:
                return f"it assigns a literal value to {m.group(1)}"
            continue
        if len(val) < 6 or val.lower() in _NOT_A_VALUE:
            continue
        if any(c in val for c in ".([{$<>"):
            continue
        if re.fullmatch(r"[A-Z][A-Z0-9_]*", val):   # another variable's name
            continue
        return f"it assigns a literal value to {m.group(1)}"
    for tok in re.findall(r"[A-Za-z0-9+/_=-]{20,}", text):
        if _random_looking(tok.strip("=")):
            return "it contains a long high-entropy token"
    return None


def redact(text: str) -> str:
    """Text safe to show: unchanged unless it looks like a credential."""
    return "[redacted: looks like a credential]" if credential_reason(text) else text


def preview(text: str, limit: int = 40) -> str:
    """A short, credential-safe excerpt for error messages."""
    if credential_reason(text):
        return text[:3] + "…[redacted]"
    return text if len(text) <= limit else text[: limit - 1] + "…"


# ---------------------------------------------------------------------------------------------
# JSON

def dumps_file(obj) -> str:
    """The form repo3d writes JSON files in: two-space indent, UTF-8, trailing newline."""
    return json.dumps(obj, indent=2, ensure_ascii=False) + "\n"


def dumps_sorted(obj) -> str:
    return json.dumps(obj, indent=2, ensure_ascii=False, sort_keys=True) + "\n"


def read_text(path: str, limit: int | None = None) -> str:
    with open(path, "rb") as fh:
        data = fh.read() if limit is None else fh.read(limit)
    return data.decode("utf-8", errors="replace")


def split_lines(text: str) -> list[str]:
    """Lines as editors number them. Only \\n (and \\r\\n) end a line: U+2028 does not."""
    if not text:
        return []
    lines = text.split("\n")
    if lines and lines[-1] == "":
        lines.pop()
    return [ln[:-1] if ln.endswith("\r") else ln for ln in lines]
