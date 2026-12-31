/**
 * Slice 148 (PBI 53): when NORTH has no past stays it shows "—", not a misleading 90, and offers to add them or to
 * enter the count from a border stamp. A border count is kept (with Undo) and NORTH counts from it; it says when the
 * owner's own stays give a different number.
 */
import { applyBorderCounts, validCount, type BorderCount } from "@north/domain";
import type { Workspace } from "@north/test-fixtures";
import { useState } from "react";
import { allPresence } from "../derive.ts";
import { openMoney } from "../moneyNav.ts";
import { useStore } from "../store.tsx";
import { nowISO, prettyDate } from "../time.ts";

export const SCH_UNKNOWN = "past stays not in NORTH yet";

/** The check of each border count against the owner's own stays (newest first). */
export function countChecks(ws: Workspace, today: string) {
  if (!ws.borderCounts?.length) return [];
  return applyBorderCounts(allPresence({ ...ws, borderCounts: [] }, { today }), ws.borderCounts).checks.reverse();
}

function checkText(c: ReturnType<typeof countChecks>[number]): string {
  const on = prettyDate(c.count.date, true), n = c.count.used;
  if (c.differs === 0) return `Border count ${n} on ${on} matches your stays.`;
  if (c.differs > 0) return `Your stays give ${c.ours} on ${on}, ${c.differs} more than the border count (${n}). NORTH counts from ${n}. Check your past stays.`;
  return `Your stays give ${c.ours} on ${on}, ${-c.differs} fewer than the border count (${n}). NORTH counts from ${n}, adding ${-c.differs} day${c.differs === -1 ? "" : "s"} up to ${on}. Add the missing stays when you can.`;
}

/** Enter a count: days used and the day of the stamp. */
export function BorderCountForm({ ws, today, onClose, onSaved }: { ws: Workspace; today: string; onClose: () => void; onSaved: (c: BorderCount) => void }) {
  const { dispatch } = useStore();
  const [used, setUsed] = useState(""), [date, setDate] = useState(today);
  const c = { date, used: Number(used) };
  const ok = used.trim() !== "" && validCount(c, today);
  const save = () => {
    if (!ok) return;
    const at = nowISO(), bc: BorderCount = { id: `bc${Date.now().toString(36)}`, date, used: c.used, at };
    dispatch({ type: "patch", patch: { borderCounts: [...(ws.borderCounts ?? []), bc] } });
    onSaved(bc);
  };
  return (
    <form className="sch-count-form" data-testid="sch-count-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <label>Days used, from the border stamp or officer
        <input type="number" inputMode="numeric" min={0} max={180} value={used} onChange={(e) => setUsed(e.target.value)} data-testid="sch-count-used" required /></label>
      <label>On
        <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} data-testid="sch-count-date" required /></label>
      {used.trim() !== "" && !ok && <p className="small danger-text" role="alert">Use 0 to 180 days, on today or a past day.</p>}
      <div className="sch-count-btns">
        <button type="submit" className="btn primary" data-testid="sch-count-save" disabled={!ok}>Save count</button>
        <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}

/** Border counts on the card: the check line, Enter a count, and Undo for the one just saved. */
export function BorderCountBox({ ws, today, start = false }: { ws: Workspace; today: string; start?: boolean }) {
  const { dispatch } = useStore();
  const [open, setOpen] = useState(start), [saved, setSaved] = useState<BorderCount | null>(null);
  const checks = countChecks(ws, today);
  const undo = (id: string) => { dispatch({ type: "patch", patch: { borderCounts: (ws.borderCounts ?? []).filter((x) => x.id !== id) } }); setSaved(null); };
  return (
    <div className="sch-count" data-testid="sch-count">
      {checks[0] && !saved && <p className={checks[0].differs ? "small warn-text" : "small"} data-testid="sch-count-check"><span>{checkText(checks[0])}</span>{" "}
        <button type="button" className="btn ghost sch-count-rm" data-testid="sch-count-remove" onClick={() => undo(checks[0]!.count.id)}>Remove this count</button></p>}
      {checks[0] && saved && <p className={checks[0].differs ? "small warn-text" : "small"} data-testid="sch-count-check">{checkText(checks[0])}</p>}
      {saved && <p className="sch-added" role="status" data-testid="sch-count-saved"><span>Saved: {saved.used} used on {prettyDate(saved.date, true)}.</span>
        <button type="button" className="btn ghost" data-testid="sch-count-undo" onClick={() => undo(saved.id)}>Undo</button></p>}
      {open
        ? <BorderCountForm ws={ws} today={today} onClose={() => setOpen(false)} onSaved={(c) => { setOpen(false); setSaved(c); }} />
        : <button type="button" className="btn ghost sch-count-open" data-testid="sch-count-open" onClick={() => { setSaved(null); setOpen(true); }}>
          {checks.length ? "Enter a newer border count" : "Enter the count from a border stamp"}</button>}
    </div>
  );
}

/** No past stays and no border count: "—" and the two ways to fix it. */
export function SchengenUnknown({ ws, today }: { ws: Workspace; today: string }) {
  const { dispatch } = useStore();
  const [counting, setCounting] = useState(false);
  const none = () => dispatch({ type: "patch", patch: { borderCounts: [...(ws.borderCounts ?? []), { id: `bc${Date.now().toString(36)}`, date: today, used: 0, at: nowISO() }] } });
  return (
    <div className="sch-unknown" data-testid="sch-unknown">
      <p><strong>Days left today: <span data-testid="sch-unknown-left">—</span></strong></p>
      <p className="small">Your past stays aren&apos;t in NORTH yet, so it can&apos;t count your days.</p>
      {counting
        ? <BorderCountForm ws={ws} today={today} onClose={() => setCounting(false)} onSaved={() => setCounting(false)} />
        : <div className="sch-count-btns">
          <button type="button" className="btn primary" data-testid="sch-add-stays" onClick={() => { openMoney("import", "imp-h"); location.hash = "#/today"; }}>Add them</button>
          <button type="button" className="btn" data-testid="sch-unknown-count" onClick={() => setCounting(true)}>Enter the count from a border stamp</button>
          <button type="button" className="btn ghost" data-testid="sch-none" onClick={none}>Not in the area in the last 180 days</button>
        </div>}
    </div>
  );
}
