#!/usr/bin/env python3
"""Render a design-options gallery: one page that shows each candidate design as a phone
mockup beside its key functions, what every option shares, and a side-by-side comparison.

    python3 gallery.py docs/design-options.json [-o docs/design-options.html]

The input is JSON (schema in ../references/design-gallery.md). Text is escaped; each
option's mockup is SVG markup for a 280x560 phone screen and is checked for active content
(scripts, event handlers, external links) before it is embedded. Standard library only.
"""
from __future__ import annotations

import argparse
import html
import json
import re
import sys
from pathlib import Path

PAPERS = ("plain", "dots", "lines", "grid")

DEFAULT_BRAND = {
    "dark": {"bg": "#0d1420", "panel": "#131c2b", "ink": "#eef4fb", "muted": "#a8b4c2",
             "line": "#243246", "accent": "#87d4ff", "warn": "#f0c26a", "good": "#4fd3a0"},
    "light": {"bg": "#eef3f9", "panel": "#ffffff", "ink": "#0d1420", "muted": "#4f5d6f",
              "line": "#d5dee8", "accent": "#0a5f91", "warn": "#8a5a00", "good": "#0f6e4b"},
    "highlight": "#45bfff",
    "highlight_ink": "#00111b",
    "screen": "#0d1420",
}

_HEX = re.compile(r"^#[0-9a-fA-F]{3,8}$")
_UNSAFE = [
    (re.compile(r"<\s*script", re.I), "a <script> element"),
    (re.compile(r"<\s*foreignObject", re.I), "a <foreignObject> element"),
    (re.compile(r"<\s*(iframe|object|embed|image|img|use)\b", re.I), "an embedded or linked element"),
    (re.compile(r"\son[a-z]+\s*=", re.I), "an event handler attribute"),
    (re.compile(r"(href|src)\s*=", re.I), "a link (href/src)"),
    (re.compile(r"javascript:|url\s*\(\s*['\"]?\s*(https?:|//)", re.I), "an external reference"),
]


class GalleryError(ValueError):
    pass


def esc(value) -> str:
    return html.escape(str(value), quote=True)


def check_svg(svg: str, where: str) -> str:
    for pattern, what in _UNSAFE:
        if pattern.search(svg):
            raise GalleryError(f"{where}: mockup contains {what}; mockups must be static drawing markup")
    if "<svg" in svg.lower():
        raise GalleryError(f"{where}: give the inner markup only; the page wraps it in a 280x560 <svg>")
    return svg


def _colour(value, where):
    if not isinstance(value, str) or not _HEX.match(value):
        raise GalleryError(f"{where}: colour must be a hex value like #45bfff, got {value!r}")
    return value


def merge_brand(brand: dict | None) -> dict:
    out = json.loads(json.dumps(DEFAULT_BRAND))
    for key, value in (brand or {}).items():
        if key in ("dark", "light"):
            if not isinstance(value, dict):
                raise GalleryError(f"brand.{key} must be an object")
            for token, colour in value.items():
                if token not in out[key]:
                    raise GalleryError(f"brand.{key}.{token} is not a known token ({', '.join(out[key])})")
                out[key][token] = _colour(colour, f"brand.{key}.{token}")
        elif key in ("highlight", "highlight_ink", "screen"):
            out[key] = _colour(value, f"brand.{key}")
        else:
            raise GalleryError(f"brand.{key} is not a known setting")
    return out


def validate(spec: dict) -> dict:
    if not isinstance(spec, dict):
        raise GalleryError("the gallery file must hold a JSON object")
    for field in ("title", "options"):
        if not spec.get(field):
            raise GalleryError(f"missing required field: {field}")
    options = spec["options"]
    if not isinstance(options, list) or not 2 <= len(options) <= 8:
        raise GalleryError("options must be a list of 2 to 8 designs")
    seen = set()
    for i, opt in enumerate(options, 1):
        where = f"options[{i}]"
        for field in ("name", "best", "functions", "tradeoff", "svg"):
            if not opt.get(field):
                raise GalleryError(f"{where} ({opt.get('name', '?')}): missing {field}")
        if not isinstance(opt["functions"], list) or not opt["functions"]:
            raise GalleryError(f"{where}: functions must be a non-empty list")
        oid = opt.get("id") or f"d{i}"
        if not re.match(r"^[a-z][a-z0-9-]*$", oid) or oid in seen:
            raise GalleryError(f"{where}: id {oid!r} must be unique, lowercase, letters/digits/hyphens")
        seen.add(oid)
        opt["id"] = oid
        paper = opt.get("paper", "plain")
        if paper not in PAPERS:
            raise GalleryError(f"{where}: paper must be one of {', '.join(PAPERS)}")
        check_svg(opt["svg"], where)
    if sum(1 for o in options if o.get("recommended")) > 1:
        raise GalleryError("at most one option may be recommended")
    compare = spec.get("compare")
    if compare:
        cols = compare.get("columns") or []
        if len(cols) != len(options):
            raise GalleryError("compare.columns must name every option, in order")
        for row in compare.get("rows") or []:
            scores = row.get("scores") or []
            if len(scores) != len(options) or any(not isinstance(s, int) or not 0 <= s <= 3 for s in scores):
                raise GalleryError(f"compare row {row.get('need')!r}: one score 0-3 per option")
    spec["brand"] = merge_brand(spec.get("brand"))
    return spec


