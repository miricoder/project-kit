import { useEffect, useState } from "react";
import {
  COST_KINDS, addCost, budgetTotal, costLine, costSum, dayCosts, dayTasks, diffDays, removeCost, statusOf, usd, wholeTasks, windowDays, windowPace, windowPlans,
  type CostKind, type PlanItem, type TimeWindow,
} from "@north/domain";
import { Modal } from "../components/ui.tsx";
import { PacePill } from "./Focus.tsx";
import { spanRange } from "./SpanBanner.tsx";

const longDay = (d: string) => new Date(`${d}T12:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
type Adding = { day: string; what: "task" | "cost" } | null;   // day "" = the whole window

/**
 * Slice 66: a window over several days, opened as one page. Every day it covers is listed with its own
 * tasks and, when the window has a budget, its own costs; things for no day sit under "Whole window".
 */
export function WindowPage({ w, items, today, now, onToggle, onAddTask, onSave, onEdit, onClose }: {
  w: TimeWindow; items: PlanItem[]; today: string; now: string;
  onToggle: (id: string) => void; onAddTask: (text: string, day?: string) => void;
  onSave: (w: TimeWindow) => void; onEdit: () => void; onClose: () => void;
}) {
  const days = windowDays(w), first = days[0]!, last = days[days.length - 1]!;
  const plans = windowPlans(w, items), done = plans.filter((i) => statusOf(i) === "done").length;
  const pace = windowPace(w, items, now);
  const hasBudget = !!w.budget?.on;
  const busy = (d: string) => dayTasks(w, items, d).length > 0 || dayCosts(w, d).length > 0;
  const [all, setAll] = useState(days.length <= 62);
  // A long window lists 14 days from today (or from its first day) and every day that has something on it.
  const from14 = today < first ? first : today > last ? days[Math.max(0, days.length - 14)]! : today;
  const shown = all ? days : days.filter((d) => busy(d) || (d >= from14 && diffDays(d, from14) < 14));
  const [adding, setAdding] = useState<Adding>(null);
  const [text, setText] = useState("");
  const [amount, setAmount] = useState("");
  const [kind, setKind] = useState<CostKind>("other");
  const [err, setErr] = useState("");
  useEffect(() => { if (today >= first && today <= last) setTimeout(() => document.querySelector(`[data-day="${today}"]`)?.scrollIntoView({ block: "start" }), 80); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const open = (day: string, what: "task" | "cost") => { setAdding({ day, what }); setText(""); setAmount(""); setKind("other"); setErr(""); };
  const submit = () => {
    if (!adding) return;
    if (adding.what === "task") { if (!text.trim()) return; onAddTask(text.trim(), adding.day || undefined); setAdding(null); return; }
    const line = costLine(crypto.randomUUID(), new Date().toISOString(), text, amount, kind, adding.day || undefined);
    if (!line) { setErr(!text.trim() ? "Say what the cost is for." : "Type an amount above 0."); return; }
    onSave(addCost(w, line)); setAdding(null);
  };
  const when = today < first ? `in ${diffDays(first, today)} day${diffDays(first, today) === 1 ? "" : "s"}` : today > last ? "ended" : `day ${diffDays(today, first) + 1} of ${days.length}`;

  const adder = (day: string) => adding && adding.day === day ? (
    <form className="day-add" onSubmit={(e) => { e.preventDefault(); submit(); }} data-testid={adding.what === "task" ? "day-task-form" : "day-cost-form"}>
      <input data-autofocus autoFocus value={text} maxLength={adding.what === "task" ? 1200 : 120} onChange={(e) => setText(e.target.value)}
        placeholder={adding.what === "task" ? "Task, e.g. Race 10:00" : "What for, e.g. Hotel night"} aria-label={adding.what === "task" ? "Task" : "Cost for"} data-testid={adding.what === "task" ? "day-task-text" : "day-cost-text"} />
      {adding.what === "cost" && <div className="day-cost-row">
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount $" aria-label="Amount" data-testid="day-cost-amount" />
        <select value={kind} onChange={(e) => setKind(e.target.value as CostKind)} aria-label="Kind" data-testid="day-cost-kind">{COST_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select>
      </div>}
      {err && <span className="small warn-text" role="alert">{err}</span>}
      <div className="controls">
        <button type="submit" className="btn primary" data-testid="day-add-save">Add</button>
        <button type="button" className="btn ghost" onClick={() => setAdding(null)}>Done</button>
      </div>
    </form>
  ) : (
    <div className="day-actions">
      <button type="button" className="chip" data-testid="day-add-task" onClick={() => open(day, "task")}>+ Task</button>
      {hasBudget && <button type="button" className="chip" data-testid="day-add-cost" onClick={() => open(day, "cost")}>+ Cost</button>}
    </div>
  );
  const taskList = (list: PlanItem[]) => list.length > 0 && (
    <ul className="day-tasks">{list.map((i) => (
      <li key={i.id} className={statusOf(i) === "done" ? "done" : ""}>
        <label><input type="checkbox" checked={statusOf(i) === "done"} onChange={() => onToggle(i.id)} aria-label={`${i.text} done`} /><span className="ptext">{i.text}</span></label>
      </li>))}</ul>);
  const costList = (day?: string) => { const lines = dayCosts(w, day); return hasBudget && lines.length > 0 && (
    <ul className="day-costs">{lines.map((l) => (
      <li key={l.id} data-testid="day-cost"><span className="grow">{l.text} <span className="small muted">· {COST_KINDS.find((k) => k.id === l.kind)?.label}</span></span>
        <b>{usd(l.amount)}</b>
        <button type="button" className="btn ghost" aria-label={`Remove ${l.text}`} onClick={() => onSave(removeCost(w, l.id))}>✕</button></li>))}
    </ul>); };

  return (
    <Modal open onClose={onClose} title={w.title} className="window-page-dialog">
      <div className="window-page" data-testid="window-page">
        <div className="wp-head">
          <span className="small muted" data-testid="wp-range">{spanRange(w)} · {days.length} day{days.length === 1 ? "" : "s"} · {when}{w.where ? ` · ${w.where}` : ""}</span>
          <PacePill tone={pace.tone} label={pace.label} testid="wp-pace" />
        </div>
        <div className="wp-kpis">
          <div><b data-testid="wp-tasks">{done} / {plans.length}</b><span>tasks done</span></div>
          {hasBudget && <div><b data-testid="wp-budget">{usd(budgetTotal(w))}</b><span>budget</span></div>}
          <div><b>{days.length}</b><span>day{days.length === 1 ? "" : "s"}</span></div>
        </div>

        <ol className="wp-days">
          {shown.map((d) => { const t = dayTasks(w, items, d), dn = t.filter((i) => statusOf(i) === "done").length, c = costSum(dayCosts(w, d)); return (
            <li key={d} className={`wp-day${d === today ? " today" : ""}`} data-testid="window-day" data-day={d}>
              <div className="wp-day-head"><b>{longDay(d)}{d === today ? " · today" : ""}</b><span className="small muted">{t.length ? `${dn} / ${t.length}` : ""}{hasBudget && c ? `${t.length ? " · " : ""}${usd(c)}` : ""}</span></div>
              {taskList(t)}{costList(d)}{adder(d)}
            </li>); })}
        </ol>
        {!all && <button type="button" className="btn" data-testid="wp-all-days" onClick={() => setAll(true)}>Show all {days.length} days</button>}

        <section className="wp-day wp-whole" data-testid="window-whole">
          <div className="wp-day-head"><b>Whole window</b><span className="small muted">for no one day{hasBudget && costSum(dayCosts(w)) ? ` · ${usd(costSum(dayCosts(w)))}` : ""}</span></div>
          {taskList(wholeTasks(w, items))}{costList()}{adder("")}
        </section>

        <label className="wp-budget-on">
          <span><b>Has a budget</b><br /><span className="small muted">Costs on each day, added up for the window</span></span>
          <input type="checkbox" role="switch" checked={hasBudget} data-testid="wp-budget-on" onChange={(e) => onSave({ ...w, budget: { on: e.target.checked, lines: w.budget?.lines ?? [] } })} />
        </label>
        <div className="controls">
          <button type="button" className="btn" data-testid="wp-edit" onClick={onEdit}>Edit name, days or times</button>
          <button type="button" className="btn ghost" onClick={onClose}>Close</button>
        </div>
      </div>
    </Modal>
  );
}
