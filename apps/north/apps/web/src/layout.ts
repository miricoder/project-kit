import { useEffect, useState } from "react";

/**
 * Slice 104: Release 1 ships beside the classic layout so it can be undone in one tap. "r1" is the new layout
 * (Today · Timeline · Money · Trips · More), "classic" is the layout before Release 1. Per device, never synced,
 * and no data changes either way. A link ending in ?classic (or ?layout=classic) forces the classic layout even
 * if the new one cannot start, and if the new layout crashes NORTH switches to classic by itself.
 */
export type Layout = "r1" | "classic";
const KEY = "north.layout";
export const LAYOUT_EVENT = "north-layout";

export function layoutFrom(stored: string | null, search: string): Layout {
  const q = new URLSearchParams(search);
  if (q.has("classic") || q.get("layout") === "classic") return "classic";
  if (q.get("layout") === "r1") return "r1";
  return stored === "classic" ? "classic" : "r1";
}

export function readLayout(): Layout {
  let stored: string | null = null;
  try { stored = localStorage.getItem(KEY); } catch { /* storage unavailable: default layout */ }
  const l = layoutFrom(stored, typeof location === "undefined" ? "" : location.search);
  // A ?classic link is remembered, so the next plain open stays classic.
  if (typeof location !== "undefined" && /[?&](classic|layout=)/.test(location.search)) {
    try { localStorage.setItem(KEY, l); } catch { /* per-device convenience */ }
    try { history.replaceState(history.state, "", `${location.pathname}${location.hash}`); } catch { /* not in a browser */ }
  }
  return l;
}

export function setLayout(l: Layout): void {
  try { localStorage.setItem(KEY, l); } catch { /* per-device convenience */ }
  dispatchEvent(new Event(LAYOUT_EVENT));
}

export function useLayout(): Layout {
  const [l, set] = useState<Layout>(readLayout);
  useEffect(() => { const f = () => set(readLayout()); addEventListener(LAYOUT_EVENT, f); return () => removeEventListener(LAYOUT_EVENT, f); }, []);
  return l;
}
