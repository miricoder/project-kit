import { Tip } from "../components/Tip.tsx";
import { costsBetween, spanLastDay as lastDayOf } from "@north/domain";
import { usd as fmtMinor } from "../fmt.ts";
import { Measures } from "../components/Measures.tsx";
import { ActionsQuick, actionsLabel } from "../components/ActionItems.tsx";
import { useEffect, useState } from "react";
import {
  COST_KINDS, withPurchases, withReceipt, addCost, approveBudget, budgetRows, budgetChecks, unapproveBudget, budgetTotal, costLine, costSum, dayCosts, dayTasks, diffDays, removeCost, replaceCost, statusOf, usd, wholeTasks, windowDays, windowPace, windowPlans, windowSchengen, windowVelocity, measuresOfWindow, type Presence, type Zone,
  type CostKind, type CostLine, type PlanItem, type TimeWindow,
} from "@north/domain";
import { Modal } from "../components/ui.tsx";
import { AskClaude } from "./AskClaude.tsx";
import { PacePill } from "./Focus.tsx";
import { spanRange } from "./SpanBanner.tsx";

const longDay = (d: string) => new Date(`${d}T12:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
type Adding = { day: string; what: "task" | "cost" } | null;   // day "" = the whole window
type Editing = { what: "task" | "cost"; id: string } | null;

/**
 * Slice 66: a window over several days, opened as one page. Every day it covers is listed with its own
 * tasks and, when the window has a budget, its own costs; things for no day sit under "Whole window".
 */
export function WindowPage({ w, items, today, now, onEmail, onToggle, onAddTask, onUpdateTask, onDeleteTask, onDeleteWindow, onUpload, stays, stayName, onSave, onEdit, onClose }: {
  w: TimeWindow; items: PlanItem[]; today: string; now: string;
  /** Slice 84: Email this window. */
  onEmail?: () => void;
  onToggle: (id: string) => void; onAddTask: (text: string, day?: string) => void;
  /** Slice 68: change a task's words or day (undefined = the whole window), or drop it. */
  onUpdateTask: (id: string, text: string, day?: string) => void; onDeleteTask: (id: string) => void;
  /** Delete the whole window with its tasks and costs. */
  onDeleteWindow: () => void;
  /** Slice 71: upload what was spent (a bank CSV or the NORTH template). */
  onUpload?: () => void;
  /** Slice 74: every stay NORTH knows (trips, presence, windows) and a name for each source. */
  stays?: Presence[]; stayName?: (source: string) => string;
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
  const [editing, setEditing] = useState<Editing>(null);
  const [day, setDay] = useState("");
  const [sure, setSure] = useState(false);
  const [paid, setPaid] = useState(false);
  const [tab, setTab] = useState<"days" | "budget" | "velocity" | "schengen">("days");
  const [asking, setAsking] = useState(false);   // slice 72
  const [showActions, setShowActions] = useState(false);   // slice 77
  useEffect(() => { if (today >= first && today <= last) setTimeout(() => document.querySelector(`[data-day="${today}"]`)?.scrollIntoView({ block: "start" }), 80); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const open = (d: string, what: "task" | "cost") => { setEditing(null); setAdding({ day: d, what }); setText(""); setAmount(""); setKind("other"); setErr(""); setPaid(false); setDay(d); };
  // Slice 68: tap a task or a cost to change it, move it to another day or delete it.
  const edit = (what: "task" | "cost", id: string) => {
    setAdding(null); setErr("");
    if (what === "task") { const i = items.find((x) => x.id === id); if (!i) return; setText(i.text); setDay(i.due && days.includes(i.due) ? i.due : ""); }
    else { const l = w.budget?.lines.find((x) => x.id === id); if (!l) return; setText(l.text); setAmount(String(l.amount)); setKind(l.kind); setDay(l.day ?? ""); setPaid(l.source === "spent"); }
    setEditing({ what, id });
  };
  const saveEdit = () => {
    if (!editing) return;
    if (editing.what === "task") { if (!text.trim()) { setErr("Say what the task is."); return; } onUpdateTask(editing.id, text.trim(), day || undefined); setEditing(null); return; }
    const old = w.budget?.lines.find((x) => x.id === editing.id);
    const line = costLine(editing.id, old?.at ?? new Date().toISOString(), text, amount, kind, day || undefined);
    if (!line) { setErr(!text.trim() ? "Say what the cost is for." : "Type an amount above 0."); return; }
    const source = paid ? "spent" as const : old?.source === "estimate" ? "estimate" as const : "you" as const;
    onSave(replaceCost(w, { ...line, source, ...(old?.note ? { note: old.note } : {}) })); setEditing(null);
  };
  const editor = (what: "task" | "cost", name: string) => (
    <form className="day-add day-edit" data-testid={what === "task" ? "task-edit" : "cost-edit"} onSubmit={(e) => { e.preventDefault(); saveEdit(); }}>
      <input data-autofocus autoFocus value={text} maxLength={what === "task" ? 1200 : 120} onChange={(e) => setText(e.target.value)} aria-label={what === "task" ? "Task" : "Cost for"} data-testid="edit-text" />
      {what === "cost" && <div className="day-cost-row">
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount $" aria-label="Amount" data-testid="edit-amount" />
        <select value={kind} onChange={(e) => setKind(e.target.value as CostKind)} aria-label="Kind" data-testid="edit-kind">{COST_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select>
      </div>}
      {what === "cost" && <label className="check small"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} data-testid="edit-paid" /> Already paid (counts as spent)</label>}
      <select value={day} onChange={(e) => setDay(e.target.value)} aria-label="Day" data-testid="edit-day">
        <option value="">Whole window</option>{days.map((d) => <option key={d} value={d}>{longDay(d)}</option>)}
      </select>
      {err && <span className="small warn-text" role="alert">{err}</span>}
      <div className="controls">
        <button type="submit" className="btn primary" data-testid="edit-save">Save</button>
        <button type="button" className="btn danger" data-testid="edit-delete" aria-label={`Delete ${name}`}
          onClick={() => { if (what === "task") onDeleteTask(editing!.id); else onSave(removeCost(w, editing!.id)); setEditing(null); }}>Delete</button>
        <button type="button" className="btn ghost" onClick={() => setEditing(null)}>Cancel</button>
      </div>
    </form>);
  const submit = () => {
    if (!adding) return;
    if (adding.what === "task") { if (!text.trim()) return; onAddTask(text.trim(), adding.day || undefined); setAdding(null); return; }
    const on = tab === "budget" ? day : adding.day;
    const line = costLine(crypto.randomUUID(), new Date().toISOString(), text, amount, kind, on || undefined, paid ? "spent" : "you");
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
      {adding.what === "cost" && tab === "budget" && <select value={day} onChange={(e) => setDay(e.target.value)} aria-label="Day" data-testid="day-cost-day">
        <option value="">Whole window</option>{days.map((d) => <option key={d} value={d}>{longDay(d)}</option>)}</select>}
      {adding.what === "cost" && <label className="check small"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} data-testid="day-cost-paid" /> Already paid (counts as spent)</label>}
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
      <li key={i.id} className={statusOf(i) === "done" ? "done" : ""} data-testid="day-task">
        {editing?.what === "task" && editing.id === i.id ? editor("task", i.text) : <>
          <input type="checkbox" checked={statusOf(i) === "done"} onChange={() => onToggle(i.id)} aria-label={`${i.text} done`} />
          <button type="button" className="day-item-btn ptext" aria-label={`Edit ${i.text}`} onClick={() => edit("task", i.id)}>{i.text}</button></>}
      </li>))}</ul>);
  const costList = (day?: string) => lineList(dayCosts(w, day));
  const lineList = (lines: CostLine[]) => { return hasBudget && lines.length > 0 && (
    <ul className="day-costs">{lines.map((l) => (
      <li key={l.id} data-testid="day-cost">{editing?.what === "cost" && editing.id === l.id ? editor("cost", l.text) : <>
        <button type="button" className="day-item-btn grow" aria-label={`Edit ${l.text}`} onClick={() => edit("cost", l.id)}>{l.text} <span className="small muted">· {COST_KINDS.find((k) => k.id === l.kind)?.label}{l.source === "spent" ? " · paid" : l.source === "estimate" ? " · estimate" : ""}{l.note ? ` · ${l.note}` : ""}</span></button>
        <b className={l.source === "estimate" ? "est" : l.source === "spent" ? "paid" : ""}>{usd(l.amount)}</b>
        <button type="button" className="btn ghost" aria-label={`Remove ${l.text}`} onClick={() => onSave(removeCost(w, l.id))}>✕</button></>}</li>))}
    </ul>); };

  // Slice 74: Schengen days — from "where" and the other stays, with the 90-in-180 rule.
  const schengenTab = () => {
    const s = windowSchengen(w, stays ?? []);
    const md = (d: string) => new Date(`${d}T12:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const zoneText = s.zone === "schengen" ? "in Schengen" : s.zone === "non-schengen" ? "outside Schengen" : "not sure";
    return (
      <section className="wp-schengen" data-testid="schengen-tab">
        <label className="field">{w.where?.trim() ? `${w.where.trim()} is` : "This window is"}
          <select value={w.zone ?? s.zone} data-testid="sch-zone" onChange={(e) => onSave({ ...w, zone: e.target.value as Zone })}>
            <option value="schengen">In Schengen</option><option value="non-schengen">Outside Schengen</option><option value="unknown">Not sure</option></select></label>
        {!w.where?.trim() && !w.zone && <p className="small muted">Add where it is (Edit) or choose above, so NORTH can count it.</p>}
        <div className="wp-kpis sch-kpis">
          <div><b data-testid="sch-free">{s.freeOnFirst}</b><span>of 90 days free on {md(s.first)}</span></div>
          <div><b data-testid="sch-uses">{s.uses}</b><span>this window uses{s.zone === "non-schengen" ? " (outside)" : ""}</span></div>
          <div><b data-testid="sch-left">{s.leftAfter}</b><span>left on {md(s.last)}</span></div>
        </div>
        {s.overOn ? <p className="callout warn small" role="alert" data-testid="sch-over">Over 90 days on {md(s.overOn)}. Shorten it or move it later.</p>
          : s.zone === "unknown" ? <p className="small warn-text" data-testid="sch-unknown">Not counted until you say whether it is in Schengen ({zoneText}).</p> : null}
        <h3 className="small muted" style={{ margin: 0 }}>Schengen stays in the 180 days up to {md(s.last)}</h3>
        {s.around.length === 0 ? <p className="small muted">None.</p> : <ul className="day-costs">{s.around.map((a, i) => (
          <li key={i} data-testid="sch-stay"><span className="grow">{a.source ? stayName?.(a.source) ?? "Stay" : "Stay"} <span className="small muted">· {md(a.from)} – {md(a.to)}</span></span><b>{a.days} d</b></li>))}</ul>}
        <p className="small muted">{s.disclaimer}</p>
      </section>);
  };

  // Slice 73: velocity — the plan (dashed) against what is done or spent (solid), day by day.
  const velocityTab = () => {
    const v = windowVelocity(w, items, today);
    const wd = (d: string) => new Date(`${d}T12:00`).toLocaleDateString("en-US", { weekday: "short" });
    const tone = v.status === "behind" ? "warn" : v.status === "ahead" || v.status === "on track" ? "ok" : "";
    return (
      <section className="wp-velocity" data-testid="velocity-tab">
        {(() => { const s = measuresOfWindow(v); return <Measures here="velocity" velocity={s.velocity} currency={s.currency} velocityScope="This window" currencyScope="This window's plans" />; })()}
        <p className={`velocity-advice ${tone}`} data-testid="velocity-advice"><b>{v.status[0]!.toUpperCase() + v.status.slice(1)}.</b> {v.advice}</p>
        <figure className="vel-chart" data-testid="velocity-tasks">
          <figcaption><b>Tasks {v.tasks.doneNow} of {v.tasks.total}</b><span className="small muted"> · plan by today {v.tasks.planNow}</span></figcaption>
          <Spark plan={v.tasks.plan} actual={v.tasks.done} at={v.at} />
        </figure>
        {hasBudget && <figure className="vel-chart" data-testid="velocity-money">
          <figcaption><b>Money {usd(v.money.spentNow)} of {usd(v.money.total)}</b><span className="small muted"> · plan by today {usd(v.money.planNow)}</span></figcaption>
          <Spark plan={v.money.plan} actual={v.money.spent} at={v.at} />
        </figure>}
        {v.days.length <= 14 && <div className="vel-days" aria-hidden="true">{v.days.map((d) => <span key={d} className={d === today ? "on" : ""}>{wd(d)}</span>)}</div>}
        <p className="small muted">Dashed: the plan (each task by its day, each cost on its day). Solid: done and spent up to today.</p>
      </section>);
  };

  // Slice 70: the Budget tab — plan, spent and left by kind; estimates stay yellow until approved.
  const budgetTab = () => {
    const { rows, total, estimates } = budgetRows(w), approved = w.budget?.approvedAt;
    const all = w.budget?.lines ?? [], checks = budgetChecks(w);
    return (
      <section className="wp-budget-tab" data-testid="budget-tab">
        <p className="qh-row"><Tip id="ai-which" label="Which help to use?"><b>Ask Claude</b> finds prices online. The <b>📱 on-phone assistant</b> sorts costs you upload, or a reply you paste, offline on this phone. <b>Check these</b> is NORTH's own rules on what you have saved; no AI.</Tip></p>
        {rows.length === 0 && <div className="wp-empty"><b>How do you want to set the budget?</b>
          <span className="small muted">Type costs yourself, ask Claude to look up prices, or upload what you have spent. Mix them as you like; nothing counts in your Forecast until you approve.</span></div>}
        {rows.length > 0 && <table className="budget-table" data-testid="budget-table">
          <thead><tr><th>Line</th><th>Plan</th><th>Spent</th><th>Left</th></tr></thead>
          <tbody>{rows.map((x) => <tr key={x.kind} data-testid="budget-row" data-kind={x.kind}>
            <td>{x.label}</td><td className={x.estimate && !approved ? "est" : ""}>{usd(x.plan)}</td><td>{x.spent ? usd(x.spent) : "–"}</td><td>{usd(x.left)}</td></tr>)}</tbody>
          <tfoot><tr data-testid="budget-total"><td>Total</td><td>{usd(total.plan)}</td><td>{usd(total.spent)}</td><td>{usd(total.left)}</td></tr></tfoot>
        </table>}
        {checks.length > 0 && <div className="callout warn small budget-checks" data-testid="budget-checks"><b>Check these</b> <span className="muted">· computed by NORTH</span>
          <ul>{checks.map((c, i) => <li key={i} data-testid="budget-check" data-kind={c.kind}>{c.text}</li>)}</ul></div>}
        {estimates > 0 && !approved && <p className="small est-text">{estimates} estimate{estimates === 1 ? "" : "s"} in yellow until you approve.</p>}
        {lineList(all)}
        {adding?.what === "cost" ? adder(adding.day) : <div className="budget-ways">
          <button type="button" className="btn" data-testid="budget-add" onClick={() => open("", "cost")}>✍️ Add a cost</button>
          {onUpload && <button type="button" className="btn" data-testid="budget-upload" onClick={onUpload}>⬆ Upload what you spent</button>}
          <button type="button" className="btn" data-testid="budget-claude" onClick={() => setAsking(true)}>🔎 Ask Claude for prices</button></div>}
        {asking && <AskClaude w={w} onClose={() => setAsking(false)} onSave={(nw) => { onSave(nw); setAsking(false); }} />}
        {approved ? <div className="wp-approved" data-testid="budget-approved">
            <span><b>Approved {new Date(approved).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</b><br />
              <span className="small muted">{usd(total.left)} left to pay is in your Forecast. New costs and payments update it.</span></span>
            <button type="button" className="btn ghost" data-testid="budget-unapprove" onClick={() => onSave(unapproveBudget(w))}>Undo</button></div>
          : <button type="button" className="btn primary" data-testid="budget-approve" disabled={rows.length === 0} onClick={() => onSave(approveBudget(w, new Date().toISOString()))}>
            Approve · add {usd(total.left)} to Forecast</button>}
      </section>);
  };

  return (
    <Modal open onClose={onClose} title={w.title} className="window-page-dialog">
      <div className="window-page" data-testid="window-page">
        <div className="wp-head">
          <span className="small muted" data-testid="wp-range">{spanRange(w)} · {days.length} day{days.length === 1 ? "" : "s"} · {when}{w.where ? ` · ${w.where}` : ""}</span>
          <PacePill tone={pace.tone} label={pace.label} testid="wp-pace" />
          {onEmail && <button type="button" className="btn ghost" data-testid="wp-email" onClick={onEmail}>✉ Email this window</button>}
        </div>
        <div className="wp-kpis">
          <div><b data-testid="wp-tasks">{done} / {plans.length}</b><span>tasks done</span></div>
          {hasBudget && <div><b data-testid="wp-budget">{usd(budgetTotal(w))}</b><span>budget</span></div>}
          {(() => { const m = costsBetween(items, w.start.slice(0, 10), lastDayOf(w)); return m.count ? <div><b data-testid="wp-plan-costs">{fmtMinor(m.total)}</b><span>{m.spent && m.planned ? `on plans · ${fmtMinor(m.spent)} spent` : m.spent ? "spent on plans" : "planned on plans"}</span></div> : null; })()}
          <div><b>{days.length}</b><span>day{days.length === 1 ? "" : "s"}</span></div>
        </div>
        <button type="button" className="chip actions-chip wp-actions" data-testid="wp-actions" onClick={() => setShowActions(true)} aria-label={`Action items for ${w.title}`}>
          {w.actions?.length ? `${actionsLabel(w.actions, !!w.storeRun)} ${w.storeRun ? "to buy" : "action items open"}` : w.storeRun ? "🛒 Add things to buy" : "📝 Add action items"}</button>
        {showActions && <ActionsQuick title={w.title} sub="Window" list={w.actions ?? []} onClose={() => setShowActions(false)}
          storeRun={!!w.storeRun} onStoreRun={(on) => onSave(withPurchases(w, w.actions ?? [], on, new Date().toISOString()))}
          onChange={(next) => onSave(withPurchases(w, next, !!w.storeRun, new Date().toISOString()))}
          receipts={w.receipts ?? []} onReceipt={(r) => onSave(withReceipt(w, r, new Date().toISOString()))} />}

        {<div className="wp-tabs" role="tablist" aria-label="Window">
          {(hasBudget ? ["days", "budget", "schengen", "velocity"] as const : ["days", "schengen", "velocity"] as const).map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} className={`chip${tab === t ? " on" : ""}`} data-testid={`wp-tab-${t}`}
            onClick={() => { setTab(t); setAdding(null); setEditing(null); }}>{t === "days" ? "Days" : t === "budget" ? "Budget" : t === "schengen" ? "Schengen" : "Velocity"}</button>)}
        </div>}
        {tab === "schengen" ? schengenTab() : tab === "velocity" ? velocityTab() : tab === "budget" && hasBudget ? budgetTab() : <>
        <p className="small muted wp-hint">Tap a task or a cost to change it, move it to another day or delete it.</p>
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
        </>}

        <label className="wp-budget-on">
          <span><b>Has a budget</b><br /><span className="small muted">Costs on each day, added up for the window</span></span>
          <input type="checkbox" role="switch" checked={hasBudget} data-testid="wp-budget-on" onChange={(e) => onSave({ ...w, budget: { on: e.target.checked, lines: w.budget?.lines ?? [] } })} />
        </label>
        <div className="controls">
          <button type="button" className="btn" data-testid="wp-edit" onClick={onEdit}>Edit name, days or times</button>
          <button type="button" className="btn ghost" onClick={onClose}>Close</button>
        </div>
        {!sure ? <button type="button" className="btn ghost danger wp-delete" data-testid="wp-delete" onClick={() => setSure(true)}>Delete window</button>
          : <div className="wp-sure" role="alertdialog" aria-label="Delete window?">
            <span className="small">Delete “{w.title}” with its {plans.length} task{plans.length === 1 ? "" : "s"}{hasBudget ? ` and ${usd(budgetTotal(w))} of costs` : ""}?</span>
            <div className="controls">
              <button type="button" className="btn danger" data-testid="wp-delete-yes" onClick={onDeleteWindow}>Delete</button>
              <button type="button" className="btn ghost" onClick={() => setSure(false)}>Keep</button>
            </div></div>}
      </div>
    </Modal>
  );
}

