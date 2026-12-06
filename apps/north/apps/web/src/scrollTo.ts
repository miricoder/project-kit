/** After switching views, scroll to a section once it has rendered (gives up after two seconds). */
export function scrollToWhenReady(id: string): void {
  const until = Date.now() + 2000;
  const tick = () => {
    const el = document.getElementById(id);
    if (el) { el.scrollIntoView({ block: "start", behavior: "smooth" }); return; }
    if (Date.now() < until) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** A workspace with nothing in it yet: the owner needs a way in (import, restore or add). */
/** (A new workspace starts with default accounts at zero, so accounts alone do not count as data.) */
export function isEmptyWorkspace(ws: { transactions: unknown[]; rules: unknown[]; trips: unknown[]; demo?: boolean }): boolean {
  return !ws.demo && ws.transactions.length === 0 && ws.rules.length === 0 && ws.trips.length === 0;
}
