#!/usr/bin/env python3
"""Inline the kickoff deck into one offline HTML file.

Stdlib only, no network, deterministic. Usage: python3 presentation/build.py

Inlines, from src/index.html:
  - <link rel="stylesheet" href="deck.css">           -> <style>
  - every <script src="..."></script>, in page order  -> <script>
  - every url(../vendor/fonts/X.woff2) in the CSS     -> data:font/woff2;base64,...
Paths starting with ../vendor/ resolve against vendor_dir, others against src_dir.
Any missing asset raises BuildError naming the file.
"""
import base64
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
VENDOR_PREFIX = "../vendor/"

LINK_RE = re.compile(r'<link\s+rel="stylesheet"\s+href="([^"]+)"\s*/?>')
SCRIPT_RE = re.compile(r'<script\s+src="([^"]+)"\s*>\s*</script>')
FONT_URL_RE = re.compile(r"""url\(\s*(['"]?)(\.\./vendor/[^'")\s]+\.woff2)\1\s*\)""")


class BuildError(Exception):
    pass


def _resolve(ref: str, src_dir: Path, vendor_dir: Path) -> Path:
    if ref.startswith(VENDOR_PREFIX):
        return vendor_dir / ref[len(VENDOR_PREFIX):]
    return src_dir / ref


def _read(path: Path, ref: str, referenced_from: str) -> bytes:
    if not path.is_file():
        raise BuildError(f"missing asset '{ref}' (expected at {path}), referenced from {referenced_from}")
    return path.read_bytes()


def _inline_fonts(css: str, src_dir: Path, vendor_dir: Path, referenced_from: str) -> str:
    def repl(m: "re.Match[str]") -> str:
        ref = m.group(2)
        data = _read(_resolve(ref, src_dir, vendor_dir), ref, referenced_from)
        if data[:4] != b"wOF2":
            raise BuildError(f"font '{ref}' is not a woff2 file (bad magic bytes)")
        return "url(data:font/woff2;base64," + base64.b64encode(data).decode("ascii") + ")"

    return FONT_URL_RE.sub(repl, css)


def build(src_dir: Path, vendor_dir: Path, out_file: Path) -> int:
    """Build the single-file deck. Returns the output size in bytes."""
    src_dir, vendor_dir, out_file = Path(src_dir), Path(vendor_dir), Path(out_file)
    index = src_dir / "index.html"
    html = _read(index, "index.html", "build").decode("utf-8")

    def link_repl(m: "re.Match[str]") -> str:
        ref = m.group(1)
        css = _read(_resolve(ref, src_dir, vendor_dir), ref, "index.html").decode("utf-8")
        css = _inline_fonts(css, src_dir, vendor_dir, ref)
        css = re.sub(r"(?i)</style", r"<\\/style", css)
        return "<style>\n" + css.rstrip("\n") + "\n</style>"

    def script_repl(m: "re.Match[str]") -> str:
        ref = m.group(1)
        js = _read(_resolve(ref, src_dir, vendor_dir), ref, "index.html").decode("utf-8")
        js = re.sub(r"(?i)</script", r"<\\/script", js)
        return "<script>\n" + js.rstrip("\n") + "\n</script>"

    html, n_css = LINK_RE.subn(link_repl, html)
    if n_css == 0:
        raise BuildError('index.html has no <link rel="stylesheet" href="..."> to inline')
    html = SCRIPT_RE.sub(script_repl, html)
    for leftover in ('<link rel="stylesheet"', "<script src="):
        if leftover in html:
            raise BuildError(f"could not inline every tag: found leftover {leftover!r} in index.html")

    out_file.parent.mkdir(parents=True, exist_ok=True)
    data = html.encode("utf-8")
    out_file.write_bytes(data)
    return len(data)


def main() -> int:
    out = HERE / "lakehouse-kickoff.html"
    try:
        size = build(HERE / "src", HERE / "vendor", out)
    except BuildError as err:
        print(f"build failed: {err}", file=sys.stderr)
        return 1
    print(f"{out.relative_to(HERE.parent)}: {size:,} bytes ({size / 1024:.1f} KiB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
