import { ActionList, storeRunLine } from "../components/ActionItems.tsx";
import { ScanReceipt } from "../components/ReceiptScan.tsx";
import { receiptItems, type Receipt } from "@north/domain";
import { TIME_KINDS, fmtDur, fmtMult, kindInfo, multOf, timeFieldsProblem, timeKindOf, type TimeKind } from "@north/domain";
import { useStore } from "../store.tsx";
import { CostList } from "../components/PlanCosts.tsx";
import { addActions, isBuyCost, purchaseCosts, type ActionItem, type PlanCost } from "@north/domain";
import { useEffect, useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import {
  PLAN_MAX,
  addDays, mondayOf, shortcutURL, reminderText, planTarget, nudges, PRIORITIES, STATUSES, REPEATS, statusOf, withStatus, localStamp, movePlans, snapshot,
  type MoveTarget, type PlanItem, type PlanStatus, type Priority, type NorthRef, type Repeat, type TimeWindow,
} from "@north/domain";
import { AlertPicker, shareCalendar } from "../components/Alerts.tsx";
import { StarterField } from "./Focus.tsx";
import { WorkLog } from "./StopNote.tsx";
import { Modal } from "../components/ui.tsx";
import { usd0 } from "../fmt.ts";
import { prettyDate } from "../time.ts";
import { suggestZone, type ItemZone, type Goal } from "@north/domain";
import { ZoneBar, homeZone, planInZone, planShown } from "../components/TimeZone.tsx";

/** A length that matched the old start–finish keeps matching when either time changes (slice 54); a length typed by hand stays. */
const spanOf = (s: string, t: string) => (s && t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) - (+s.slice(0, 2) * 60 + +s.slice(3, 5)) : 0);
function followSpan(duration: string, s0: string, t0: string, s1: string, t1: string): string {
  const was = spanOf(s0, t0), now = spanOf(s1, t1);
  return was > 0 && Number(duration) === was && now > 0 ? String(now) : duration;
}

/**
 * Plan parts shared by Windows and Timeline (slice 41, after the Notebook was folded into Windows):
 * the plan sheet (priority, day, window, deadline, reminders, notes, status, Reminders and Calendar),
 * the reschedule sheet (move plans to other days, decide on unfinished ones) and NORTH-linked plan titles.
 */
export const prioColor = (p?: Priority) => PRIORITIES.find((x) => x.id === (p ?? "medium"))!.color;

/** Apply reschedule decisions: move, mark done, or leave a past plan where it is (stayed). */
export function applyDecisions(items: PlanItem[], decisions: Array<[string, Decision]>, today: string): PlanItem[] {
  let next = items;
  for (const [id, d] of decisions) {
    const it = next.find((i) => i.id === id); if (!it) continue;
    if (d.kind === "move") { if (d.date !== it.due) next = movePlans(next, [id], d.date); }
    else if (d.kind === "done") next = next.map((i) => (i.id === id ? withStatus(i, "done", localStamp(new Date())) : i));
    else if (it.due && it.due < today && statusOf(it) !== "done") next = next.map((i) => (i.id === id ? { ...i, stayed: true } : i));
  }
  return next;
}

