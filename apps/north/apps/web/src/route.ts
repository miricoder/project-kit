import { useEffect, useState } from "react";

export type Route = "today" | "goals" | "plan" | "forecast" | "workspace";
export const ROUTES: Route[] = ["today", "goals", "plan", "forecast", "workspace"];
const parse = (): Route => { const r = location.hash.replace(/^#\//, "") as Route; return ROUTES.includes(r) ? r : "today"; };

/** Hash routing: only the view name is ever in the URL — never filters, records or amounts. */
export function useRoute(): [Route, (r: Route) => void] {
  const [route, set] = useState<Route>(parse);
  useEffect(() => { const f = () => set(parse()); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  return [route, (r: Route) => { if (location.hash !== `#/${r}`) location.hash = `/${r}`; set(r); }];
}
