"""A small, tolerant reader for the subset of YAML that manifests use.

Supported: block mappings and sequences, plain / single / double quoted scalars, flow sequences and
flow mappings (also across lines), block scalars (``|`` and ``>``), comments, several documents
separated by ``---``. Anchors and tags are dropped, aliases read as ``None``. Scalars stay strings
except ``true``/``false``/``null``/``~`` and plain integers.

This is not a YAML implementation. It exists because the package is standard-library only and the
scanner needs names, paths and lists out of pnpm-workspace.yaml, pubspec.yaml, compose files, Helm
charts, workflows and Kubernetes manifests. Anything it cannot read raises YamlError; callers turn
that into a scan warning.
"""
from __future__ import annotations

import re


class YamlError(ValueError):
    pass


_KEY = re.compile(r"""^(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)'|([^\s#'"\[\]{},:][^#]*?|[^\s#'"\[\]{},:]))\s*:(?:\s+|$)""")


def _strip_comment(line: str) -> str:
    out = []
    quote = None
    prev = " "
    for ch in line:
        if quote:
            out.append(ch)
            if ch == quote:
                quote = None
        else:
            if ch == "#" and prev in " \t":
                break
            if ch in "\"'" and prev in " \t[{,:-":
                quote = ch
            out.append(ch)
        prev = ch
    return "".join(out).rstrip()


class _Line:
    __slots__ = ("indent", "text", "raw", "no")

    def __init__(self, indent, text, raw, no):
        self.indent, self.text, self.raw, self.no = indent, text, raw, no


def load_all(text: str) -> list:
    docs: list[list[_Line]] = [[]]
    for no, raw in enumerate(text.replace("\r\n", "\n").split("\n"), 1):
        if raw.startswith("---"):
            docs.append([])
            rest = raw[3:].strip()
            if rest and not rest.startswith("#"):
                docs[-1].append(_Line(0, rest, rest, no))
            continue
        if raw.startswith("...") and raw.strip() == "...":
            docs.append([])
            continue
        if "\t" in raw[: len(raw) - len(raw.lstrip())]:
            raw = raw.replace("\t", "  ")
        stripped = _strip_comment(raw)
        if not stripped.strip():
            docs[-1].append(_Line(-1, "", raw, no))   # blank: only block scalars care
            continue
        if stripped.lstrip().startswith("%"):          # directives
            continue
        indent = len(stripped) - len(stripped.lstrip(" "))
        docs[-1].append(_Line(indent, stripped.strip(), raw, no))
    result = []
    for lines in docs:
        if not any(ln.indent >= 0 for ln in lines):
            continue
        parser = _Parser(lines)
        result.append(parser.parse())
    return result


def load(text: str):
    docs = load_all(text)
    return docs[0] if docs else None