export function northCard(ws: Workspace, ref: NorthRef, today: string, schengenLeft: number): { title: string; sub: string; accent: string } {
  if (ref.type === "schengen") return { title: "Schengen", sub: `${schengenLeft} / 90 days left`, accent: "#4fd3a0" };
  if (ref.type === "trip") {
    const t = ws.trips.find((x) => x.id === ref.id);
    if (!t) return { title: "Trip removed", sub: "No longer in your workspace", accent: "#a8b4c2" };
    const dates = [...t.legs.map((l) => l.date), ...t.stays.flatMap((s) => [s.checkIn, s.checkOut])].sort();
    return { title: t.name, sub: dates.length ? `${prettyDate(dates[0]!)} – ${prettyDate(dates[dates.length - 1]!)} · ${t.status}` : t.status, accent: "#45bfff" };
  }
  if (ref.type === "rule") {
    const r = ws.rules.find((x) => x.id === ref.id);
    if (!r) return { title: "Commitment removed", sub: "No longer in your workspace", accent: "#a8b4c2" };
    const every = r.schedule.type === "monthly" ? " / month" : r.schedule.type === "once" ? ` on ${prettyDate(r.schedule.date)}` : "";
    return { title: r.name ?? r.category ?? "Commitment", sub: `${usd0(r.kind === "expense" ? -r.amountMinor : r.amountMinor)}${every}${r.status === "paused" ? " · paused" : ""}`, accent: "#f0c26a" };
  }
  const a = ws.accounts.find((x) => x.id === ref.id);
  if (!a) return { title: "Account removed", sub: "No longer in your workspace", accent: "#a8b4c2" };
  let bal = 0;
  try { bal = snapshot(ws.accounts, ws.transactions.filter((t) => t.date <= today), ws.currency).balances[a.id] ?? 0; } catch { /* other currency */ }
  return { title: a.name, sub: `${usd0(bal)} now`, accent: "#87d4ff" };
}

