import { useEffect, useMemo, useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import {
  CATEGORIES, STYLES, MIN_SLEEP_H, addDays, applyPlan, assignToWindow, briefFor, budgetOf, buildDay, categoryOf, closeWindow, compare, credit,
  currentWindow, defaultRoutine, impliedOutcome, localStamp, minutesBetween, parsePlan, stamps, stats, statusOf, unclosed, windowMinutes,
  windowScore, windowTarget, windowsOn, withStatus,
  type AlertTarget, type CarryTo, type Criterion, type DayBudget, type MustHave, type Outcome, type PlanImport, type PlanItem, type PlanStyle,
  type Routine, type TimeWindow, type WindowCategory,
} from "@north/domain";
import { useStore } from "../store.tsx";
import { Modal } from "../components/ui.tsx";
import { AlertPicker, shareCalendar } from "../components/Alerts.tsx";
import { prettyDate } from "../time.ts";
import { dismissProposal, fetchProposals } from "../cloud.ts";
import type { Proposal } from "@north/domain";

const uid = () => crypto.randomUUID();
const nowISO = () => new Date().toISOString();
const pct = (x: number | null) => (x === null ? "—" : `${Math.round(x * 100)}%`);
const hrs = (min: number) => `${Math.round((min / 60) * 10) / 10} h`;
const time = (stamp: string) => stamp.slice(11, 16);
const left = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}` : `${min} min`);
const DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

/** Ticks every 20 s so the live window, countdown and "ended" banner stay current. */
function useNow(): string {
  const [now, setNow] = useState(() => localStamp(new Date()));
  useEffect(() => { const t = setInterval(() => setNow(localStamp(new Date())), 20_000); return () => clearInterval(t); }, []);
  return now;
}

/**
 * Windows mode (slice 32, ADR-0019): the day as time windows around the owner's must-haves, each
 * with success criteria and plans, alerts before it closes, a close-out that decides where every
 * unfinished plan goes, analysis against 85%, planning styles, a what-if, and Claude round trips.
 */
export function WindowsView({ ws, today }: { ws: Workspace; today: string }) {
  const { dispatch } = useStore();
  const now = useNow();
  const routine: Routine = ws.routines?.[0] ?? defaultRoutine();
  const windows = ws.windows ?? [];
  const items = ws.planItems ?? [];
  const [date, setDate] = useState(today);
  const [open, setOpen] = useState<{ id: string; isNew?: boolean } | null>(null);
  const [closing, setClosing] = useState<string | null>(null);
  const [editRoutine, setEditRoutine] = useState(false);
  const [tab, setTab] = useState<"did" | "style" | "claude">("did");
  const [msg, setMsg] = useState<string | null>(null);
  const day = windowsOn(windows, date);
  const live = currentWindow(windows, now);
  const ended = unclosed(windows, now).filter((w) => w.date >= addDays(today, -2));
  const dayStats = stats(windows, items, date, date);
  const growthMin = day.filter((w) => w.category === "growth" || w.category === "self").reduce((s, w) => s + windowMinutes(w), 0);
  const save = (patch: { windows?: TimeWindow[]; items?: PlanItem[]; routine?: Routine }) =>
    dispatch({ type: "patch", patch: { ...(patch.windows ? { windows: patch.windows } : {}), ...(patch.items ? { planItems: patch.items } : {}), ...(patch.routine ? { routines: [patch.routine] } : {}) } });
  const build = (d: string) => save({ windows: [...windows.filter((w) => w.date !== d || w.closed), ...buildDay(routine, d, uid, nowISO()).filter((n) => !windows.some((w) => w.date === d && w.closed && w.start === n.start))] });
  const addWindow = () => {
    const last = day.filter((w) => w.category !== "sleep").at(-1);
    const startT = last ? last.end.slice(11, 16) : "18:00";
    const w: TimeWindow = { id: uid(), date, ...stamps(date, startT, `${String((+startT.slice(0, 2) + 2) % 24).padStart(2, "0")}:${startT.slice(3)}`), title: "Growth", category: "growth", must: false, criteria: [], itemIds: [], alerts: [...routine.alerts], source: "owner", createdAt: nowISO() };
    save({ windows: [...windows, w] }); setOpen({ id: w.id, isNew: true });
  };
  const openW = open ? windows.find((w) => w.id === open.id) : undefined;
  const closeW = closing ? windows.find((w) => w.id === closing) : undefined;

  return (
    <div className="windows" data-testid="view-windows">
      {ws.cloud?.key && <ClaudeProposals cloudKey={ws.cloud.key} onApprove={(p) => {
        const plan = parsePlan(JSON.stringify({ windows: p.windows }));
        const r = applyPlan(windows, items, plan, routine.alerts, uid, nowISO());
        const added: PlanItem[] = p.plans.map((x) => ({ id: uid(), kind: "task", text: x.text, ...(x.due ? { due: x.due } : {}), ...(x.priority ? { priority: x.priority } : {}), status: "committed", createdAt: nowISO() }));
        save({ windows: r.windows, items: [...r.items, ...added] });
        if (r.days[0]) setDate(r.days[0]);
        return { days: r.days.length, plans: added.length };
      }} />}
      <div className="controls windows-day">
        <button type="button" className="btn" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>‹</button>
        <strong data-testid="windows-date">{date === today ? "Today · " : ""}{prettyDate(date, true)}</strong>
        <button type="button" className="btn" aria-label="Next day" onClick={() => setDate(addDays(date, 1))}>›</button>
        {date !== today && <button type="button" className="chip" onClick={() => setDate(today)}>Today</button>}
      </div>

      <div className="windows-stats">
        <div className="card mini"><span className="small muted">Day score</span><strong data-testid="windows-day-score">{pct(dayStats.score)}</strong><span className={`small ${dayStats.score !== null && dayStats.score >= 0.85 ? "pos" : "muted"}`}>target 85%</span></div>
        <div className="card mini"><span className="small muted">Growth time</span><strong data-testid="windows-growth">{hrs(growthMin)}</strong><span className="small muted">{dayStats.windowsClosed}/{dayStats.windowsTotal} closed</span></div>
      </div>

      {ended.length > 0 && (
        <section className="card callout warn" data-testid="windows-ended">
          <strong>{ended.length} window{ended.length === 1 ? "" : "s"} ended without a close-out</strong>
          <p className="small">{ended[0]!.title} · {prettyDate(ended[0]!.date)} {time(ended[0]!.start)}–{time(ended[0]!.end)}</p>
          <button type="button" className="btn primary" onClick={() => setClosing(ended[0]!.id)}>Close out {ended[0]!.title}</button>
        </section>)}

      {day.length === 0 ? (
        <section className="card" data-testid="windows-empty">
          <h2>No windows for this day yet</h2>
          <p className="small muted">NORTH lays your day out from your must-haves: {routine.mustHaves.map((m) => m.title).join(", ")}. Waking gaps become {routine.style === "deep" ? 90 : routine.windowMin}-minute growth windows.</p>
          <div className="controls">
            <button type="button" className="btn primary" onClick={() => build(date)}>Build my day</button>
            <button type="button" className="btn" onClick={() => setEditRoutine(true)}>Edit must-haves</button>
          </div>
        </section>
      ) : (
        <ol className="windows-list" aria-label="Windows">
          {day.map((w) => {
            const isLive = live?.id === w.id;
            const mins = minutesBetween(now, w.end);
            const s = w.closed ? w.closed.score : windowScore(w, items);
            const met = w.criteria.filter((c) => credit(c) >= 1).length;
            const progress = isLive ? Math.max(0, Math.min(1, 1 - mins / windowMinutes(w))) : 0;
            return (
              <li key={w.id} className={`window-row${isLive ? " live" : ""}${w.closed ? " closed" : ""}`} data-testid="window-row" data-title={w.title}>
                <span className="window-time">{time(w.start)}</span>
                <button type="button" className="window-card" style={{ borderLeftColor: categoryOf(w.category).color }} onClick={() => (isLive || !w.closed ? setOpen({ id: w.id }) : setOpen({ id: w.id }))}
                  aria-label={`${w.title}, ${time(w.start)} to ${time(w.end)}${isLive ? ", now" : ""}`}>
                  {isLive && <span className="badge window-now" data-testid="window-now">NOW · {left(Math.max(0, mins))} left</span>}
                  <span className="window-title">{w.title}</span>
                  <span className="small muted">{w.must ? "Must-have · " : ""}{hrs(windowMinutes(w))}{w.criteria.length ? ` · ${met}/${w.criteria.length} criteria met` : ""}{w.itemIds.length ? ` · ${w.itemIds.length} plan${w.itemIds.length === 1 ? "" : "s"}` : ""}{w.source === "claude" ? " · from Claude" : ""}</span>
                  {isLive && <span className="window-bar" aria-hidden="true"><span style={{ width: `${progress * 100}%` }} /></span>}
                  {w.closed && <span className={`window-score ${s !== null && s >= 0.85 ? "pos" : ""}`}>{s === null ? "Closed" : pct(s)}</span>}
                </button>
              </li>);
          })}
        </ol>)}

      <div className="controls" style={{ marginTop: 8 }}>
        <button type="button" className="btn" onClick={addWindow}>+ Add window</button>
        <button type="button" className="btn" onClick={() => setEditRoutine(true)}>Edit must-haves</button>
        {day.length > 0 && <button type="button" className="btn ghost" onClick={() => build(date)}>Rebuild from routine</button>}
        {day.length > 0 && <button type="button" className="btn ghost" data-testid="windows-to-calendar" onClick={async () => {
          const t = day.map(windowTarget).filter((x): x is AlertTarget => !!x);
          setMsg(await shareCalendar(t, `north-windows-${date}`));
        }}>Close alerts to Calendar</button>}
      </div>
      {msg && <p className="small muted" role="status">{msg}</p>}

      <div className="plan-focus" role="tablist" aria-label="Windows sections" style={{ marginTop: 14 }}>
        <button type="button" role="tab" className="chip" aria-selected={tab === "did"} aria-pressed={tab === "did"} onClick={() => setTab("did")}>How I did</button>
        <button type="button" role="tab" className="chip" aria-selected={tab === "style"} aria-pressed={tab === "style"} onClick={() => setTab("style")}>Style &amp; what-if</button>
        <button type="button" role="tab" className="chip" aria-selected={tab === "claude"} aria-pressed={tab === "claude"} onClick={() => setTab("claude")}>Plan with Claude</button>
      </div>
      {tab === "did" && <Analysis ws={ws} today={today} onGive={(itemId) => {
        const target = windows.filter((w) => !w.closed && !w.must && w.category !== "sleep" && w.end > now).sort((a, b) => a.start.localeCompare(b.start))[0];
        if (!target) { setMsg("No open growth window ahead. Build a day or add a window first."); return; }
        save(assignToWindow(windows, items, itemId, target.id)); setMsg(`Moved into ${target.title} at ${time(target.start)} on ${prettyDate(target.date)}.`);
      }} onDrop={(itemId) => save({ items: items.map((i) => (i.id === itemId ? { ...i, dropped: true, windowId: undefined, log: [...(i.log ?? []), { at: nowISO(), windowId: i.windowId ?? "", outcome: "dropped" as const }] } : i)) })} />}
      {tab === "style" && <StyleWhatIf routine={routine} onStyle={(s) => save({ routine: { ...routine, style: s } })} />}
      {tab === "claude" && <ClaudeRoundTrip ws={ws} routine={routine} today={today} onApply={(plan) => { const r = applyPlan(windows, items, plan, routine.alerts, uid, nowISO()); save({ windows: r.windows, items: r.items }); setDate(r.days[0] ?? date); return r.days; }} />}

      {openW && <WindowSheet w={openW} items={items} isNew={!!open?.isNew} live={live?.id === openW.id} now={now}
        onClose={() => setOpen(null)}
        onSave={(next, nextItems) => { save({ windows: windows.map((w) => (w.id === next.id ? next : w)), items: nextItems }); }}
        onDelete={() => { save({ windows: windows.filter((w) => w.id !== openW.id), items: items.map((i) => (i.windowId === openW.id ? { ...i, windowId: undefined } : i)) }); setOpen(null); }}
        onCloseOut={() => { setOpen(null); setClosing(openW.id); }} />}
      {closeW && <CloseOut w={closeW} items={items} onCancel={() => setClosing(null)} onSave={(input) => {
        const r = closeWindow(windows, items, closeW.id, input, nowISO().slice(0, 16));
        save(r); setClosing(null);
        const sc = r.windows.find((w) => w.id === closeW.id)!.closed!.score;
        setMsg(`${closeW.title} closed${sc === null ? "" : ` · ${pct(sc)}`}.`);
      }} />}
      {editRoutine && <RoutineSheet routine={routine} onClose={() => setEditRoutine(false)} onSave={(r) => { save({ routine: r }); setEditRoutine(false); }} />}
    </div>
  );
}

// ---------------------------------------------------------------- one window: edit and live
function WindowSheet({ w, items, isNew, live, now, onClose, onSave, onDelete, onCloseOut }: {
  w: TimeWindow; items: PlanItem[]; isNew: boolean; live: boolean; now: string;
  onClose: () => void; onSave: (w: TimeWindow, items: PlanItem[]) => void; onDelete: () => void; onCloseOut: () => void;
}) {
  const [title, setTitle] = useState(w.title);
  const [start, setStart] = useState(time(w.start)), [end, setEnd] = useState(time(w.end));
  const [category, setCategory] = useState<WindowCategory>(w.category);
  const [must, setMust] = useState(w.must);
  const [criteria, setCriteria] = useState<Criterion[]>(w.criteria);
  const [alerts, setAlerts] = useState<number[]>(w.alerts);
  const [newCrit, setNewCrit] = useState(""), [newTarget, setNewTarget] = useState("");
  const [newPlan, setNewPlan] = useState("");
  const [localItems, setLocalItems] = useState(items);
  const [confirm, setConfirm] = useState(false);
  const [itemIds, setItemIds] = useState(w.itemIds);
  const draft: TimeWindow = { ...w, title: title.trim() || "Window", ...stamps(w.date, start, end), category, must, criteria, alerts, itemIds };
  const mine = localItems.filter((i) => itemIds.includes(i.id));
  const open = localItems.filter((i) => !i.dropped && statusOf(i) !== "done" && !i.windowId && (!i.due || i.due === w.date));
  const commit = () => onSave(draft, localItems.map((i) => (itemIds.includes(i.id) ? { ...i, windowId: w.id, due: i.due ?? w.date } : i.windowId === w.id ? { ...i, windowId: undefined } : i)));
  const started = w.start <= now;
  const target = windowTarget(draft);
  return (
    <Modal open onClose={() => { commit(); onClose(); }} title={live ? `Now: ${draft.title}` : isNew ? "New window" : draft.title}>
      <div className="grid" style={{ gap: 12 }} data-testid="window-sheet">
        {live && <p className="window-countdown" data-testid="window-countdown"><strong>{left(Math.max(0, minutesBetween(now, draft.end)))}</strong> left · closes {end}</p>}
        <label className="field">What is this window for?<input data-autofocus value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Build portfolio site" /></label>
        <div className="grid g2" style={{ gap: 10 }}>
          <label className="field">Starts<input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label className="field">Ends<input type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        </div>
        <div className="grid g2" style={{ gap: 10 }}>
          <label className="field">Kind<select value={category} onChange={(e) => setCategory(e.target.value as WindowCategory)}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
          <label className="check" style={{ alignSelf: "end" }}><input type="checkbox" checked={must} onChange={(e) => setMust(e.target.checked)} /> Must-have</label>
        </div>

        <fieldset className="window-criteria"><legend className="small muted">Success criteria</legend>
          {criteria.length === 0 && <p className="small muted">What must be true when this window closes? Add one or two.</p>}
          {criteria.map((c) => (
            <div key={c.id} className="criterion" data-testid="criterion">
              {c.target ? (<>
                <span className="grow">{c.text} <strong>{c.count ?? 0} / {c.target}</strong></span>
                <button type="button" className="btn" aria-label={`One less: ${c.text}`} onClick={() => setCriteria(criteria.map((x) => (x.id === c.id ? { ...x, count: Math.max(0, (x.count ?? 0) - 1) } : x)))}>−</button>
                <button type="button" className="btn" aria-label={`One more: ${c.text}`} onClick={() => setCriteria(criteria.map((x) => (x.id === c.id ? { ...x, count: (x.count ?? 0) + 1 } : x)))}>+</button>
              </>) : (
                <label className="check grow"><input type="checkbox" checked={c.outcome === "met"} onChange={(e) => setCriteria(criteria.map((x) => (x.id === c.id ? { ...x, outcome: e.target.checked ? "met" : undefined } : x)))} /> {c.text}</label>)}
              <button type="button" className="btn ghost" aria-label={`Remove ${c.text}`} onClick={() => setCriteria(criteria.filter((x) => x.id !== c.id))}>×</button>
            </div>))}
          <div className="controls">
            <input aria-label="New criterion" value={newCrit} maxLength={120} onChange={(e) => setNewCrit(e.target.value)} placeholder="e.g. Home page layout finished" style={{ flex: "1 1 160px" }} />
            <input aria-label="Target number (optional)" inputMode="numeric" value={newTarget} onChange={(e) => setNewTarget(e.target.value.replace(/\D/g, ""))} placeholder="target #" style={{ width: "6em" }} />
            <button type="button" className="btn" disabled={!newCrit.trim()} onClick={() => { setCriteria([...criteria, { id: uid(), text: newCrit.trim(), ...(Number(newTarget) > 0 ? { target: Number(newTarget), count: 0 } : {}) }]); setNewCrit(""); setNewTarget(""); }}>Add criterion</button>
          </div>
        </fieldset>

        <fieldset className="window-criteria"><legend className="small muted">Plans in this window</legend>
          {mine.map((i) => (
            <div key={i.id} className="criterion">
              <label className="check grow"><input type="checkbox" checked={statusOf(i) === "done"} onChange={(e) => setLocalItems(localItems.map((x) => (x.id === i.id ? withStatus(x, e.target.checked ? "done" : "committed") : x)))} /> {i.text}{(i.carried ?? 0) > 0 ? <span className="small warn-text"> · carried {i.carried}×</span> : null}</label>
              <button type="button" className="btn ghost" aria-label={`Take ${i.text} out of this window`} onClick={() => setItemIds(itemIds.filter((x) => x !== i.id))}>×</button>
            </div>))}
          {open.length > 0 && <label className="field">Add a plan from {prettyDate(w.date)}<select value="" onChange={(e) => e.target.value && setItemIds([...itemIds, e.target.value])}>
            <option value="">Choose…</option>{open.filter((i) => !itemIds.includes(i.id)).map((i) => <option key={i.id} value={i.id}>{i.text}</option>)}</select></label>}
          <div className="controls">
            <input aria-label="New plan" value={newPlan} maxLength={200} onChange={(e) => setNewPlan(e.target.value)} placeholder="New plan for this window" style={{ flex: "1 1 160px" }} />
            <button type="button" className="btn" disabled={!newPlan.trim()} onClick={() => {
              const it: PlanItem = { id: uid(), kind: "task", text: newPlan.trim(), due: w.date, windowId: w.id, status: "committed", createdAt: nowISO() };
              setLocalItems([...localItems, it]); setItemIds([...itemIds, it.id]); setNewPlan("");
            }}>Add plan</button>
          </div>
        </fieldset>

        {category !== "sleep" && <AlertPicker value={alerts} onChange={setAlerts} target={target} label="Alert me before it closes" testid="window-alerts" />}

        <div className="controls import-edit-actions">
          <button type="button" className="btn primary" onClick={() => { commit(); onClose(); }}>Save</button>
          {live && <button type="button" className="btn" onClick={() => setEnd(stampsPlus(w.date, end, 15))}>+15 min</button>}
          {started && !w.closed && category !== "sleep" && <button type="button" className="btn" data-testid="window-close-now" onClick={() => { commit(); onCloseOut(); }}>Close window now</button>}
          {!confirm ? <button type="button" className="btn ghost danger" onClick={() => setConfirm(true)}>Delete window</button>
            : <button type="button" className="btn danger" onClick={onDelete}>Delete “{draft.title}”</button>}
        </div>
        {w.closed && <p className="small muted">Closed {w.closed.at.replace("T", " ")} · score {pct(w.closed.score)}{w.closed.focus ? ` · focus ${w.closed.focus}/5` : ""}{w.closed.note ? ` · “${w.closed.note}”` : ""}</p>}
      </div>
    </Modal>
  );
}
function stampsPlus(date: string, hhmm: string, add: number): string {
  const m = (+hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5) + add) % 1440;
  void date;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

// ---------------------------------------------------------------- close-out
const CARRY: Array<{ id: CarryTo; label: string }> = [{ id: "next", label: "Next window" }, { id: "later", label: "Later today" }, { id: "tomorrow", label: "Tomorrow" }, { id: "drop", label: "Drop" }];
function CloseOut({ w, items, onCancel, onSave }: { w: TimeWindow; items: PlanItem[]; onCancel: () => void; onSave: (input: { criteria: Record<string, { outcome: Outcome; count?: number }>; focus?: number; note?: string; carry: Record<string, CarryTo> }) => void }) {
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>(() => Object.fromEntries(w.criteria.map((c) => [c.id, impliedOutcome(c)])));
  const [focus, setFocus] = useState<number | undefined>(undefined);
  const [note, setNote] = useState("");
  const unfinished = items.filter((i) => w.itemIds.includes(i.id) && statusOf(i) !== "done");
  const done = items.filter((i) => w.itemIds.includes(i.id) && statusOf(i) === "done");
  const [carry, setCarry] = useState<Record<string, CarryTo>>(() => Object.fromEntries(unfinished.map((i) => [i.id, "next" as CarryTo])));
  const preview = windowScore({ criteria: w.criteria.map((c) => ({ ...c, outcome: outcomes[c.id] })), itemIds: w.itemIds }, items);
  return (
    <Modal open onClose={onCancel} title={`Close out: ${w.title}`}>
      <div className="grid" style={{ gap: 12 }} data-testid="closeout">
        <p className="small muted">{prettyDate(w.date)} · {time(w.start)}–{time(w.end)} · score <strong data-testid="closeout-score">{pct(preview)}</strong></p>
        {w.criteria.map((c) => (
          <fieldset key={c.id} className="closeout-crit"><legend>{c.text}{c.target ? ` · ${c.count ?? 0} / ${c.target}` : ""}</legend>
            <div className="seg3" role="radiogroup" aria-label={c.text}>
              {(["met", "partly", "missed"] as Outcome[]).map((o) => (
                <label key={o} className={`seg-opt ${o}${outcomes[c.id] === o ? " on" : ""}`}><input type="radio" name={`o-${c.id}`} checked={outcomes[c.id] === o} onChange={() => setOutcomes({ ...outcomes, [c.id]: o })} /> {o === "met" ? "Met" : o === "partly" ? "Partly" : "Missed"}</label>))}
            </div>
          </fieldset>))}
        <fieldset className="closeout-crit"><legend>Focus</legend>
          <div className="seg5" role="radiogroup" aria-label="Focus">
            {[1, 2, 3, 4, 5].map((f) => <label key={f} className={`seg-opt${focus === f ? " on" : ""}`}><input type="radio" name="focus" checked={focus === f} onChange={() => setFocus(f)} /> {f}</label>)}
          </div>
        </fieldset>
        {unfinished.length > 0 && <fieldset className="closeout-crit"><legend>Not finished — where does it go?</legend>
          {unfinished.map((i) => (
            <div key={i.id} className="closeout-item" data-testid="closeout-item">
              <span>{i.text}{(i.carried ?? 0) > 0 ? <span className="small warn-text"> · carried {i.carried}× before</span> : null}</span>
              <div className="seg4" role="radiogroup" aria-label={`Where ${i.text} goes`}>
                {CARRY.map((c) => <label key={c.id} className={`seg-opt${carry[i.id] === c.id ? " on" : ""}`}><input type="radio" name={`c-${i.id}`} checked={carry[i.id] === c.id} onChange={() => setCarry({ ...carry, [i.id]: c.id })} /> {c.label}</label>)}
              </div>
            </div>))}
        </fieldset>}
        {done.length > 0 && <p className="small">Done: {done.map((i) => i.text).join(", ")} ✓</p>}
        <label className="field">One line on how it went (optional)<input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></label>
        <div className="controls">
          <button type="button" className="btn primary" data-testid="closeout-save" onClick={() => onSave({ criteria: Object.fromEntries(w.criteria.map((c) => [c.id, { outcome: outcomes[c.id] ?? "missed", count: c.count }])), focus, note, carry })}>Save close-out</button>
          <button type="button" className="btn" onClick={onCancel}>Not now</button>
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- analysis
function Analysis({ ws, today, onGive, onDrop }: { ws: Workspace; today: string; onGive: (itemId: string) => void; onDrop: (itemId: string) => void }) {
  const [range, setRange] = useState<"day" | "week">("week");
  const from = range === "day" ? today : addDays(today, -6);
  const s = stats(ws.windows ?? [], ws.planItems ?? [], from, today);
  const max = Math.max(1, ...s.byCategory.map((c) => c.plannedMin));
  return (
    <section className="card" aria-labelledby="did-h" data-testid="windows-analysis">
      <div className="controls" style={{ justifyContent: "space-between" }}>
        <h2 id="did-h" style={{ margin: 0 }}>How you did</h2>
        <div className="plan-focus" role="group" aria-label="Range">
          <button type="button" className="chip" aria-pressed={range === "day"} onClick={() => setRange("day")}>Today</button>
          <button type="button" className="chip" aria-pressed={range === "week"} onClick={() => setRange("week")}>7 days</button>
        </div>
      </div>
      <div className="windows-score">
        <strong data-testid="analysis-score" className={s.score !== null && s.score >= 0.85 ? "pos" : ""}>{pct(s.score)}</strong>
        <span className="small">{s.score === null ? "Close a window with criteria to get a score." : s.score >= 0.85 ? "At or above your 85% bar." : `${Math.round(85 - s.score * 100)} points under your 85% bar.`}<br />
          <span className="muted">{s.met} of {s.planned} criteria met · {s.windowsClosed} of {s.windowsTotal} windows closed{s.focus ? ` · focus ${s.focus}/5` : ""}</span></span>
      </div>
      {s.byCategory.length > 0 && <><h3 className="small muted">Planned vs closed time</h3>
        <ul className="windows-bars">{s.byCategory.map((c) => (
          <li key={c.id}><span className="small">{c.label}</span><span className="small muted">{hrs(c.plannedMin)} planned · <strong>{hrs(c.doneMin)}</strong></span>
            <span className="bar" aria-hidden="true"><span style={{ width: `${(c.plannedMin / max) * 100}%`, background: "var(--line)" }} /><span style={{ width: `${(c.doneMin / max) * 100}%`, background: c.color }} /></span></li>))}</ul></>}
      {s.sleepMinPerNight !== null && <p className={`small ${s.sleepMinPerNight < MIN_SLEEP_H * 60 ? "warn-text" : "muted"}`}>Sleep planned: {hrs(s.sleepMinPerNight)} a night{s.sleepMinPerNight < MIN_SLEEP_H * 60 ? " — under 7 h. Reviews of sleep research link that to worse health and performance." : ""}</p>}
      {s.byHour.some((h) => h.score !== null) && <><h3 className="small muted">Your best hours</h3>
        <div className="windows-hours" aria-label="Score by time of day">{s.byHour.map((h) => (
          <span key={h.hour} title={`${h.hour}:00 ${pct(h.score)}`} style={{ opacity: h.score === null ? 0.25 : 0.35 + h.score * 0.65 }}><b>{h.hour}</b>{pct(h.score)}</span>))}</div></>}
      {s.carryRate !== null && <p className="small muted">Carried over: {pct(s.carryRate)} of plans worked on in windows.</p>}
      {s.stuck.length > 0 && <div className="callout warn card" data-testid="analysis-stuck"><strong>Needs a decision</strong>
        {s.stuck.map((i) => (
          <div key={i.id} className="controls" style={{ justifyContent: "space-between" }}><span>{i.text} — carried {i.carried}×</span>
            <span className="controls"><button type="button" className="btn primary" onClick={() => onGive(i.id)}>Give it a window</button><button type="button" className="btn" onClick={() => onDrop(i.id)}>Drop</button></span></div>))}</div>}
    </section>
  );
}

// ---------------------------------------------------------------- styles and what-if
const BUDGET_ROWS: Array<{ id: keyof DayBudget; label: string }> = [
  { id: "sleep", label: "Sleep" }, { id: "work", label: "Work" }, { id: "training", label: "Workout + travel" }, { id: "chores", label: "Chores + cooking" }, { id: "meals", label: "Meals, getting ready" },
];
function StyleWhatIf({ routine, onStyle }: { routine: Routine; onStyle: (s: PlanStyle) => void }) {
  const now = budgetOf(routine);
  const [next, setNext] = useState<DayBudget>(() => ({ ...now }));
  const cmp = compare(now, next);
  return (
    <section className="card" aria-labelledby="style-h" data-testid="windows-style">
      <h2 id="style-h">Planning style</h2>
      <div className="windows-styles" role="radiogroup" aria-label="Planning style">
        {STYLES.map((s) => (
          <label key={s.id} className={`style-card${routine.style === s.id ? " on" : ""}`}>
            <input type="radio" name="style" checked={routine.style === s.id} onChange={() => onStyle(s.id)} />
            <strong>{s.label}</strong><span className="small muted">{s.who}</span><span className="small">{s.how}</span>
          </label>))}
      </div>
      <p className="small muted">A new style shapes days you build or rebuild from now on.</p>
      <h2 style={{ marginTop: 16 }}>What if I compress my day?</h2>
      <table className="whatif"><thead><tr><th>Hours a workday</th><th>Now</th><th>What if</th></tr></thead>
        <tbody>{BUDGET_ROWS.map((r) => (
          <tr key={r.id}><td>{r.label}</td><td>{now[r.id]}</td>
            <td><input aria-label={`What-if ${r.label}`} inputMode="decimal" value={String(next[r.id])} onChange={(e) => { const v = Number(e.target.value.replace(",", ".")); if (!Number.isNaN(v) && v >= 0 && v <= 24) setNext({ ...next, [r.id]: v }); }} /></td></tr>))}
          <tr><td><strong>Free for growth</strong></td><td>{now.free}</td><td><strong>{Math.max(0, Math.round((now.free + cmp.gained) * 100) / 100)}</strong></td></tr>
        </tbody></table>
      <div className="controls">
        <button type="button" className="chip" onClick={() => setNext({ ...next, chores: Math.round(now.chores * 50) / 100 })}>Batch cooking (chores ÷ 2)</button>
        <button type="button" className="chip" onClick={() => setNext({ ...next, training: Math.max(0, now.training - 0.25) })}>Combine travel with errands</button>
        <button type="button" className="chip" onClick={() => setNext({ ...next, sleep: 6 })}>Try 3 × 2 h sleeps</button>
        <button type="button" className="chip" onClick={() => setNext({ ...now })}>Reset</button>
      </div>
      <p data-testid="whatif-result"><strong className={cmp.gained > 0 ? "pos" : ""}>{cmp.gained >= 0 ? "+" : ""}{cmp.gained} h a day · {cmp.perWeek >= 0 ? "+" : ""}{cmp.perWeek} h a week</strong> for growth.</p>
      {cmp.sleepWarning && <p className="callout warn card small" role="alert" data-testid="whatif-sleep">Under {MIN_SLEEP_H} h of sleep. A 2021 review for the National Sleep Foundation found no benefit from short split sleeps and linked the sleep they cut to worse health and performance; with daily training, recovery suffers first. Keep the total and split it instead (e.g. 6 h at night + a 90-minute nap).</p>}
    </section>
  );
}

// ---------------------------------------------------------------- Claude
function ClaudeRoundTrip({ ws, routine, today, onApply }: { ws: Workspace; routine: Routine; today: string; onApply: (p: PlanImport) => string[] }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [text, setText] = useState("");
  const plan = useMemo(() => (text.trim() ? parsePlan(text) : null), [text]);
  const brief = () => briefFor(routine, ws.windows ?? [], ws.planItems ?? [], today);
  return (
    <section className="card" aria-labelledby="claude-h" data-testid="windows-claude">
      <h2 id="claude-h">Plan with Claude</h2>
      <p className="small muted">Talk your windows through in the Claude app. Only your must-haves, windows, scores and open plans are shared — never your finances. With the NORTH connector (Workspace → Notifications &amp; Claude) Claude reads your plans and sends windows straight here for you to approve; without it, copy and paste.</p>
      <ol className="claude-steps">
        <li><strong>Copy my week for Claude</strong>
          <button type="button" className="btn primary" data-testid="claude-copy" onClick={async () => {
            try { await navigator.clipboard.writeText(brief()); setMsg("Copied. Paste it into a new Claude chat and talk it through."); }
            catch { setMsg("Copy did not work here. Select the text below and copy it."); }
            try { window.open("https://claude.ai/new", "_blank", "noopener"); } catch { /* the copy still worked */ }
          }}>Copy and open Claude</button>
          {msg && <span className="small muted" role="status">{msg}</span>}
          <details className="small"><summary>See what is shared</summary><pre className="claude-brief" data-testid="claude-brief">{brief()}</pre></details></li>
        <li><strong>Talk it through</strong><span className="small muted">e.g. “Fit 3 h of growth around a 6am workout and keep 7.5 h sleep.” Claude ends with a north-plan block.</span></li>
        <li><strong>Bring the plan back</strong>
          <label className="field">Paste Claude’s reply<textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} data-testid="claude-paste" placeholder="Paste the whole reply here" /></label>
          <button type="button" className="btn" onClick={async () => { try { setText(await navigator.clipboard.readText()); } catch { setMsg("Paste with a long press in the box instead."); } }}>Paste from Claude</button></li>
      </ol>
      {plan && (
        <div className="claude-preview" data-testid="claude-preview">
          {plan.errors.map((e, i) => <p key={i} className="small error">{e}</p>)}
          {plan.windows.length > 0 && <>
            <h3 style={{ fontSize: 15 }}>Preview · {plan.windows.length} window{plan.windows.length === 1 ? "" : "s"} on {[...new Set(plan.windows.map((w) => w.date))].length} day(s)</h3>
            <ul className="small">{plan.windows.slice(0, 40).map((w, i) => <li key={i}>{prettyDate(w.date)} {time(w.start)}–{time(w.end)} · <strong>{w.title}</strong>{w.criteria.length ? ` · ${w.criteria.map((c) => c.text + (c.target ? ` (${c.target})` : "")).join("; ")}` : ""}</li>)}</ul>
            <p className="small muted">Applying replaces the open windows on those days; closed windows and their scores stay.</p>
            <button type="button" className="btn primary" data-testid="claude-apply" onClick={() => { const days = onApply(plan); setText(""); setMsg(`Applied to ${days.length} day(s).`); }}>Apply this plan</button>
          </>}
        </div>)}
    </section>
  );
}

// ---------------------------------------------------------------- Claude's proposals (slice 33)
/** Plans Claude sent through the NORTH connector, waiting for the owner: preview, Approve or Dismiss. */
function ClaudeProposals({ cloudKey, onApprove }: { cloudKey: string; onApprove: (p: Proposal) => { days: number; plans: number } }) {
  const [list, setList] = useState<Proposal[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => { void fetchProposals(cloudKey).then((p) => { if (live) setList(p); }); };
    load();
    const onShow = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onShow);
    return () => { live = false; document.removeEventListener("visibilitychange", onShow); };
  }, [cloudKey]);
  const drop = async (id: string) => { setList((l) => l.filter((p) => p.id !== id)); await dismissProposal(cloudKey, id); };
  if (!list.length && !msg) return null;
  return (<>
    {list.map((p) => {
      const days = [...new Set(p.windows.map((w) => w.date))].sort();
      return (
        <section key={p.id} className="card proposal" data-testid="proposal" aria-label="Claude suggests a plan">
          <div className="controls" style={{ justifyContent: "space-between" }}>
            <strong>Claude suggests</strong><span className="badge st-ok">{p.windows.length} window{p.windows.length === 1 ? "" : "s"}{p.plans.length ? ` · ${p.plans.length} plan${p.plans.length === 1 ? "" : "s"}` : ""}</span>
          </div>
          {p.note && <p className="small" style={{ margin: "6px 0" }}>{p.note}</p>}
          <ul className="small proposal-list">
            {p.windows.slice(0, 30).map((w, i) => <li key={i}>{prettyDate(w.date)} {w.start}–{w.end} · <strong>{w.title}</strong>{w.criteria.length ? ` · ${w.criteria.map((c) => c.text + (c.target ? ` (${c.target})` : "")).join("; ")}` : ""}</li>)}
            {p.plans.map((x, i) => <li key={`p${i}`}>◆ {x.text}{x.due ? ` · ${prettyDate(x.due)}` : ""}</li>)}
          </ul>
          {days.length > 0 && <p className="small muted">Approving replaces the open windows on {days.length === 1 ? prettyDate(days[0]!) : `${days.length} days`}; closed windows and their scores stay.</p>}
          <div className="controls">
            <button type="button" className="btn primary" data-testid="proposal-approve" onClick={async () => { const r = onApprove(p); setMsg(`Approved: ${r.days} day(s) planned${r.plans ? `, ${r.plans} plan(s) added` : ""}.`); await drop(p.id); }}>Approve</button>
            <button type="button" className="btn ghost" data-testid="proposal-dismiss" onClick={() => void drop(p.id)}>Dismiss</button>
          </div>
        </section>);
    })}
    {msg && <p className="small" role="status" data-testid="proposal-msg">{msg}</p>}
  </>);
}

// ---------------------------------------------------------------- routine
function RoutineSheet({ routine, onClose, onSave }: { routine: Routine; onClose: () => void; onSave: (r: Routine) => void }) {
  const [r, setR] = useState<Routine>(routine);
  const setM = (id: string, patch: Partial<MustHave>) => setR({ ...r, mustHaves: r.mustHaves.map((m) => (m.id === id ? { ...m, ...patch } : m)) });
  return (
    <Modal open onClose={onClose} title="Your must-haves">
      <div className="grid" style={{ gap: 12 }} data-testid="routine-sheet">
        <p className="small muted">These are protected in every day NORTH builds. The time between them becomes growth windows.</p>
        {r.mustHaves.map((m) => (
          <fieldset key={m.id} className="must-row" aria-label={m.title}>
            <div className="controls">
              <input aria-label="Must-have name" value={m.title} maxLength={60} onChange={(e) => setM(m.id, { title: e.target.value })} style={{ flex: "1 1 140px" }} />
              <select aria-label={`${m.title} kind`} value={m.category} onChange={(e) => setM(m.id, { category: e.target.value as WindowCategory })}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
            </div>
            <div className="controls">
              <label className="field">From<input type="time" aria-label={`${m.title} from`} value={m.start} onChange={(e) => setM(m.id, { start: e.target.value })} /></label>
              <label className="field">To<input type="time" aria-label={`${m.title} to`} value={m.end} onChange={(e) => setM(m.id, { end: e.target.value })} /></label>
              <button type="button" className="btn ghost danger" aria-label={`Remove ${m.title}`} onClick={() => setR({ ...r, mustHaves: r.mustHaves.filter((x) => x.id !== m.id) })}>Remove</button>
            </div>
            <div className="controls" role="group" aria-label={`${m.title} days`}>
              {DAYS.map((d, i) => <button key={d} type="button" className="chip" aria-pressed={m.days.includes(i)} onClick={() => setM(m.id, { days: m.days.includes(i) ? m.days.filter((x) => x !== i) : [...m.days, i].sort() })}>{d}</button>)}
            </div>
          </fieldset>))}
        <button type="button" className="btn" onClick={() => setR({ ...r, mustHaves: [...r.mustHaves, { id: uid(), title: "New must-have", category: "other", start: "12:00", end: "13:00", days: [1, 2, 3, 4, 5] }] })}>+ Add must-have</button>
        <div className="grid g2" style={{ gap: 10 }}>
          <label className="field">Growth window length<select value={r.windowMin} onChange={(e) => setR({ ...r, windowMin: Number(e.target.value) })}>{[30, 60, 90, 120, 180, 240].map((x) => <option key={x} value={x}>{x >= 60 ? `${x / 60} h` : `${x} min`}</option>)}</select></label>
          <label className="field">Day starts<input type="time" value={r.dayStart} onChange={(e) => setR({ ...r, dayStart: e.target.value })} /></label>
          <label className="field">Day ends<input type="time" value={r.dayEnd} onChange={(e) => setR({ ...r, dayEnd: e.target.value })} /></label>
        </div>
        <AlertPicker value={r.alerts} onChange={(a) => setR({ ...r, alerts: a })} target={null} label="Default alerts before each window closes" testid="routine-alerts" />
        <div className="controls">
          <button type="button" className="btn primary" onClick={() => onSave(r)}>Save must-haves</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}