/** Slice 73: a small line chart — the plan dashed, what happened solid, today marked. */
function Spark({ plan, actual, at }: { plan: number[]; actual: Array<number | null>; at: number }) {
  const W = 300, H = 90, n = plan.length, max = Math.max(1, ...plan, ...actual.map((x) => x ?? 0));
  const x = (k: number) => (n === 1 ? W / 2 : (k / (n - 1)) * (W - 8) + 4), y = (v: number) => H - 6 - (v / max) * (H - 14);
  const pts = (vals: Array<number | null>) => vals.flatMap((v, k) => (v === null ? [] : [`${x(k).toFixed(1)},${y(v).toFixed(1)}`])).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="spark" role="img" aria-label={`Plan ${plan.at(-1) ?? 0}, so far ${[...actual].reverse().find((v) => v !== null) ?? 0}`}>
      <line x1="0" x2={W} y1={H - 6} y2={H - 6} className="spark-base" />
      {at >= 0 && at < n && <line x1={x(at)} x2={x(at)} y1="4" y2={H - 6} className="spark-today" />}
      <polyline points={pts(plan)} className="spark-plan" />
      {actual.some((v) => v !== null) && <polyline points={pts(actual)} className="spark-actual" />}
      {(() => { let k = actual.length - 1; while (k >= 0 && actual[k] === null) k--; return k >= 0 ? <circle cx={x(k)} cy={y(actual[k]!)} r="4.5" className="spark-dot" /> : null; })()}
    </svg>
  );
}
