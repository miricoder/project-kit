/**
 * Slice 78: short in-app tips. Each tip says once, where it matters, what a feature is for and how it differs from
 * its neighbour (Claude finds, the on-phone assistant sorts; velocity counts tasks, time as currency counts minutes).
 * "Got it" hides a tip on this device; Workspace → Data & privacy → "Show tips again" brings them all back.
 */
import { useState, type ReactNode } from "react";

const KEY = "north.tips.hidden";
const hiddenTips = (): string[] => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; } catch { return []; } };

export function Tip({ id, children }: { id: string; children: ReactNode }) {
  const [hidden, setHidden] = useState(() => hiddenTips().includes(id));
  if (hidden) return null;
  const hide = () => {
    setHidden(true);
    try { localStorage.setItem(KEY, JSON.stringify([...new Set([...hiddenTips(), id])])); } catch { /* hidden for this visit only */ }
  };
  return (
    <aside className="tip" role="note" data-testid="tip" data-tip={id}>
      <span className="tip-icon" aria-hidden="true">💡</span>
      <div className="tip-body small">{children}</div>
      <button type="button" className="btn ghost tip-hide" data-testid="tip-hide" aria-label="Got it, hide this tip" onClick={hide}>Got it</button>
    </aside>
  );
}

/** Workspace control: bring every hidden tip back. */
export function ShowTipsAgain() {
  const [n, setN] = useState(() => hiddenTips().length);
  const [done, setDone] = useState(false);
  return (
    <p className="controls" style={{ alignItems: "center" }}>
      <button type="button" className="btn" data-testid="tips-reset" disabled={!n} onClick={() => {
        try { localStorage.removeItem(KEY); } catch { /* nothing stored */ }
        setN(0); setDone(true);
      }}>💡 Show tips again</button>
      <span className="small muted" role="status" data-testid="tips-reset-msg">{done ? "Tips are back on every page." : n ? `${n} tip${n === 1 ? "" : "s"} hidden.` : "No tips hidden."}</span>
    </p>
  );
}