class _Parser:
    def __init__(self, lines):
        self.lines = lines
        self.i = 0

    def _skip_blank(self):
        while self.i < len(self.lines) and self.lines[self.i].indent < 0:
            self.i += 1

    def parse(self):
        self._skip_blank()
        if self.i >= len(self.lines):
            return None
        value = self._block(self.lines[self.i].indent)
        self._skip_blank()
        if self.i < len(self.lines):
            ln = self.lines[self.i]
            raise YamlError(f"line {ln.no}: unexpected indentation")
        return value

    def _block(self, indent):
        self._skip_blank()
        ln = self.lines[self.i]
        if ln.text == "-" or ln.text.startswith("- "):
            return self._seq(ln.indent)
        if _KEY.match(ln.text):
            return self._map(ln.indent)
        # A bare scalar (possibly a multi-line flow collection).
        self.i += 1
        return self._scalar_or_flow(ln.text, ln)

    def _seq(self, indent):
        items = []
        while True:
            self._skip_blank()
            if self.i >= len(self.lines):
                break
            ln = self.lines[self.i]
            if ln.indent != indent or not (ln.text == "-" or ln.text.startswith("- ")):
                if ln.indent > indent:
                    raise YamlError(f"line {ln.no}: unexpected indentation in a sequence")
                break
            rest = ln.text[1:].strip()
            if not rest:
                self.i += 1
                self._skip_blank()
                if self.i < len(self.lines) and self.lines[self.i].indent > indent:
                    items.append(self._block(self.lines[self.i].indent))
                else:
                    items.append(None)
                continue
            # "- key: value" or "- - x": re-read the remainder as a block at a deeper indent.
            sub_indent = indent + (len(ln.text) - len(rest))
            if rest == "-" or rest.startswith("- ") or _KEY.match(rest):
                self.lines[self.i] = _Line(sub_indent, rest, ln.raw, ln.no)
                items.append(self._block(sub_indent))
            else:
                self.i += 1
                items.append(self._value_text(rest, ln, indent))
        return items

    def _map(self, indent):
        out = {}
        while True:
            self._skip_blank()
            if self.i >= len(self.lines):
                break
            ln = self.lines[self.i]
            if ln.indent != indent:
                if ln.indent > indent:
                    raise YamlError(f"line {ln.no}: unexpected indentation in a mapping")
                break
            m = _KEY.match(ln.text)
            if not m:
                if ln.text.startswith("- "):
                    break
                raise YamlError(f"line {ln.no}: expected 'key: value'")
            if m.group(1) is not None:
                key = _unescape_double(m.group(1))
            elif m.group(2) is not None:
                key = m.group(2).replace("''", "'")
            else:
                key = m.group(3).strip()
            rest = ln.text[m.end():].strip()
            self.i += 1
            rest = _drop_props(rest)
            if not rest:
                self._skip_blank()
                if self.i < len(self.lines):
                    nxt = self.lines[self.i]
                    if nxt.indent > indent or (nxt.indent == indent and (nxt.text == "-" or nxt.text.startswith("- "))):
                        out[key] = self._block(nxt.indent)
                        continue
                out[key] = None
            else:
                out[key] = self._value_text(rest, ln, indent)
        return out

    def _value_text(self, rest, ln, indent):
        if rest[:1] in "|>":
            return self._block_scalar(rest, indent)
        return self._scalar_or_flow(rest, ln)

    def _block_scalar(self, header, indent):
        folded = header.startswith(">")
        body = []
        block_indent = None
        while self.i < len(self.lines):
            ln = self.lines[self.i]
            raw_indent = len(ln.raw) - len(ln.raw.lstrip(" "))
            if ln.raw.strip() == "":
                body.append("")
                self.i += 1
                continue
            if raw_indent <= indent:
                break
            if block_indent is None:
                block_indent = raw_indent
            body.append(ln.raw[block_indent:] if raw_indent >= block_indent else ln.raw.strip())
            self.i += 1
        while body and body[-1] == "":
            body.pop()
        return (" " if folded else "\n").join(body) + ("\n" if body else "")

    def _scalar_or_flow(self, text, ln):
        if text[:1] in "[{":
            depth = _flow_depth(text)
            while depth > 0 and self.i < len(self.lines):
                nxt = self.lines[self.i]
                self.i += 1
                if nxt.indent < 0:
                    continue
                text += " " + nxt.text
                depth = _flow_depth(text)
            if depth != 0:
                raise YamlError(f"line {ln.no}: unbalanced flow collection")
            value, pos = _parse_flow(text, 0)
            if text[pos:].strip():
                raise YamlError(f"line {ln.no}: trailing text after flow collection")
            return value
        return _scalar(text, ln)


def _drop_props(text: str) -> str:
    # Drop anchors (&a) and tags (!!str, !Ref) in front of a value.
    while text and (text[0] == "&" or text[0] == "!"):
        parts = text.split(None, 1)
        text = parts[1] if len(parts) > 1 else ""
    return text


def _flow_depth(text: str) -> int:
    depth = 0
    quote = None
    for ch in text:
        if quote:
            if ch == quote:
                quote = None
        elif ch in "\"'":
            quote = ch
        elif ch in "[{":
            depth += 1
        elif ch in "]}":
            depth -= 1
    return depth


