"""skills/design/scripts/gallery.py: the design-options gallery renderer."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "skills" / "design" / "scripts" / "gallery.py"
sys.path.insert(0, str(SCRIPT.parent))

import gallery  # noqa: E402


def option(n, **extra):
    base = {"name": f"Option {n}", "best": "Best for x", "functions": ["Does a", "Does b"],
            "tradeoff": "Worse at y", "svg": '<rect width="280" height="54" fill="#000"/>'}
    base.update(extra)
    return base


def spec(**extra):
    base = {"title": "Choose", "options": [option(1), option(2, recommended=True)]}
    base.update(extra)
    return base


class Render(unittest.TestCase):
    def test_every_option_shows_mockup_functions_and_tradeoff(self):
        page = gallery.render(spec())
        for n in (1, 2):
            self.assertIn(f'id="d{n}"', page)
            self.assertIn(f"Option {n}", page)
        self.assertEqual(page.count('viewBox="0 0 280 560"'), 2)
        self.assertEqual(page.count("<li>Does a</li>"), 2)
        self.assertIn("Trade-off: Worse at y", page)
        self.assertEqual(page.count('class="rec"'), 1)

    def test_text_is_escaped(self):
        page = gallery.render(spec(lede="<b>x</b> & y"))
        self.assertIn("&lt;b&gt;x&lt;/b&gt; &amp; y", page)

    def test_paper_and_brand(self):
        page = gallery.render(spec(options=[option(1, paper="dots"), option(2)],
                                   brand={"dark": {"accent": "#123456"}}))
        self.assertIn('pattern id="pk-dots-d1"', page)
        self.assertIn("#123456", page)

    def test_compare_table(self):
        page = gallery.render(spec(compare={"columns": ["1", "2"], "rows": [{"need": "Speed", "scores": [3, 1]}]}))
        self.assertIn("<td>Speed</td>", page)

    def test_page_has_no_script(self):
        self.assertNotIn("<script", gallery.render(spec()).lower())


class Reject(unittest.TestCase):
    def bad(self, s, words):
        with self.assertRaises(gallery.GalleryError) as ctx:
            gallery.render(s)
        self.assertIn(words, str(ctx.exception))

    def test_active_content_in_mockups(self):
        for svg, words in [("<script>alert(1)</script>", "<script>"),
                           ('<rect onclick="x()"/>', "event handler"),
                           ('<a href="https://x.test"><rect/></a>', "link"),
                           ('<image src="x.png"/>', "embedded"),
                           ("<svg><rect/></svg>", "inner markup"),
                           ('<rect fill="url(https://x.test/a)"/>', "external")]:
            with self.subTest(svg=svg):
                self.bad(spec(options=[option(1, svg=svg), option(2)]), words)

    def test_structure(self):
        self.bad(spec(options=[option(1)]), "2 to 8")
        self.bad(spec(options=[option(1, recommended=True), option(2, recommended=True)]), "at most one")
        self.bad(spec(options=[option(1, id="a"), option(2, id="a")]), "unique")
        self.bad(spec(options=[option(1, paper="cork"), option(2)]), "paper")
        self.bad(spec(options=[option(1, functions=[]), option(2)]), "functions")
        self.bad(spec(compare={"columns": ["1"], "rows": []}), "every option")
        self.bad(spec(compare={"columns": ["1", "2"], "rows": [{"need": "x", "scores": [4, 1]}]}), "0-3")
        self.bad(spec(brand={"dark": {"accent": "red"}}), "hex")
        self.bad(spec(brand={"dark": {"nope": "#fff"}}), "known token")


class Cli(unittest.TestCase):
    def test_writes_html_next_to_json_and_fails_cleanly(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / "design-options.json"
            src.write_text(json.dumps(spec()))
            out = subprocess.run([sys.executable, str(SCRIPT), str(src)], capture_output=True, text=True)
            self.assertEqual(out.returncode, 0, out.stderr)
            self.assertEqual(json.loads(out.stdout)["recommended"], "Option 2")
            self.assertTrue(src.with_suffix(".html").exists())
            src.write_text("{}")
            out = subprocess.run([sys.executable, str(SCRIPT), str(src)], capture_output=True, text=True)
            self.assertEqual(out.returncode, 1)
            self.assertIn("missing required field", out.stderr)

    def test_north_gallery_renders(self):
        """The committed NORTH gallery stays valid against the script."""
        page = gallery.render(json.loads((ROOT / "apps/north/docs/design-options.json").read_text()))
        self.assertIn("Plan Notebook", page)


if __name__ == "__main__":
    unittest.main()
