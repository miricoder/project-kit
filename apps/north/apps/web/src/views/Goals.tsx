import { pageScroller } from "../shell.ts";
import { useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import type { Workspace } from "@north/test-fixtures";
import {
  GOAL_COSTS, GOAL_DECISIONS, countsInForecast, decisionOf, goalDays, goalTotal, goalWhen, isGoalsFile, mergeGoals, moveGoal, needsDecision,
  newGoal, parseCsv, parseGoals, sortGoals, updateGoal, addDays, diffDays, goalTargets, nudges, DEFAULT_GOAL_ALERTS, DEFAULT_DECIDE_ALERTS,
  moneyGoals, isEffort, type Goal, type GoalCostKey, type GoalDecision, type GoalPriority, type GoalRow,
} from "@north/domain";
import { useStore } from "../store.tsx";
import { Modal } from "../components/ui.tsx";
import { runForecast, scenarios } from "../derive.ts";
import { usd, usd0 } from "../fmt.ts";
import { prettyDate } from "../time.ts";
import { AlertPicker, NotificationsCard, aheadCount, shareCalendar } from "../components/Alerts.tsx";
import { EffortGoals } from "../components/OnePercent.tsx";
import { schengenPresence } from "../components/SchengenPlaces.tsx";
import { goalSchengen, schengenKnown, type Presence, type Trip } from "@north/domain";
import { SCH_UNKNOWN } from "../components/BorderCount.tsx";

const uid = () => crypto.randomUUID();
const nowISO = () => new Date().toISOString();
type Filter = "all" | "decide" | "decided" | "booked" | "dropped";

export function ago(at: string, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - Date.parse(at)) / 60000));
  if (m < 1) return "just now"; if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24); return d === 1 ? "yesterday" : d < 30 ? `${d} days ago` : prettyDate(at.slice(0, 10), true);
}
const dates = (g: Goal) => !g.from ? "Date to be decided" : g.to && g.to !== g.from ? `${prettyDate(g.from, true)} – ${prettyDate(g.to, true)}` : prettyDate(g.from, true);

/**
 * Goals (owner request 2026-12-07): what is planned, what it costs, whether it is decided, and what
 * changed last. The owner arranges them by hand and switches each one in or out of the forecast.
 */