def _unescape_double(s: str) -> str:
    out = []
    i = 0
    simple = {"n": "\n", "t": "\t", "r": "\r", "0": "\0", '"': '"', "\\": "\\", "/": "/", " ": " "}
    while i < len(s):
        ch = s[i]
        if ch == "\\" and i + 1 < len(s):
            nxt = s[i + 1]
            if nxt in simple:
                out.append(simple[nxt])
                i += 2
                continue
            if nxt in "xuU":
                n = {"x": 2, "u": 4, "U": 8}[nxt]
                try:
                    out.append(chr(int(s[i + 2:i + 2 + n], 16)))
                    i += 2 + n
                    continue
                except ValueError:
                    pass
        out.append(ch)
        i += 1
    return "".join(out)


def _scalar(text: str, ln=None):
    text = _drop_props(text.strip())
    if not text:
        return None
    if text[0] == '"':
        end = _close_double(text)
        if end < 0:
            raise YamlError(f"line {getattr(ln, 'no', '?')}: unterminated string")
        return _unescape_double(text[1:end])
    if text[0] == "'":
        m = re.match(r"'((?:[^']|'')*)'", text)
        if not m:
            raise YamlError(f"line {getattr(ln, 'no', '?')}: unterminated string")
        return m.group(1).replace("''", "'")
    if text[0] == "*":
        return None
    low = text.lower()
    if low in ("true", "yes", "on") and text in ("true", "True", "TRUE"):
        return True
    if text in ("false", "False", "FALSE"):
        return False
    if text in ("null", "Null", "NULL", "~"):
        return None
    if re.fullmatch(r"[-+]?\d+", text):
        try:
            return int(text)
        except ValueError:
            return text
    return text


def _close_double(text: str) -> int:
    i = 1
    while i < len(text):
        if text[i] == "\\":
            i += 2
            continue
        if text[i] == '"':
            return i
        i += 1
    return -1


def _parse_flow(text: str, pos: int):
    pos = _ws(text, pos)
    ch = text[pos] if pos < len(text) else ""
    if ch == "[":
        items = []
        pos += 1
        while True:
            pos = _ws(text, pos)
            if pos >= len(text):
                raise YamlError("unterminated flow sequence")
            if text[pos] == "]":
                return items, pos + 1
            value, pos = _parse_flow(text, pos)
            items.append(value)
            pos = _ws(text, pos)
            if pos < len(text) and text[pos] == ",":
                pos += 1
    if ch == "{":
        out = {}
        pos += 1
        while True:
            pos = _ws(text, pos)
            if pos >= len(text):
                raise YamlError("unterminated flow mapping")
            if text[pos] == "}":
                return out, pos + 1
            key, pos = _parse_flow_scalar(text, pos, key=True)
            pos = _ws(text, pos)
            value = None
            if pos < len(text) and text[pos] == ":":
                value, pos = _parse_flow(text, pos + 1)
            out[str(key)] = value
            pos = _ws(text, pos)
            if pos < len(text) and text[pos] == ",":
                pos += 1
    return _parse_flow_scalar(text, pos)


def _parse_flow_scalar(text: str, pos: int, key: bool = False):
    pos = _ws(text, pos)
    if pos < len(text) and text[pos] in "\"'":
        q = text[pos]
        if q == '"':
            end = _close_double(text[pos:])
            if end < 0:
                raise YamlError("unterminated string")
            return _unescape_double(text[pos + 1:pos + end]), pos + end + 1
        m = re.compile(r"'((?:[^']|'')*)'").match(text, pos)
        if not m:
            raise YamlError("unterminated string")
        return m.group(1).replace("''", "'"), m.end()
    if pos < len(text) and text[pos] in "[{":
        return _parse_flow(text, pos)
    stops = ",:}]" if key else ",}]"
    start = pos
    while pos < len(text):
        c = text[pos]
        if c in stops:
            if c == ":" and pos + 1 < len(text) and text[pos + 1] not in " ,}]":
                pos += 1
                continue
            break
        if not key and c == ":" and (pos + 1 >= len(text) or text[pos + 1] == " "):
            break
        pos += 1
    return _scalar(text[start:pos]), pos


def _ws(text: str, pos: int) -> int:
    while pos < len(text) and text[pos] in " \t\n":
        pos += 1
    return pos
