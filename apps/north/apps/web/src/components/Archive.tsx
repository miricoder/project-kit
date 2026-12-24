import type { ReactNode } from "react";
import type { Workspace } from "@north/test-fixtures";
import type { Route } from "../route.ts";

/**
 * Slice 107: the Release 1 Archive. Goals and Forecast as they were, to look at only: nothing here can be changed,
 * and nothing was removed. Goals are now edited from Today's 1% strip (effort goals) and Money → Goals with a cost.
 */
export function Archive({ ws, today, route, go, children }: { ws: Workspace; today: string; route: "goals" | "forecast"; go: (r: Route) => void; children: ReactNode }) {
  const exportIt = () => {
    const data = { kind: "north-archive", exportedAt: new Date().toISOString(), today, goals: ws.goals ?? [] };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = `north-archive-${today}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="grid" data-testid="archive">
      <section className="card small archive-banner" data-testid="archive-banner">
        <div className="seg" role="group" aria-label="Archive">
          <button type="button" aria-pressed={route === "goals"} onClick={() => go("goals")}>Goals</button>
          <button type="button" aria-pressed={route === "forecast"} onClick={() => go("forecast")}>Forecast</button>
        </div>
        <p className="muted" style={{ margin: 0 }}><b>Read-only.</b> {route === "goals"
          ? "Edit goals from Today → Goals today · 1% → Manage goals, and goals with a cost from Money → Goals with a cost. Nothing was removed."
          : "The forecast as before, to look at. Money shows the cash runway and the bills coming up."}</p>
        <button type="button" className="btn" data-testid="archive-export" onClick={exportIt}>Export goals (JSON, saved to this device)</button>
      </section>
      {route === "goals" ? <fieldset disabled className="archive-ro" data-testid="archive-ro" aria-label="Goals, read-only">{children}</fieldset> : children}
    </div>
  );
}