export function PlanSheet({ item, isNew, windows, north, categories, goals = [], today, now, onEditSession, onClose, onSave, onDelete, onMove }: {
  item: PlanItem; isNew: boolean; today: string; windows: TimeWindow[]; north?: { title: string; sub: string }; categories: string[];
  /** Slice 92: effort goals and labels this plan can count toward. */
  goals?: Goal[];
  onClose: () => void; onSave: (next: PlanItem) => void; onDelete: () => void; onMove?: (draft: PlanItem) => void;
  /** Slice 113: fix a work session's start or end; returns why not, or null when saved. */
  now?: string; onEditSession?: (k: number, t: import("@north/domain").SessionTimes) => string | null;
}) {
  const [text, setText] = useState(item.text);
  const [starter, setStarterText] = useState(item.habit?.starter ?? "");
  const [kind, setKind] = useState(item.kind);
  const [due, setDue] = useState(item.due ?? "");
  // Slice 91: a plan in a city's time (its own, or its window's) shows and edits that city's clock.
  const [tz, setTz] = useState<ItemZone | undefined>(item.tz);
  const [tzNo, setTzNo] = useState<string[]>(item.tzNo ?? []);
  const inWin = windows.find((w) => w.id === item.windowId);
  const shownZ = item.tz ?? inWin?.tz;
  const shown = planShown(item, shownZ);
  const [remindAt, setRemindAt] = useState(shown.remindAt ?? "");
  const [status, setStatus] = useState<PlanStatus>(statusOf(item));
  const [priority, setPriority] = useState<Priority>(item.priority ?? "medium");
  const [time, setTime] = useState(shown.time ?? "");
  const [start, setStart] = useState(shown.start ?? "");
  const [repeat, setRepeat] = useState<Repeat | "">(item.repeat ?? "");
  const [followUp, setFollowUp] = useState(item.followUp ?? "");
  const [duration, setDuration] = useState(item.durationMin ? String(item.durationMin) : "");
  const [category, setCategory] = useState(item.category ?? "");
  const [goalId, setGoalId] = useState(item.goalId ?? "");
  const [notes, setNotes] = useState(item.notes ?? "");
  const [actions, setActions] = useState<ActionItem[]>(item.actions ?? []);
  // Slice 138: a store run's list makes its own costs; the cost list here edits only the costs you add yourself.
  const [costs, setCosts] = useState<PlanCost[]>((item.costs ?? []).filter((c) => !isBuyCost(c)));
  const [storeRun, setStoreRun] = useState(!!item.storeRun);
  // Slice 143: receipts scanned into this store run; classes are learned from every receipt kept so far.
  const [receipts, setReceipts] = useState<Receipt[]>(item.receipts ?? []);
  const { ws } = useStore();
  const pastReceipts = [...(ws?.planItems ?? []), ...(ws?.windows ?? [])].flatMap((o) => o.receipts ?? []);
  const allCosts = purchaseCosts([...costs, ...(item.costs ?? []).filter(isBuyCost)], actions, storeRun, new Date().toISOString());
  const noteLines = notes.split(/\r?\n/).filter((l) => l.trim()).length;
  const [alerts, setAlerts] = useState<number[]>(item.alerts ?? (item.remindAt && item.due ? [] : [0]));
  const [windowId, setWindowId] = useState(item.windowId ?? "");
  // A window that day, or a week / month / year window covering it (slice 44).
  const dayWindows = due ? windows.filter((w) => !w.closed && !w.rest && w.category !== "sleep" && (w.level ? w.start.slice(0, 10) <= due && due < w.end.slice(0, 10) : w.date === due))
    .sort((a, b) => Number(!!a.level) - Number(!!b.level) || a.start.localeCompare(b.start)) : [];
  const winOk = dayWindows.some((w) => w.id === windowId);
  const [msg, setMsg] = useState<string | null>(null);
  // Slice 150: time as currency: the plan's kind of time, your multiplier and what it is worth to you.
  const [tk, setTk] = useState<TimeKind | "">(item.timeKind ?? "");
  const [multS, setMultS] = useState(item.mult !== undefined ? String(item.mult) : "");
  const [worthS, setWorthS] = useState(item.worthMinor ? (item.worthMinor / 100).toFixed(2) : "");
  const guess = timeKindOf({ text }, windows.find((w) => w.id === windowId) ?? inWin);
  const multN = multS.trim() ? Number(multS) : undefined, worthN = worthS.trim() ? Math.round(Number(worthS) * 100) : undefined;
  const timeProblem = timeFieldsProblem({ mult: multN, worthMinor: worthN });
  const draft0: PlanItem = { ...item, timeKind: tk || undefined, mult: multN, worthMinor: worthN || undefined, ...(starter.trim() || item.habit ? { habit: { ...item.habit, starter: starter.trim() || undefined } } : {}), text: text.trim() || (north?.title ?? ""), kind, due: due || undefined, remindAt: remindAt || undefined, status, done: status === "done",
    priority, time: time || undefined, start: start || undefined, repeat: repeat || undefined, followUp: status === "waiting" ? followUp.trim() || undefined : undefined,
    ...(repeat !== (item.repeat ?? "") ? { repeatNext: undefined } : {}), durationMin: Number(duration) > 0 ? Math.round(Number(duration)) : undefined,
    category: category.trim() || undefined, notes: notes.trim() || undefined, actions: actions.length ? actions : undefined, receipts: receipts.length ? receipts : undefined, costs: allCosts.length ? allCosts : undefined, storeRun: storeRun || undefined, alerts, windowId: winOk ? windowId : undefined, goalId: goals.some((g) => g.id === goalId) ? goalId : undefined };
  const useZ = tz ?? (inWin && windowId === inWin.id ? inWin.tz : undefined);
  const draft: PlanItem = useZ ? { ...planInZone(draft0, useZ), tz, tzNo: tzNo.length ? tzNo : undefined } : { ...draft0, tz: undefined, tzNo: tzNo.length ? tzNo : undefined };
  const zoneHint = suggestZone({ tz, tzNo: [...tzNo, ...(inWin?.tz ? [inWin.tz.city] : [])] }, [text], homeZone(), draft.remindAt ?? `${draft.due ?? today}T${draft.start ?? "12:00"}`);
  const empty = !draft.text;
  const close = () => { if (isNew && empty) onDelete(); else onClose(); };

  // Reminders: the share sheet (choose Reminders) needs no setup. A web app cannot write to
  // Reminders directly; only the optional Shortcut can add one without a tap.
  const toReminders = async () => {
    const t = reminderText(draft);
    try {
      if (navigator.share) { await navigator.share({ text: t }); setMsg("If Reminders was not in the list, swipe the app row left, tap More, and turn on Reminders."); return; }
      await navigator.clipboard.writeText(t); setMsg("Copied. Paste it into a new reminder.");
    } catch (e) { if ((e as Error)?.name !== "AbortError") setMsg("Sharing is not available here. Use Add to Calendar instead."); }
  };
  const target = planTarget(draft);
  const ics = !!target;
  const toCalendar = async () => {
    if (!target) return;
    const m = await shareCalendar([target], draft.text || "plan");
    if (m) setMsg(m);
  };

  return (
    <Modal open onClose={close} title={north ? north.title : isNew ? "New plan" : "Plan"}>
      <form className="grid" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); if (!empty && !timeProblem) onSave(draft); }}>
        {north ? <p className="muted">{north.sub} · live from your workspace</p>
          : <label className="field">Text<textarea data-autofocus rows={4} maxLength={PLAN_MAX} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write anything" /></label>}
        {!north && <section className="sheet-actions" aria-label="Action items" data-testid="sheet-actions">
          <h3 className="small muted" style={{ margin: 0 }}>{storeRun ? "🛒 Store run · things to buy and their prices" : "📝 Action items · things to bring up or do"}</h3>
          <button type="button" className={`chip store-run-toggle${storeRun ? " on" : ""}`} aria-pressed={storeRun} data-testid="store-run-toggle" onClick={() => setStoreRun(!storeRun)}>🛒 Store run{storeRun ? " ✓" : ""}</button>
          {storeRun && <p className="small store-run-sum" style={{ margin: 0 }} data-testid="store-run-sum">{storeRunLine(actions)}</p>}
          {storeRun && <ScanReceipt past={pastReceipts} onApprove={(r) => { setReceipts([...receipts, r]); setActions([...actions, ...receiptItems(r, new Date().toISOString())]); }} />}
          <ActionList list={actions} onChange={setActions} name={text.trim() || "this plan"} storeRun={storeRun} />
        </section>}
        {!north && <section className="sheet-costs" aria-label="Cost" data-testid="sheet-costs">
          <h3 className="small muted" style={{ margin: 0 }}>💵 Cost · what this plan cost or will cost</h3>
          <CostList list={costs} onChange={setCosts} planText={text} />
        </section>}
        {!north && <section className="sheet-time" aria-label="Time as currency" data-testid="sheet-time">
          <h3 className="small muted" style={{ margin: 0 }}>⏱ Time · its kind, how productive, what it is worth</h3>
          <div className="sheet-time-row">
            <label className="field">Kind of time<select data-testid="sheet-time-kind" value={tk} onChange={(e) => setTk(e.target.value as TimeKind | "")}>
              <option value="">{`Guess: ${kindInfo(guess.kind).label}`}</option>
              {TIME_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}{k.id === "recovery" ? " (apart)" : ` · ${fmtMult(k.mult)}`}</option>)}</select></label>
            <label className="field">Multiplier ×<input data-testid="sheet-time-mult" inputMode="decimal" value={multS} onChange={(e) => setMultS(e.target.value)}
              placeholder={(tk || guess.kind) === "recovery" ? "—" : String(kindInfo(tk || guess.kind).mult)} disabled={(tk || guess.kind) === "recovery"} /></label>
            <label className="field">Worth to you $<input data-testid="sheet-time-worth" inputMode="decimal" value={worthS} onChange={(e) => setWorthS(e.target.value)} placeholder="optional" /></label>
          </div>
          <p className="small muted" style={{ margin: 0 }} data-testid="sheet-time-line">{timeProblem ?? ((tk || guess.kind) === "recovery"
            ? "Recovery is counted apart: it never uses up productive time."
            : `Effective time = time worked × ${fmtMult(multOf({ mult: multN }, tk || guess.kind))}${Number(duration) > 0 ? ` · planned ${fmtDur(Number(duration))} = ${fmtDur(Number(duration) * multOf({ mult: multN }, tk || guess.kind))} effective` : ""}.`)}</p>
        </section>}
        {!north && kind === "task" && <StarterField id="sheet-starter" text={text} value={starter} onChange={setStarterText} />}
        {!north && <div className="controls" role="radiogroup" aria-label="Card type">
          <label className="check"><input type="radio" name="kind" checked={kind === "note"} onChange={() => setKind("note")} /> Sticky note</label>
          <label className="check"><input type="radio" name="kind" checked={kind === "task"} onChange={() => setKind("task")} /> Task with checkbox</label>
        </div>}
        <fieldset className="plan-prio" aria-label="Priority"><legend className="small muted">Priority</legend>
          {PRIORITIES.map((p) => (
            <label key={p.id} className="check"><input type="radio" name="priority" checked={priority === p.id} onChange={() => setPriority(p.id)} />
              <span className="dot" style={{ background: p.color }} /> {p.label}</label>))}
        </fieldset>
        {!north && <ZoneBar what="plan" tz={tz} start={draft.remindAt ?? (draft.due && draft.start ? `${draft.due}T${draft.start}` : undefined)} suggestion={zoneHint}
          onUse={setTz} onNo={(c) => setTzNo([...tzNo, c])} onClear={() => setTz(undefined)} />}
        {!north && !tz && useZ && <p className="small muted" data-testid="tz-follows">🌐 Times here are {useZ.city} time, like its window.</p>}
        <div className="grid g2" style={{ gap: 12 }}>
          <div className="field">
            <label className="field">Day (change it to move the plan)<input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
            <div className="controls plan-quickmove">
              <button type="button" className="chip" onClick={() => setDue(today)}>Today</button>
              <button type="button" className="chip" onClick={() => setDue(addDays(today, 1))}>Tomorrow</button>
              <button type="button" className="chip" onClick={() => setDue(addDays(mondayOf(today), 7))}>Next Monday</button>
            </div>
          </div>
          <label className="field">Starts<input type="time" value={start} onChange={(e) => { setDuration(followSpan(duration, start, time, e.target.value, time)); setStart(e.target.value); }} /></label>
          <label className="field">Finish or deadline<input type="time" value={time} onChange={(e) => { setDuration(followSpan(duration, start, time, start, e.target.value)); setTime(e.target.value); }} /></label>
          <label className="field">Remind me at<input type="datetime-local" value={remindAt} onChange={(e) => setRemindAt(e.target.value)} /></label>
          <label className="field">Duration (minutes)<input type="number" min={0} step={1} inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="e.g. 30" /></label>
          {due && <label className="field">Window<select data-testid="plan-window" value={winOk ? windowId : ""} onChange={(e) => setWindowId(e.target.value)}>
            <option value="">{due === today ? "Auto: the next window when it starts" : "Auto: a window on the day"}</option>
            {dayWindows.map((w) => <option key={w.id} value={w.id}>{w.level ? `${w.title} · whole ${w.level === "span" ? "range" : w.level}` : `${w.start.slice(11)}–${w.end.slice(11)} · ${w.title}`}</option>)}
          </select></label>}
          <label className="field">Repeat<select value={repeat} data-testid="plan-repeat" onChange={(e) => setRepeat(e.target.value as Repeat | "")}>
            <option value="">Does not repeat</option>{REPEATS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
          <label className="field">Category<input value={category} list="plan-categories" onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Money, Travel, Health" maxLength={30} /></label>
          {goals.length > 0 && <label className="field">Counts toward<select value={goalId} data-testid="plan-goal" onChange={(e) => setGoalId(e.target.value)}>
            <option value="">No goal</option>{goals.map((g) => <option key={g.id} value={g.id}>{g.effort?.kind === "label" ? `Label: ${g.name}` : g.name}</option>)}</select></label>}
        </div>
        <AlertPicker value={alerts} onChange={setAlerts} target={target} label={draft.due ? (draft.time ? "Remind me before the deadline" : "Remind me before the day (09:00)") : "Remind me"} testid="plan-alerts" />
        <datalist id="plan-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        {!north && <label className="field">Notes<textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Details, links, addresses" /></label>}
        {!north && noteLines > 0 && <button type="button" className="btn" data-testid="notes-to-actions"
          onClick={() => { setActions(addActions(actions, notes, new Date().toISOString(), () => crypto.randomUUID())); setNotes(""); }}>
          📝 Turn {noteLines === 1 ? "this line" : `these ${noteLines} lines`} into action items</button>}
        {!north && <WorkLog item={item} today={today} now={now} onEdit={onEditSession} />}
        <fieldset className="plan-prio" aria-label="Status"><legend className="small muted">Status</legend>
          {STATUSES.map((x) => (
            <label key={x.id} className="check"><input type="radio" name="status" checked={status === x.id} onChange={() => setStatus(x.id)} /> {x.label}</label>))}
        </fieldset>
        {status === "waiting" && <label className="field">Waiting on<input value={followUp} maxLength={120} onChange={(e) => setFollowUp(e.target.value)} placeholder="e.g. reply from BCF" /></label>}
        <div className="controls">
          <button className="btn primary" type="submit" disabled={empty || !!timeProblem}>Save</button>
          {onMove && !isNew && <button className="btn" type="button" disabled={empty} data-testid="plan-move" onClick={() => onMove(draft)}>Move or follow up…</button>}
          <button className="btn" type="button" disabled={empty} onClick={() => void toReminders()} data-testid="plan-to-reminders">Add to Reminders</button>
          <button className="btn" type="button" disabled={empty || !ics} onClick={() => void toCalendar()} data-testid="plan-to-calendar"
            title={ics ? undefined : "Give it a day or a reminder time first"}>{`Add to Calendar${target?.alerts.length || target?.extraAt ? ` · ${nudges(target).length} alert${nudges(target).length === 1 ? "" : "s"}` : ""}`}</button>
          <button className="btn ghost danger" type="button" onClick={onDelete}>Delete plan</button>
        </div>
        {msg && <p className="small muted" role="status">{msg}</p>}
        <details className="small muted"><summary>Adding to Reminders and Calendar</summary>
          <p><strong>Add to Reminders</strong> opens the share sheet: choose Reminders. No setup. If Reminders is not in the row of apps, swipe it left, tap More, and turn Reminders on once.</p>
          <p><strong>Add to Calendar</strong> adds the plan and one short alert event per reminder you picked, each titled in NORTH's style (for example “◆ Pay rent · in 3 days”), so your iPhone notifies you even when NORTH is closed. Tap Add All when Calendar opens. While NORTH is open it also notifies you itself.</p>
          <p>Prefer one tap with the reminder time filled in? Make a Shortcut once in the Shortcuts app: new shortcut → “Add New Reminder” using Shortcut Input → name it exactly “NORTH Reminder”. Then use{" "}
            <a href={shortcutURL(draft)} aria-disabled={empty} data-testid="plan-to-shortcut">Run my NORTH Reminder shortcut</a>. Without that shortcut, iOS says it is missing.</p>
        </details>
      </form>
    </Modal>
  );
}