def _paper(kind: str, oid: str) -> str:
    if kind == "plain":
        return ""
    pid = f"pk-{kind}-{oid}"
    body = {
        "dots": '<circle cx="9" cy="9" r="1" fill="#26354b"/>',
        "lines": '<line x1="0" y1="17.5" x2="18" y2="17.5" stroke="#1f2c3e"/>',
        "grid": '<path d="M18 0H0V18" fill="none" stroke="#1f2c3e"/>',
    }[kind]
    return (f'<defs><pattern id="{pid}" width="18" height="18" patternUnits="userSpaceOnUse">{body}'
            f'</pattern></defs><rect y="54" width="280" height="506" fill="url(#{pid})"/>')


def _tokens(brand: dict) -> str:
    names = brand["dark"].keys()
    light_dark = ";".join(f"--{n}:light-dark({brand['light'][n]},{brand['dark'][n]})" for n in names)
    return f":root{{color-scheme:light dark;{light_dark};--hi:{brand['highlight']};--hi-ink:{brand['highlight_ink']};--screen:{brand['screen']}}}"


CSS = """
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 Inter,system-ui,sans-serif;overflow-x:clip}
.band{padding-block:clamp(24px,4vw,56px);padding-left:max(5vw,16px,env(safe-area-inset-left,0px));padding-right:max(5vw,16px,env(safe-area-inset-right,0px))}
.band.tight{padding-top:0}
.wrap{max-width:1180px;margin:0 auto}
h1{font-size:clamp(30px,5vw,46px);line-height:1.05;letter-spacing:-.02em;margin:0 0 10px;font-weight:800}
h2{font-size:clamp(24px,3.2vw,32px);line-height:1.1;letter-spacing:-.02em;margin:0 0 6px;font-weight:800}
h3{font-size:17px;margin:18px 0 6px}
p{margin:0 0 10px}
.lede{color:var(--muted);max-width:68ch}
.pick{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
.pick a{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:8px 14px;border-radius:999px;border:1px solid var(--line);background:var(--panel);color:var(--ink);text-decoration:none;font-weight:600}
.pick a b{display:inline-grid;place-items:center;width:26px;height:26px;border-radius:50%;background:var(--hi);color:var(--hi-ink);font-size:13px}
.opt{display:grid;grid-template-columns:minmax(0,300px) minmax(0,1fr);gap:clamp(20px,4vw,48px);align-items:start;padding-block:28px;border-top:1px solid var(--line)}
.phone{width:100%;max-width:300px;aspect-ratio:9/18.5;border-radius:38px;background:#05080e;padding:10px;box-shadow:0 0 0 1px #2a3446}
.screen{width:100%;height:100%;border-radius:30px;overflow:hidden;background:var(--screen)}
.screen svg{width:100%;height:100%;display:block}
.tag{display:inline-block;font-size:13px;font-weight:700;color:var(--accent);margin-bottom:4px}
.best{color:var(--muted)}
ul{margin:6px 0 0;padding-left:20px}
li{margin:4px 0}
.trade{color:var(--warn);margin-top:12px}
.rec{display:inline-block;margin-left:8px;font-size:13px;font-weight:700;color:var(--hi-ink);background:var(--hi);border-radius:999px;padding:2px 10px;vertical-align:middle}
.shared{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px;margin-top:14px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:16px}
.card b{display:block;margin-bottom:4px}
.scroll{overflow-x:auto;border:1px solid var(--line);border-radius:14px;margin-top:14px}
table{border-collapse:collapse;width:100%;font-size:14px;background:var(--panel)}
th,td{padding:10px 12px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
th{font-size:13px;color:var(--muted);font-weight:600}
td.c{text-align:center;white-space:nowrap}
.yes{color:var(--good);font-weight:700}.no{opacity:.25}
.note{font-size:13px;color:var(--muted);margin-top:12px}
@media(max-width:720px){.opt{grid-template-columns:minmax(0,1fr)}.phone{margin:0 auto;max-width:280px}}
"""


