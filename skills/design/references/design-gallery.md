# Design gallery

When the owner has to choose between designs, show them, do not describe them. The gallery
is one page: each option as a phone mockup beside its key functions and trade-off, what all
options share, and a side-by-side comparison. It is rendered by a script so every project
gets the same, tested layout; Claude writes only the content and the mockups.

## When to make one

- The proposal lists more than one design option, or the owner asks to see designs.
- A feature has a visible surface (a screen, a board, a flow). Back-end-only choices go in
  the spec's decisions table instead.
- Show 3 to 6 options. Recommend at most one, and say why in its `best` line.
- If the owner likes parts of two options, add a mixed option rather than replacing them,
  and keep the originals so the choice stays visible.

## Steps

1. Write `docs/design-options.json` (schema below).
2. Render it:

   ```bash
   python3 <plugin>/skills/design/scripts/gallery.py docs/design-options.json
   ```

   This writes `docs/design-options.html` and exits 1 with a reason on bad input.
3. Publish the HTML as an artifact (or send the file) and give the owner the link.
4. Ask the owner to pick a number, a mix, or "research again". **Wait.** The choice is the
   owner's; record it in `docs/proposal.md` under the decision, then continue the design.

## Schema

```json
{
  "title": "Short page name",
  "heading": "Optional large heading (defaults to title)",
  "lede": "One or two sentences: what is being chosen and how to reply",
  "note": "Optional small note, e.g. 'Example content is invented.'",
  "brand": {"dark": {"accent": "#87d4ff"}, "light": {"accent": "#0a5f91"}, "highlight": "#45bfff"},
  "options": [
    {
      "id": "d1",
      "name": "Option name",
      "tag": "Three-to-six word idea",
      "best": "Best for ...",
      "functions": ["Key function, in the owner's words", "..."],
      "tradeoff": "What this option is worse at",
      "recommended": false,
      "paper": "plain | dots | lines | grid",
      "svg": "<rect .../> inner SVG markup for a 280x560 phone screen"
    }
  ],
  "shared": {"title": "What all designs include", "items": [{"title": "...", "text": "..."}]},
  "compare": {
    "columns": ["1 Short", "2 Short"],
    "rows": [{"need": "A need from the research", "scores": [3, 1]}]
  },
  "footer": "How to reply"
}
```

`brand` is optional; unset tokens keep the default dark-navy palette. Tokens: `bg`, `panel`,
`ink`, `muted`, `line`, `accent`, `warn`, `good` (each per `dark`/`light`), plus
`highlight`, `highlight_ink` and `screen`. Use the product's own brand colours when it has
them. Scores are 0 to 3, one per option, in option order.

## Drawing the mockups

- Canvas is 280 wide by 560 high. Keep a 54-high top bar (title left, main action right)
  and, for drawing tools, a rounded toolbar near y=500.
- Use the product's real vocabulary and plausible, **invented** content. Never put the
  owner's real figures, names, places or bookings in a mockup: these files are committed.
- Handwriting: `font-family="Caveat,cursive"`. Interface text: `font-family="Inter,sans-serif"`.
- Each mockup must show the option's defining idea at a glance; the functions list says the rest.
- Static drawing only. The script rejects scripts, event handlers, `href`/`src`, embedded
  images and external references.
- Check one screenshot at phone width before publishing: nothing overlaps, no sideways scroll.