export type Decision = { kind: "move"; date: string } | { kind: "done" } | { kind: "keep" };
/**
 * Choose a day for each plan, one by one or all at once. Used for the daily prompt about
 * unfinished plans from earlier days, and any time from a day or the notebook.
 */
export function Reschedule({ open, title, items, today, carry, onClose, onApply }: {
  open: boolean; title: string; items: PlanItem[]; today: string; carry: boolean; onClose: () => void; onApply: (d: Array<[string, Decision]>) => void;
}) {
  const start = carry ? "today" : "keep";
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [dates, setDates] = useState<Record<string, string>>({});
  const [allDay, setAllDay] = useState("");
  useEffect(() => { if (open) { setChoice({}); setDates({}); setAllDay(""); } }, [open]);
  const all = (c: string) => setChoice(Object.fromEntries(items.map((i) => [i.id, c])));
  const decision = (i: PlanItem): Decision => {
    const c = choice[i.id] ?? start;
    if (c === "today") return { kind: "move", date: today };
    if (c === "tomorrow") return { kind: "move", date: addDays(today, 1) };
    if (c === "pick") return dates[i.id] ? { kind: "move", date: dates[i.id]! } : { kind: "keep" };
    return c === "done" ? { kind: "done" } : { kind: "keep" };
  };
  const changes = items.filter((i) => { const d = decision(i); return d.kind !== "keep" ? !(d.kind === "move" && d.date === i.due) : carry; }).length;
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <div className="grid" style={{ gap: 12 }} data-testid="plan-carry">
        <p className="muted">{carry
          ? "These plans from earlier days are not done. Choose a day for each, mark it done, or leave it where it is."
          : "Choose a new day for each plan, or set them all at once. Plans you leave on Keep stay where they are."}</p>
        <div className="controls">
          <span className="small muted">All:</span>
          <button type="button" className="chip" onClick={() => all("today")}>Today</button>
          <button type="button" className="chip" onClick={() => all("tomorrow")}>Tomorrow</button>
          <button type="button" className="chip" onClick={() => all("keep")}>{carry ? "Leave" : "Keep"}</button>
          <label className="chip"><span className="sr-only">Move all to a day</span>
            <input type="date" aria-label="Move all to a day" value={allDay} onChange={(e) => {
              const v = e.target.value; setAllDay(v); if (!v) return;
              setChoice(Object.fromEntries(items.map((i) => [i.id, "pick"]))); setDates(Object.fromEntries(items.map((i) => [i.id, v])));
            }} /></label>
        </div>
        <ul className="plan-rows">
          {items.map((i) => (
            <li key={i.id} className="plan-row carry" data-testid="plan-carry-row">
              <span className="plan-row-main">
                <span className="plan-row-title"><span className="dot" style={{ background: prioColor(i.priority) }} aria-hidden="true" />{i.text}</span>
                <span className="small muted">{prettyDate(i.due!, true)} · {STATUSES.find((x) => x.id === statusOf(i))!.label}</span>
              </span>
              <span className="controls">
                <select aria-label={`Where should ${i.text} go`} value={choice[i.id] ?? start} onChange={(e) => setChoice((c) => ({ ...c, [i.id]: e.target.value }))}>
                  <option value="keep">{carry ? "Leave on its day" : `Keep on ${prettyDate(i.due!)}`}</option>
                  <option value="today">Move to today</option>
                  <option value="tomorrow">Move to tomorrow</option>
                  <option value="pick">Pick a day…</option>
                  <option value="done">Mark done</option>
                </select>
                {choice[i.id] === "pick" && <input type="date" aria-label={`Day for ${i.text}`} value={dates[i.id] ?? ""}
                  onChange={(e) => setDates((d) => ({ ...d, [i.id]: e.target.value }))} />}
              </span>
            </li>
          ))}
        </ul>
        <div className="controls">
          <button type="button" className="btn primary" onClick={() => onApply(items.map((i) => [i.id, decision(i)]))}>{changes ? `Apply ${changes} change${changes === 1 ? "" : "s"}` : "Apply"}</button>
          <button type="button" className="btn ghost" onClick={onClose}>{carry ? "Decide later" : "Cancel"}</button>
        </div>
      </div>
    </Modal>
  );
}


