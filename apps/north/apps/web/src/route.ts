import { useEffect, useLayoutEffect, useState } from "react";
import { scrollPageTop } from "./shell.ts";

export type Route = "today" | "goals" | "plan" | "forecast" | "settings" | "mygoals";
export const ROUTES: Route[] = ["today", "goals", "plan", "forecast", "settings", "mygoals"];
/** Slice 93: Workspace was retired; an old "#/workspace" link opens Compass, where the money records now live. */
const parse = (): Route => { const r = location.hash.replace(/^#\//, "").split("?")[0] as Route; return ROUTES.includes(r) ? r : "today"; };
export const isOldWorkspaceLink = (): boolean => typeof location !== "undefined" && /^#\/workspace\b/.test(location.hash);

/**
 * What a tapped notification asks to open (slice 57): "#/plan?open=window:<id>" or "plan:<id>". Ids are
 * random, never content; the part after "?" is removed from the address as soon as it is read.
 */
export interface OpenTarget { kind: "window" | "plan"; id: string; at: number }
export function readOpen(): OpenTarget | null {
  const m = /\?open=(window|plan):([\w-]{1,64})$/.exec(typeof location === "undefined" ? "" : location.hash);
  return m ? { kind: m[1] as OpenTarget["kind"], id: m[2]!, at: Date.now() } : null;
}
export function clearOpen(): void {
  try { if (location.hash.includes("?open=")) history.replaceState(history.state, "", `${location.pathname}${location.search}#/plan`); } catch { /* not in a browser */ }
}

/** Hash routing: only the view name is ever in the URL — never filters, records or amounts. */
export function useRoute(): [Route, (r: Route) => void] {
  const [route, set] = useState<Route>(parse);
  useEffect(() => { const f = () => set(parse()); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  // A new screen opens at its top, not at the last screen's scroll position (slice 43 audit).
  useLayoutEffect(() => { scrollPageTop(); }, [route]);
  return [route, (r: Route) => { if (location.hash !== `#/${r}`) location.hash = `/${r}`; set(r); }];
}