/** Slice 107: in Release 1, Money shows the goals with a cost (`part="money"`); effort goals are edited from Today's 1% sheet. */
export function Goals({ ws, today, part }: { ws: Workspace; today: string; part?: "money" }) {
  const { dispatch } = useStore();
  // Slice 92: effort goals (the 1% rule) live in the same list but are shown and saved by their own card.
  const goals = moneyGoals(ws.goals ?? []);
  const effort = (ws.goals ?? []).filter(isEffort);
  const [filter, setFilter] = useState<Filter>("all");
  const [by, setBy] = useState<"mine" | "date">("mine");
  const [editing, setEditing] = useState<{ id: string; isNew: boolean } | null>(null);
  const [importing, setImporting] = useState<{ name: string; rows: GoalRow[] } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const save = (next: Goal[]) => dispatch({ type: "patch", patch: { goals: [...next, ...effort] } });
  const patchGoal = (id: string, patch: Parameters<typeof updateGoal>[1]) => save(goals.map((g) => (g.id === id ? updateGoal(g, patch, nowISO()) : g)));

  // Income per day and the forecast effect of deciding "yes" to every open goal, from the same forecast as Today.
  const money = useMemo(() => {
    const base = scenarios(ws)[0]!.scenario;
    const f = runForecast(ws, today, 365, base, addDays(today, 1));
    const open = goals.filter((g) => (g.decision === "undecided" || g.decision === "waiting") && !g.inPlan && g.from);
    const withOpen = open.length ? runForecast({ ...ws, goals: goals.map((g) => (open.includes(g) ? { ...g, inPlan: true } : g)) }, today, 365, base, addDays(today, 1)) : f;
    return { incomePerDay: f.totals.incomePerDayMinor, openEffect: withOpen.totals.netMinor - f.totals.netMinor, open: open.length };
  }, [ws, goals, today]);

  const ordered = sortGoals(goals, by);
  const shown = ordered.filter((g) => filter === "all" ? true : filter === "decide" ? g.decision === "undecided" || g.decision === "waiting" : g.decision === filter);
  const decide = needsDecision(goals);
  const next = sortGoals(goals.filter((g) => g.decision !== "dropped" && g.from && (g.to ?? g.from) >= today), "date")[0];
  const inPlan = goals.filter(countsInForecast);
  const latest = goals.flatMap((g) => (g.history ?? []).map((h) => ({ ...h, goal: g }))).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
  const editGoal = editing ? goals.find((g) => g.id === editing.id) : undefined;

  const add = () => {
    const g = newGoal(uid(), "", nowISO(), 0);
    save([g, ...goals.map((x) => ({ ...x, order: x.order + 1 }))]);
    setEditing({ id: g.id, isNew: true });
  };

  return (
    <div className="grid goals" data-testid="view-goals">
      <section className="goals-hero" aria-labelledby="goals-h">
        <span className="kicker">Goals</span>
        {next ? (
          <div data-testid="goals-next">
            <h2 id="goals-h" className="goals-next-title">{next.name}</h2>
            <p className="goals-next-when"><strong>{goalWhen(next, today)}</strong> · {dates(next)}{next.place ? ` · ${next.place}` : ""}</p>
            <p><DecisionBadge d={next.decision} /> <span className="goals-big">{usd0(goalTotal(next))}</span></p>
          </div>
        ) : <h2 id="goals-h" className="goals-next-title">{goals.length ? "No upcoming goal with a date" : "Your goals"}</h2>}
        <div className="goals-stats">
          <div><span>Counted in forecast</span><b data-testid="goals-in-plan">{usd0(inPlan.reduce((s, g) => s + goalTotal(g), 0))}</b><small>{inPlan.length} goal{inPlan.length === 1 ? "" : "s"}</small></div>
          <div><span>Still to decide</span><b className="warn-t">{decide.length}</b><small>{usd0(decide.reduce((s, g) => s + goalTotal(g), 0))}</small></div>
          <div><span>Income per day</span><b>{usd(money.incomePerDay)}</b><small>forecast, next 12 months</small></div>
        </div>
        {money.open > 0 && <p className="small" data-testid="goals-what-if">If you said yes to the {money.open} open goal{money.open === 1 ? "" : "s"}, the 12-month forecast would change by <strong className={money.openEffect < 0 ? "neg" : "pos"}>{usd0(money.openEffect, true)}</strong>.</p>}
      </section>

      {part !== "money" && <EffortGoals ws={ws} today={today} />}

      <NotificationsCard compact />

      {decide.length > 0 && (
        <section className="card goals-decide" aria-labelledby="decide-h" data-testid="goals-decide">
          <h2 id="decide-h">Needs your decision</h2>
          <ul className="list">
            {decide.map((g) => {
              const left = g.decideBy ? diffDays(g.decideBy, today) : null;
              return (
                <li key={g.id} className="goals-decide-row">
                  <span className="grow"><strong>{g.name || "Untitled goal"}</strong> · {usd0(goalTotal(g))}<br />
                    <span className="small muted">{goalWhen(g, today)}{g.waitingFor ? ` · waiting for ${g.waitingFor}` : ""}</span>
                    {left !== null && <><br /><span className={`small ${left < 0 ? "error" : left <= 7 ? "warn-t" : "muted"}`}>{left < 0 ? `Decision overdue by ${-left} day${left === -1 ? "" : "s"}` : left === 0 ? "Decide today" : `Decide within ${left} day${left === 1 ? "" : "s"} (${prettyDate(g.decideBy!)})`}</span></>}</span>
                  <span className="controls">
                    <button type="button" className="btn primary" aria-label={`Going: ${g.name}`} onClick={() => patchGoal(g.id, { decision: "decided", inPlan: true })}>Going</button>
                    <button type="button" className="btn ghost" aria-label={`Not going: ${g.name}`} onClick={() => patchGoal(g.id, { decision: "dropped", inPlan: false })}>Not going</button>
                  </span>
                </li>);
            })}
          </ul>
        </section>)}

      <section className="card" aria-labelledby="list-h">
        <div className="controls" style={{ justifyContent: "space-between" }}>
          <h2 id="list-h" style={{ margin: 0 }}>All goals</h2>
          <span className="controls">
            <button type="button" className="btn primary" onClick={add}>Add goal</button>
            <button type="button" className="btn" data-testid="goals-to-calendar" onClick={async () => {
              const targets = goals.flatMap(goalTargets);
              setDone(null); setMsg(null);
              const m = await shareCalendar(targets, "north-goals");
              if (m) setDone(m);
            }}>All goals to Calendar · {aheadCount(goals.flatMap(goalTargets))} reminders</button>
            <label className="btn">Import goals file<input type="file" accept=".csv,text/csv" className="sr-only" aria-label="Import goals file" onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
              const text = await f.text();
              if (!isGoalsFile(parseCsv(text))) { setMsg("That file is not a goals file. Its first row must name the columns, including goal, decision and at least one cost (event, flight, hotel, living, other)."); return; }
              setMsg(null); setImporting({ name: f.name, rows: parseGoals(text) });
            }} /></label>
          </span>
        </div>
        {msg && <p role="alert" className="error small">{msg}</p>}
        {done && <p role="status" className="small" data-testid="goals-import-done">{done}</p>}
        <div className="plan-focus" role="group" aria-label="Show goals" style={{ marginTop: 10 }}>
          {([["all", `All (${goals.length})`], ["decide", "To decide"], ["decided", "Decided"], ["booked", "Booked"], ["dropped", "Dropped"]] as const).map(([k, l]) => (
            <button key={k} type="button" className="chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>))}
        </div>
        <div className="plan-focus" role="group" aria-label="Order" style={{ marginTop: 6 }}>
          <span className="small muted">Order</span>
          <button type="button" className="chip" aria-pressed={by === "mine"} onClick={() => setBy("mine")}>My order</button>
          <button type="button" className="chip" aria-pressed={by === "date"} onClick={() => setBy("date")}>By date</button>
          {by === "date" && <span className="small muted">Switch to My order to rearrange.</span>}
        </div>
        {goals.length === 0 && <p className="muted" style={{ marginTop: 12 }}>No goals yet. Add a race, a trip or anything you are saving for, with what it will cost and whether you have decided.</p>}
        <GoalList goals={shown} all={goals} today={today} trips={ws.trips} presence={schengenPresence(ws, today)} schKnown={schengenKnown(schengenPresence(ws, today), ws.borderCounts, today)} incomePerDay={money.incomePerDay} canMove={by === "mine" && filter === "all"}
          onOpen={(id) => setEditing({ id, isNew: false })} onMove={(id, to) => save(moveGoal(goals, id, to))}
          onToggle={(g) => patchGoal(g.id, { inPlan: !g.inPlan })} />
      </section>

      {latest.length > 0 && (
        <section className="card" aria-labelledby="latest-h" data-testid="goals-latest">
          <h2 id="latest-h">Latest changes</h2>
          <ul className="list">{latest.map((h, i) => (
            <li key={i}><span className="grow"><strong>{h.goal.name || "Untitled goal"}</strong>: {h.text}</span><span className="small muted">{ago(h.at)}</span></li>))}</ul>
        </section>)}

      {editGoal && editing && (
        <GoalSheet key={editGoal.id} goal={editGoal} isNew={editing.isNew} ws={ws}
          onClose={() => { if (editing.isNew && !editGoal.name.trim()) save(goals.filter((g) => g.id !== editGoal.id)); setEditing(null); }}
          onSave={(patch) => { save(goals.map((g) => (g.id === editGoal.id ? (editing.isNew ? { ...updateGoal(g, patch, nowISO()), history: [{ at: nowISO(), text: "Added" }] } : updateGoal(g, patch, nowISO())) : g))); setEditing(null); }}
          onDelete={() => { save(goals.filter((g) => g.id !== editGoal.id).map((g, i) => ({ ...g, order: i }))); setEditing(null); }} />)}

      {importing && (
        <Modal open onClose={() => setImporting(null)} title={`Import ${importing.name}`}>
          <p className="small muted">Goals with the same name (and start date) are updated, not added twice. Nothing changes until you approve.</p>
          <ul className="import-rows" data-testid="goals-import">
            {importing.rows.map((r) => (
              <li key={r.row} className={`import-row ${r.error ? "s-rejected" : "s-ready"}`} data-state={r.error ? "rejected" : "ready"}>
                <strong>Row {r.row}</strong> · {r.goal ? `${r.goal.name} · ${decisionOf(r.goal.decision).label} · ${usd0(goalTotal(r.goal))}${r.goal.from ? ` · ${prettyDate(r.goal.from, true)}` : ""}` : <span className="error">{r.error}</span>}
              </li>))}
          </ul>
          <div className="controls" style={{ marginTop: 10 }}>
            <button type="button" className="btn primary" disabled={!importing.rows.some((r) => r.goal)} onClick={() => {
              const m = mergeGoals(goals, importing.rows, uid, nowISO());
              save(m.goals); setImporting(null);
              setMsg(null);
              setDone(`Goals imported: ${m.added} added, ${m.updated} updated${importing.rows.some((r) => r.error) ? `, ${importing.rows.filter((r) => r.error).length} rows not imported` : ""}.`);
            }}>Approve import ({importing.rows.filter((r) => r.goal).length})</button>
            <button type="button" className="btn" onClick={() => setImporting(null)}>Cancel</button>
          </div>
        </Modal>)}
    </div>
  );
}

export function DecisionBadge({ d }: { d: GoalDecision }) {
  const x = decisionOf(d);
  return <span className="goal-badge" style={{ color: x.color, borderColor: x.color }} data-testid="goal-decision">{x.label}</span>;
}

function GoalList({ goals, all, today, incomePerDay, canMove, onOpen, onMove, onToggle, trips, presence, schKnown = true }: {
  goals: Goal[]; all: Goal[]; today: string; incomePerDay: number; canMove: boolean; trips: readonly Trip[]; presence: readonly Presence[]; schKnown?: boolean;
  onOpen: (id: string) => void; onMove: (id: string, to: number) => void; onToggle: (g: Goal) => void;
}) {
  const listRef = useRef<HTMLOListElement>(null);
  const drag = useRef<{ id: string; y0: number; from: number; target: number; y: number; scroll0: number; raf?: number } | null>(null);
  const [dragging, setDragging] = useState<{ id: string; dy: number; target: number } | null>(null);
  const indexIn = (id: string) => sortGoals(all).findIndex((g) => g.id === id);
  const targetAt = (y: number): number => {
    const items = [...(listRef.current?.querySelectorAll<HTMLElement>("[data-goal-id]") ?? [])].filter((el) => el.dataset.goalId !== drag.current?.id);
    let i = 0; for (const el of items) { const r = el.getBoundingClientRect(); if (y > r.top + r.height / 2) i++; }
    return i;
  };
  const down = (e: RPointerEvent<HTMLButtonElement>, id: string) => {
    if (!canMove) return;
    e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id, y0: e.clientY, from: indexIn(id), target: indexIn(id), y: e.clientY, scroll0: pageScroller().scrollTop };
    setDragging({ id, dy: 0, target: indexIn(id) });
    // Near the top or bottom of the screen the page scrolls, so a goal can travel the whole list.
    const tick = () => {
      const d = drag.current; if (!d) return;
      const edge = d.y < 90 ? -10 : d.y > window.innerHeight - 140 ? 10 : 0;
      if (edge) { pageScroller().scrollBy(0, edge); update(); }
      d.raf = requestAnimationFrame(tick);
    };
    drag.current.raf = requestAnimationFrame(tick);
  };
  const update = () => { const d = drag.current; if (!d) return; d.target = targetAt(d.y); setDragging({ id: d.id, dy: d.y - d.y0 + pageScroller().scrollTop - d.scroll0, target: d.target }); };
  const move = (e: RPointerEvent<HTMLButtonElement>) => { const d = drag.current; if (!d) return; d.y = e.clientY; update(); };
  const up = () => { const d = drag.current; drag.current = null; if (d?.raf) cancelAnimationFrame(d.raf); setDragging(null); if (d && d.target !== d.from) onMove(d.id, d.target); };

  return (
    <ol className="goal-list" ref={listRef} aria-label="Goals in your order">
      {goals.map((g) => {
        const total = goalTotal(g), days = goalDays(g), d = decisionOf(g.decision);
        const perDay = days ? Math.round(total / days) : null;
        const earned = days ? incomePerDay * days : null;
        const latest = g.history?.[0];
        const counted = countsInForecast(g);
        const pos = indexIn(g.id);
        // Slice 129: a trip goal in the Schengen area shows its days, counted with every other stay.
        const sch = g.decision === "dropped" || (g.to ?? g.from ?? today) < today ? null : goalSchengen(g, trips, presence);
        return (
          <li key={g.id} data-goal-id={g.id} data-testid="goal-card" data-name={g.name} className={`goal-card${dragging?.id === g.id ? " dragging" : ""}${g.decision === "dropped" ? " dropped" : ""}`}
            style={{ borderLeftColor: d.color, ...(dragging?.id === g.id ? { transform: `translateY(${dragging.dy}px)` } : {}) }}>
            <div className="goal-card-head">
              {canMove && <button type="button" className="goal-handle" aria-label={`Drag to reorder ${g.name}`} onPointerDown={(e) => down(e, g.id)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>⠿</button>}
              <DecisionBadge d={g.decision} />
              {g.priority && <span className="small muted">{g.priority} priority</span>}
              {!counted && <span className="goal-pill">{g.decision === "dropped" ? "Not counted" : !g.from ? "No date · not counted" : "Not in forecast"}</span>}
              <span className="goal-when">{goalWhen(g, today)}</span>
            </div>
            <button type="button" className="goal-body" onClick={() => onOpen(g.id)} aria-label={`Open ${g.name || "untitled goal"}`}>
              <span className="goal-title">{g.name || "Untitled goal"}</span>
              <span className="small muted">{dates(g)}{g.place ? ` · ${g.place}` : ""}{sch && <> · <span className={sch.ok ? undefined : "neg"} data-testid="goal-schengen">{sch.days} Schengen day{sch.days === 1 ? "" : "s"}, {!schKnown ? SCH_UNKNOWN : sch.ok ? `${sch.leftAfter} left` : `over 90 from ${prettyDate(sch.overOn!)}`}</span></>}{g.waitingFor && g.decision === "waiting" ? ` · waiting for ${g.waitingFor}` : ""}</span>
              <span className="goal-money"><b>{usd0(total)}</b>{perDay !== null && <span className="small"> · {usd0(perDay)}/day vs {usd0(incomePerDay)}/day income</span>}</span>
              {total > 0 && <span className="goal-bar" aria-hidden="true">{GOAL_COSTS.map((c) => (g.costs[c.id] ?? 0) > 0 && <i key={c.id} style={{ width: `${((g.costs[c.id] ?? 0) / total) * 100}%`, background: c.color }} />)}</span>}
              <span className="goal-lines small">{GOAL_COSTS.filter((c) => (g.costs[c.id] ?? 0) > 0).map((c) => <span key={c.id}><i style={{ background: c.color }} />{c.label} {usd0(g.costs[c.id]!)}</span>)}</span>
              {earned !== null && total > 0 && <span className="small">Income earned while away {usd0(earned)} · <strong className={earned - total >= 0 ? "pos" : "neg"}>{usd0(earned - total, true)}</strong></span>}
              {latest && <span className="small muted goal-latest">Latest: {latest.text} · {ago(latest.at)}</span>}
            </button>
            <div className="controls goal-actions">
              <label className="check small"><input type="checkbox" checked={g.inPlan} disabled={g.decision === "dropped" || !g.from} onChange={() => onToggle(g)} /> Count in forecast</label>
              {canMove && <>
                <button type="button" className="btn ghost" aria-label={`Move ${g.name} up`} disabled={pos === 0} onClick={() => onMove(g.id, pos - 1)}>↑</button>
                <button type="button" className="btn ghost" aria-label={`Move ${g.name} down`} disabled={pos === all.length - 1} onClick={() => onMove(g.id, pos + 1)}>↓</button>
                {pos > 0 && <button type="button" className="btn ghost" aria-label={`Move ${g.name} to the top`} onClick={() => onMove(g.id, 0)}>Top</button>}
              </>}
            </div>
          </li>);
      })}
    </ol>
  );
}

function GoalSheet({ goal, isNew, ws, onClose, onSave, onDelete }: {
  goal: Goal; isNew: boolean; ws: Workspace; onClose: () => void; onSave: (patch: Parameters<typeof updateGoal>[1]) => void; onDelete: () => void;
}) {
  const [name, setName] = useState(goal.name);
  const [place, setPlace] = useState(goal.place ?? "");
  const [from, setFrom] = useState(goal.from ?? ""), [to, setTo] = useState(goal.to ?? "");
  const [decision, setDecision] = useState<GoalDecision>(goal.decision);
  const [priority, setPriority] = useState<GoalPriority | "">(goal.priority ?? "");
  const [costs, setCosts] = useState<Record<GoalCostKey, string>>(() => Object.fromEntries(GOAL_COSTS.map((c) => [c.id, goal.costs[c.id] ? String(goal.costs[c.id]! / 100) : ""])) as Record<GoalCostKey, string>);
  const [inPlan, setInPlan] = useState(goal.inPlan);
  const [touchedPlan, setTouchedPlan] = useState(!isNew);
  const [decideBy, setDecideBy] = useState(goal.decideBy ?? ""), [waitingFor, setWaitingFor] = useState(goal.waitingFor ?? "");
  const [tripId, setTripId] = useState(goal.tripId ?? "");
  const [notes, setNotes] = useState(goal.notes ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [alerts, setAlerts] = useState<number[]>(goal.alerts ?? [...DEFAULT_GOAL_ALERTS]);
  const [decideAlerts, setDecideAlerts] = useState<number[]>(goal.decideAlerts ?? [...DEFAULT_DECIDE_ALERTS]);
  const [calMsg, setCalMsg] = useState<string | null>(null);
  const bad = GOAL_COSTS.filter((c) => costs[c.id] && !/^\d+(\.\d{1,2})?$/.test(costs[c.id].replace(/,/g, "")));
  const total = GOAL_COSTS.reduce((s, c) => s + (bad.includes(c) ? 0 : Math.round(Number((costs[c.id] || "0").replace(/,/g, "")) * 100)), 0);
  const err = !name.trim() ? "Give the goal a name." : bad.length ? `${bad.map((c) => c.label).join(", ")}: enter an amount like 250 or 250.50.` : to && !from ? "Add a start date, or clear the end date." : from && to && to < from ? "The end date is before the start date." : null;
  const pickDecision = (d: GoalDecision) => { setDecision(d); if (!touchedPlan) setInPlan(d === "booked" || d === "decided"); if (d === "dropped") setInPlan(false); };
  return (
    <Modal open onClose={onClose} title={isNew ? "New goal" : "Goal"}>
      <form className="grid" style={{ gap: 10 }} onSubmit={(e) => {
        e.preventDefault(); if (err) return;
        onSave({ name: name.trim(), place: place.trim() || undefined, from: from || undefined, to: to || undefined, decision, priority: priority || undefined,
          costs: Object.fromEntries(GOAL_COSTS.map((c) => [c.id, Math.round(Number((costs[c.id] || "0").replace(/,/g, "")) * 100) || undefined])) as Goal["costs"],
          inPlan: decision === "dropped" ? false : inPlan, decideBy: decideBy || undefined, waitingFor: decision === "waiting" ? waitingFor.trim() || undefined : undefined,
          tripId: tripId || undefined, notes: notes.trim() || undefined, alerts, decideAlerts });
      }}>
        <label className="field">Name<input data-autofocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="e.g. Spring race weekend" /></label>
        <label className="field">Place<input value={place} onChange={(e) => setPlace(e.target.value)} maxLength={80} /></label>
        <div className="grid g2" style={{ gap: 10 }}>
          <label className="field">From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="field">To<input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
        <fieldset className="plan-prio"><legend className="small muted">Have you decided?</legend>
          {GOAL_DECISIONS.map((d) => <label key={d.id} className="check"><input type="radio" name="goal-decision" checked={decision === d.id} onChange={() => pickDecision(d.id)} /> <span><strong style={{ color: d.color }}>{d.label}</strong> <span className="small muted">{d.hint}</span></span></label>)}
        </fieldset>
        {decision === "waiting" && <label className="field">Waiting for<input value={waitingFor} onChange={(e) => setWaitingFor(e.target.value)} maxLength={80} placeholder="e.g. tickets to go on sale" /></label>}
        {(decision === "waiting" || decision === "undecided") && <label className="field">Decide by<input type="date" value={decideBy} onChange={(e) => setDecideBy(e.target.value)} /></label>}
        <fieldset className="plan-prio"><legend className="small muted">Priority</legend>
          {(["", "high", "medium", "low"] as const).map((p) => <label key={p || "none"} className="check"><input type="radio" name="goal-prio" checked={priority === p} onChange={() => setPriority(p)} /> {p || "None"}</label>)}
        </fieldset>
        <fieldset className="grid g2" style={{ gap: 10, border: 0, padding: 0, margin: 0 }}><legend className="small muted">What it will cost (USD)</legend>
          {GOAL_COSTS.map((c) => <label key={c.id} className="field">{c.label}<input inputMode="decimal" value={costs[c.id]} onChange={(e) => setCosts({ ...costs, [c.id]: e.target.value })} placeholder="0" /></label>)}
        </fieldset>
        <p className="small"><strong>Total {usd(total)}</strong>{goalDays({ from, to }) ? ` · ${usd0(Math.round(total / goalDays({ from, to })!))}/day over ${goalDays({ from, to })} days` : ""}</p>
        <label className="check"><input type="checkbox" checked={decision !== "dropped" && inPlan} disabled={decision === "dropped"} onChange={(e) => { setInPlan(e.target.checked); setTouchedPlan(true); }} /> Count in my forecast{!from ? " (needs a start date)" : ""}</label>
        <p className="small muted">Counted costs are taken on the start date. With a "living while away" cost, daily living at home is not counted on those days.</p>
        {ws.trips.length > 0 && <label className="field">Linked trip (optional)<select value={tripId} onChange={(e) => setTripId(e.target.value)}>
          <option value="">None</option>{ws.trips.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
          <span className="small muted">If the trip already prices its flights or stays, those lines are not counted twice.</span></label>}
        <label className="field">Notes<textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} /></label>
        {(() => {
          const draft: Goal = { ...goal, name: name.trim() || "Goal", place: place.trim() || undefined, from: from || undefined, to: to || undefined, decision,
            decideBy: decideBy || undefined, waitingFor: decision === "waiting" ? waitingFor.trim() || undefined : undefined, alerts, decideAlerts,
            costs: Object.fromEntries(GOAL_COSTS.map((c) => [c.id, bad.includes(c) ? 0 : Math.round(Number((costs[c.id] || "0").replace(/,/g, "")) * 100) || undefined])) as Goal["costs"] };
          const targets = goalTargets(draft);
          const start = targets.find((t) => t.kind === "goal") ?? null, dec = targets.find((t) => t.kind === "decide") ?? null;
          const count = targets.flatMap(nudges).length;
          return (<section className="goal-reminders" aria-label="Reminders">
            <AlertPicker value={alerts} onChange={setAlerts} target={start} label="Remind me before it starts" testid="goal-alerts" />
            {(decision === "waiting" || decision === "undecided") && <AlertPicker value={decideAlerts} onChange={setDecideAlerts} target={dec} label="Remind me before I must decide" testid="goal-decide-alerts" />}
            <button type="button" className="btn" disabled={!count || decision === "dropped"} data-testid="goal-to-calendar" onClick={async () => setCalMsg(await shareCalendar(targets, draft.name))}>
              Add to Calendar · {count} alert{count === 1 ? "" : "s"}</button>
            {calMsg && <p className="small muted" role="status">{calMsg}</p>}
          </section>);
        })()}
        {err && <p className="small error" role="alert">{err}</p>}
        {/* Above the sticky actions, so the bar cannot cover it on a phone (slice 43 audit). */}
        {!isNew && (goal.history?.length ?? 0) > 0 && <details><summary className="small">History ({goal.history!.length})</summary>
          <ul className="small" data-testid="goal-history">{goal.history!.map((h, i) => <li key={i}>{h.text} · <span className="muted">{ago(h.at)}</span></li>)}</ul></details>}
        <div className="controls import-edit-actions">
          <button className="btn primary" type="submit" disabled={!!err}>Save goal</button>
          <button className="btn" type="button" onClick={onClose}>Cancel</button>
          {!isNew && (!confirmDelete ? <button className="btn ghost danger" type="button" onClick={() => setConfirmDelete(true)}>Delete</button>
            : <button className="btn danger" type="button" onClick={onDelete}>Delete “{goal.name}” for good</button>)}
        </div>
      </form>
    </Modal>
  );
}