const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dayLabel = (d: string) => new Date(`${d}T12:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
/**
 * Move or follow up (slice 42): any day (later today, tomorrow, a weekday, next week, a date or Later), an
 * optional time, "waiting on someone" with what it waits on, and a reminder at the new time.
 */
export function MoveSheet({ item, today, now, windows, onClose, onMove }: {
  item: PlanItem; today: string; now: string; windows: TimeWindow[]; onClose: () => void; onMove: (t: MoveTarget) => void;
}) {
  const soon = (() => { const m = +now.slice(11, 13) * 60 + +now.slice(14, 16) + 60; const r = Math.ceil(m / 30) * 30; return r < 22 * 60 ? `${String(Math.floor(r / 60)).padStart(2, "0")}:${String(r % 60).padStart(2, "0")}` : null; })();
  const [date, setDate] = useState<string | null>(addDays(today, 1));
  const [start, setStart] = useState(item.start ?? "");
  const [waiting, setWaiting] = useState(statusOf(item) === "waiting");
  const [followUp, setFollowUp] = useState(item.followUp ?? "");
  const [remind, setRemind] = useState(true);
  const days = Array.from({ length: 6 }, (_, k) => addDays(today, k + 2));
  const nextWeek = addDays(mondayOf(today), 7);
  const at = date && start ? `${date}T${start}` : null;
  const into = at ? windows.find((w) => !w.closed && !w.rest && !w.level && w.category !== "sleep" && w.date === date && w.start <= at && at < w.end) : undefined;
  const pick = (d: string | null, t?: string) => { setDate(d); if (t !== undefined) setStart(t); };
  const chip = (label: string, d: string | null, t?: string, testid?: string) => (
    <button type="button" className="chip" aria-pressed={date === d && (t === undefined || start === t)} data-testid={testid} onClick={() => pick(d, t)}>{label}</button>);
  return (
    <Modal open onClose={onClose} title={`Move “${item.text}”`}>
      <div className="grid" style={{ gap: 12 }} data-testid="move-sheet">
        <div className="controls move-days" role="group" aria-label="Day">
          {soon && chip(`Later today ${soon}`, today, soon)}
          {chip("Tomorrow", addDays(today, 1))}
          {days.map((d) => chip(`${WD[new Date(`${d}T12:00`).getDay()]} ${+d.slice(8)}`, d))}
          {!days.includes(nextWeek) && chip("Next week", nextWeek)}
          {chip("Later · no date", null)}
        </div>
        <div className="grid g2" style={{ gap: 10 }}>
          <label className="field">Day<input type="date" aria-label="Day" value={date ?? ""} onChange={(e) => setDate(e.target.value || null)} /></label>
          <label className="field">Time (optional)<input type="time" aria-label="Time" value={start} disabled={!date} onChange={(e) => setStart(e.target.value)} /></label>
        </div>
        <label className="check"><input type="checkbox" checked={waiting} onChange={(e) => setWaiting(e.target.checked)} data-testid="move-waiting" /> Waiting on someone · follow up then</label>
        {waiting && <label className="field">Waiting on<input value={followUp} maxLength={120} onChange={(e) => setFollowUp(e.target.value)} placeholder="e.g. reply to my follow-up email" /></label>}
        <label className="check"><input type="checkbox" checked={remind && !!date} disabled={!date} onChange={(e) => setRemind(e.target.checked)} data-testid="move-remind" /> Remind me {date ? `${dayLabel(date)} at ${start || "09:00"}` : "(give it a day)"}</label>
        <p className="small muted" data-testid="move-preview">{date ? `Moves to ${dayLabel(date)}${start ? ` at ${start}` : ", any time"}${into ? ` · into ${into.title} (${into.start.slice(11)}–${into.end.slice(11)})` : ""}.` : "Moves to Later, with no day."}</p>
        <div className="controls">
          <button type="button" className="btn primary" data-testid="move-go" onClick={() => onMove({ date, ...(start && date ? { start } : {}), waiting, followUp, remind: remind && !!date })}>Move</button>
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}