def _option(opt: dict, n: int) -> str:
    tag = f"Design {n}" + (f" · {esc(opt['tag'])}" if opt.get("tag") else "")
    rec = '<span class="rec">Recommended</span>' if opt.get("recommended") else ""
    fns = "".join(f"<li>{esc(f)}</li>" for f in opt["functions"])
    return f"""
  <article class="opt" id="{opt['id']}">
    <div class="phone"><div class="screen"><svg viewBox="0 0 280 560" role="img" aria-label="Mockup of {esc(opt['name'])}">{_paper(opt.get('paper', 'plain'), opt['id'])}{opt['svg']}</svg></div></div>
    <div>
      <span class="tag">{tag}</span>
      <h2>{esc(opt['name'])}{rec}</h2>
      <p class="best">{esc(opt['best'])}</p>
      <h3>Key functions</h3>
      <ul>{fns}</ul>
      <p class="trade">Trade-off: {esc(opt['tradeoff'])}</p>
    </div>
  </article>"""


def render(spec: dict) -> str:
    spec = validate(spec)
    opts = spec["options"]
    pick = "".join(f'<a href="#{o["id"]}"><b>{i}</b>{esc(o["name"])}</a>' for i, o in enumerate(opts, 1))
    parts = [
        f"<title>{esc(spec['title'])}</title>",
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        '<link rel="preconnect" href="https://fonts.googleapis.com">',
        '<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;800&family=Caveat:wght@500;700&display=swap" rel="stylesheet">',
        f"<style>{_tokens(spec['brand'])}{CSS}</style>",
        '<section class="band"><div class="wrap">',
        f"  <h1>{esc(spec.get('heading') or spec['title'])}</h1>",
    ]
    if spec.get("lede"):
        parts.append(f'  <p class="lede">{esc(spec["lede"])}</p>')
    parts.append(f'  <nav class="pick" aria-label="Designs">{pick}</nav>')
    if spec.get("note"):
        parts.append(f'  <p class="note">{esc(spec["note"])}</p>')
    parts.append("</div></section>")
    parts.append('<section class="band tight"><div class="wrap">')
    parts += [_option(o, i) for i, o in enumerate(opts, 1)]
    parts.append("</div></section>")

    shared = spec.get("shared")
    if shared and shared.get("items"):
        cards = "".join(f'<div class="card"><b>{esc(c["title"])}</b>{esc(c["text"])}</div>' for c in shared["items"])
        parts.append(f'<section class="band tight"><div class="wrap"><h2>{esc(shared.get("title", "What every design includes"))}</h2>'
                     f'<div class="shared">{cards}</div></div></section>')

    compare = spec.get("compare")
    if compare and compare.get("rows"):
        head = "".join(f"<th>{esc(c)}</th>" for c in compare["columns"])
        rows = "".join(
            f"<tr><td>{esc(r['need'])}</td>"
            + "".join(f'<td class="c"><span class="yes">{"●" * s}</span><span class="no">{"●" * (3 - s)}</span></td>' for s in r["scores"])
            + "</tr>" for r in compare["rows"])
        parts.append(f'<section class="band tight"><div class="wrap"><h2>{esc(compare.get("title", "Side by side"))}</h2>'
                     f'<div class="scroll"><table><thead><tr><th>Need</th>{head}</tr></thead><tbody>{rows}</tbody></table></div>')
        if spec.get("footer"):
            parts.append(f'<p class="note">{esc(spec["footer"])}</p>')
        parts.append("</div></section>")
    elif spec.get("footer"):
        parts.append(f'<section class="band tight"><div class="wrap"><p class="note">{esc(spec["footer"])}</p></div></section>')
    return "\n".join(parts) + "\n"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("spec", type=Path, help="design options JSON")
    ap.add_argument("-o", "--out", type=Path, help="output HTML (default: next to the JSON, .html)")
    args = ap.parse_args(argv)
    try:
        spec = json.loads(args.spec.read_text())
        page = render(spec)
    except (OSError, json.JSONDecodeError, GalleryError) as exc:
        print(f"gallery: {exc}", file=sys.stderr)
        return 1
    out = args.out or args.spec.with_suffix(".html")
    out.write_text(page)
    print(json.dumps({"written": str(out), "options": len(spec["options"]),
                      "recommended": next((o["name"] for o in spec["options"] if o.get("recommended")), None)}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
