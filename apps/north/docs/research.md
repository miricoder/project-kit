# Research: NORTH Planning mode

> Phase 1 of the Project Kit pipeline, for a new feature of the existing NORTH app (owner request
> 2026-12-06). Every claim is marked VERIFIED (looked up this session) or ASSUMED (not checked).
> Nothing here is a design decision.

## The idea in one paragraph

A planning mode inside NORTH that feels like pen and paper: a free scratch board where the owner can
write and draw by hand, drop and angle shapes, connect ideas with lines, collect plans and notes
together, and turn parts of a plan into reminders. It replaces planning in Apple Notes with something
more visual that also knows NORTH's own data (trips, commitments, money, Schengen days). Plans can be
emailed to himself, sent to iPhone Reminders, and NORTH itself can notify him.

## The job

- **Who:** the NORTH owner, planning travel, money and life goals on an iPhone (mostly finger input)
  and a laptop, often offline or on a weak mobile connection.
- **Trying to:** "Think on paper — sketch a plan in any shape, see how pieces relate, and not lose the
  follow-ups."
- **Today they:** use Apple Notes (handwriting, checklists, sketches), then copy items by hand into
  Reminders, and keep numbers in NORTH or spreadsheets.
- **It goes wrong when:** a plan spans money, dates and places — Notes cannot show it on a timeline,
  cannot link it to real costs or Schengen days, and follow-ups are copied by hand and forgotten.

## The one thing

**Drawing must feel immediate and natural on the phone** — smooth, low-latency ink that follows the
finger exactly. If writing on the board feels laggy or fiddly, nothing else matters.

## Prior art

| Product | Does the job? | Where it falls short | Evidence |
|---|---|---|---|
| Apple Notes (iOS 26) | partly | Handwriting, Math Notes, reed pen in iOS 26; but no relationships, no timeline, no link to finances/travel; follow-ups copied manually | VERIFIED ([MacRumors](https://www.macrumors.com/guide/ios-26-notes-app-reminders-app/), [9to5Mac](https://9to5mac.com/2025/06/12/heres-everything-new-for-apple-notes-in-ios-26/)) |
| Apple Freeform | partly | Infinite board with shapes, stickies, connectors; no planning structure or data links | ASSUMED (iOS 26 details not found this session) |
| Heptabase | partly | Cards on an infinite whiteboard, connections, research maps; not pen-first, no finance/travel data | VERIFIED ([Fabric](https://fabric.so/comparison/milanote-vs-heptabase), [Storyflow](https://storyflow.so/blog/best-infinite-canvas-tools-2026)) |
| Milanote | partly | Visual "studio wall" of notes and images; keyword search; not pen-first | VERIFIED (same sources) |
| Muse | partly | Pencil-first canvas with nested boards (iPad/iPhone/Mac), paid | VERIFIED ([Storyflow](https://storyflow.so/blog/best-infinite-canvas-tools-2026)) |
| Obsidian Canvas | partly | Local, open JSON Canvas files; desktop-first | VERIFIED (same) |
| GoodNotes / Notability | partly | Page-based handwritten notebooks and planner templates; no data links | ASSUMED |
| Excalidraw (open source) | building block | Hand-drawn-style whiteboard as an embeddable React component, MIT, v0.18.1; fonts load from a CDN unless self-hosted | VERIFIED (npm registry; [docs](https://docs.excalidraw.com/docs/@excalidraw/excalidraw/installation)) |
| tldraw SDK | building block | Excellent canvas SDK, but v4+ requires a license key in production; hobby license keeps a watermark, commercial is paid | VERIFIED ([tldraw license](https://tldraw.dev/sdk-features/license-key), npm v5.7.0) |
| perfect-freehand | building block | Pressure-style ink strokes from point input, MIT, v1.2.3 | VERIFIED (npm registry) |

**Closest alternative:** Apple Notes + Freeform. Worth building anyway because neither connects a
sketch to NORTH's money, dates, trips and Schengen days, nor turns plan items into tracked follow-ups.

## Constraints

| Dimension | Answer | Evidence |
|---|---|---|
| Platforms | iPhone (installed web app, mostly finger), laptop browser; iPad + Pencil possible | ASSUMED from owner's use |
| Pen input on the web | Pointer events with pressure for Apple Pencil; Safari supports `getCoalescedEvents` from 18.2 (smoother ink), with a known pointerId quirk; finger input has no real pressure | VERIFIED ([caniuse](https://caniuse.com/mdn-api_pointerevent_getcoalescedevents), [Flutter engine note](https://dart.googlesource.com/external/github.com/flutter/engine/+/23447c4674b0837ada66d29099147e05a695cec4)) |
| Handwriting → text | Not available to web apps on iPhone | ASSUMED |
| Offline | Required (NORTH is offline-first) | spec.md |
| Email | Share sheet with files via Web Share (`canShare` with files, user gesture); mailto for text only | VERIFIED ([web.dev](https://web.dev/articles/web-share), [W3C](https://www.w3.org/TR/web-share/)) |
| iPhone Reminders | No web API. Options: share sheet text, or an iOS Shortcut opened by `shortcuts://run-shortcut?name=…&input=text&text=…` | VERIFIED ([Apple Shortcuts URL scheme](https://support.apple.com/guide/shortcuts/apd624386f42/ios)) |
| Notifications | Web Push works on iOS/iPadOS 16.4+ only for Home Screen web apps, after a tap to allow; needs a manifest, a service worker and a push server (VAPID/APNs) to send them; iOS 18.4 added Declarative Web Push | VERIFIED ([Apple](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers), [WebKit](https://webkit.org/?p=13878)) |
| Data stored | Plans, sketches, reminders — personal; encrypted on device like the rest of NORTH | spec.md |
| Who else sees it | Nobody; exports only when the owner shares | spec.md |

## What nobody knows yet

1. **Which planning shape the owner prefers** (free canvas, cards, timeline, mind map, notebook pages) — settled by: owner choosing among the five designs.
2. **Does finger ink on the owner's iPhone feel good enough?** — settled by: a prototype test on the owner's phone before full build.
3. **Notifications need a push server** (scheduled reminders cannot fire from a closed web app without one) — settled by: owner accepting a small server part on Vercel, or choosing Reminders-via-Shortcut only.
4. **Reminders route:** share sheet (manual) vs a one-time iOS Shortcut "Add to NORTH Reminders" (one tap) — settled by: owner preference after trying both.
5. **iPad + Apple Pencil** — in scope or not? — settled by: owner.
6. **Sync of plans between phone and laptop** depends on encrypted cloud sync (not built yet) — settled by: build order.

## Explicitly not researched

Collaboration with other people, handwriting-to-text recognition engines, AI interpretation of sketches,
paid canvas SDKs beyond their licence terms, Android-specific behaviour.
