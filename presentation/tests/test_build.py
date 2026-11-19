import base64
import re
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import build as build_mod  # noqa: E402

# Lines containing URLs are tolerated only when they sit in a license comment.
LICENSE_URL_RE = re.compile(r"^\s*(/\*|\*|//|<!--)")

INDEX = """<!doctype html>
<html><head><meta charset="utf-8"><title>t</title>
<link rel="stylesheet" href="deck.css">
</head><body>
<section class="slide" data-id="a"></section>
<script src="../vendor/lib.js"></script>
<script src="engine.js"></script>
<script src="slides/01-a.js"></script>
<script src="slides/02-b.js"></script>
</body></html>
"""

CSS = """@font-face { font-family: 'F'; src: url(../vendor/fonts/F.woff2) format('woff2'); }
body { font-family: 'F'; } /* FIXTURE_CSS */
"""


class BuildTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        root = Path(self._tmp.name)
        self.src = root / "src"
        self.vendor = root / "vendor"
        self.out = root / "out" / "deck.html"
        (self.src / "slides").mkdir(parents=True)
        (self.vendor / "fonts").mkdir(parents=True)
        (self.src / "index.html").write_text(INDEX)
        (self.src / "deck.css").write_text(CSS)
        (self.vendor / "lib.js").write_text(
            "/*! lib v1 https://example.com/license */\nwindow.LIB='FIXTURE_LIB';\n"
        )
        (self.src / "engine.js").write_text("window.ENGINE='FIXTURE_ENGINE';\n")
        (self.src / "slides" / "01-a.js").write_text("window.A='FIXTURE_A';\n")
        (self.src / "slides" / "02-b.js").write_text("window.B='</script>FIXTURE_B';\n")
        (self.vendor / "fonts" / "F.woff2").write_bytes(b"wOF2" + bytes(range(32)))

    def tearDown(self):
        self._tmp.cleanup()

    def run_build(self):
        size = build_mod.build(self.src, self.vendor, self.out)
        return size, self.out.read_text(encoding="utf-8")

    def test_inlines_css_and_scripts(self):
        size, html = self.run_build()
        self.assertNotIn('<link rel="stylesheet"', html)
        self.assertNotIn("<script src=", html)
        for marker in ("FIXTURE_CSS", "FIXTURE_LIB", "FIXTURE_ENGINE", "FIXTURE_A", "FIXTURE_B"):
            self.assertIn(marker, html)
        self.assertEqual(size, len(self.out.read_bytes()))

    def test_inlined_js_cannot_close_script_tag(self):
        _, html = self.run_build()
        self.assertEqual(html.lower().count("</script"), 4)
        self.assertIn("<\\/script>FIXTURE_B", html)

    def test_fonts_become_data_uris(self):
        _, html = self.run_build()
        self.assertNotIn('.woff2"', html)
        self.assertNotIn("url(../", html)
        self.assertIn("data:font/woff2;base64,", html)
        payload = base64.b64encode(b"wOF2" + bytes(range(32))).decode()
        self.assertIn(payload, html)

    def test_no_external_urls(self):
        _, html = self.run_build()
        for line in html.splitlines():
            if re.search(r"https?://", line):
                self.assertRegex(line, LICENSE_URL_RE, f"external URL outside license comment: {line!r}")

    def test_script_order_preserved(self):
        _, html = self.run_build()
        order = [html.index(m) for m in ("FIXTURE_LIB", "FIXTURE_ENGINE", "FIXTURE_A", "FIXTURE_B")]
        self.assertEqual(order, sorted(order))

    def test_missing_asset_fails_loudly(self):
        (self.src / "slides" / "02-b.js").unlink()
        with self.assertRaises(build_mod.BuildError) as cm:
            build_mod.build(self.src, self.vendor, self.out)
        self.assertIn("02-b.js", str(cm.exception))
        self.assertFalse(self.out.exists())

    def test_missing_font_fails_loudly(self):
        (self.vendor / "fonts" / "F.woff2").unlink()
        with self.assertRaises(build_mod.BuildError) as cm:
            build_mod.build(self.src, self.vendor, self.out)
        self.assertIn("F.woff2", str(cm.exception))

    def test_deterministic(self):
        _, first = self.run_build()
        _, second = self.run_build()
        self.assertEqual(first, second)


class RealDeckTests(unittest.TestCase):
    """Builds the real src/ + vendor/ and checks the shipped page is offline-safe."""

    # GSAP's license header, plus XML namespace identifiers inside gsap.min.js (not requests).
    # Slide 34 shows the learner's three local lab pages as plain text (not links; the deck never
    # loads them).
    ALLOWED_URLS = {
        "https://gsap.com",
        "https://gsap.com/standard-license",
        "http://www.w3.org/1999/xhtml",
        "http://www.w3.org/2000/svg",
        "http://localhost:8888",
        "http://localhost:8978",
        "http://localhost:9001/rustfs/console/",
    }

    def test_real_build_is_offline_and_small(self):
        here = Path(__file__).resolve().parent.parent
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "deck.html"
            size = build_mod.build(here / "src", here / "vendor", out)
            html = out.read_text(encoding="utf-8")
        self.assertLess(size, 1_500_000)
        urls = {u.rstrip(".") for u in re.findall(r"https?://[^\s\"'<>)\\]+", html)}
        self.assertLessEqual(urls, self.ALLOWED_URLS)
        self.assertEqual(html.count("data:font/woff2;base64,"), 5)
        self.assertNotIn("<script src=", html)
        self.assertNotIn('<link rel="stylesheet"', html)

    def test_committed_build_is_current(self):
        """The shipped lakehouse-kickoff.html must equal a fresh build of src/ + vendor/."""
        here = Path(__file__).resolve().parent.parent
        shipped = here / "lakehouse-kickoff.html"
        hint = "run python3 presentation/build.py and commit presentation/lakehouse-kickoff.html"
        self.assertTrue(shipped.is_file(), f"presentation/lakehouse-kickoff.html is missing: {hint}")
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "deck.html"
            build_mod.build(here / "src", here / "vendor", out)
            fresh = out.read_bytes()
        self.assertTrue(
            shipped.read_bytes() == fresh,
            f"presentation/lakehouse-kickoff.html is out of date with presentation/src/: {hint}",
        )


if __name__ == "__main__":
    unittest.main()
