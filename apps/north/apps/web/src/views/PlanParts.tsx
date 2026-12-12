import { useEffect, useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import {
  addDays, mondayOf, shortcutURL, reminderText, planTarget, nudges, PRIORITIES, STATUSES, statusOf, withStatus, movePlans, snapshot,
  type PlanItem, type PlanStatus, type Priority, type NorthRef, type TimeWindow,
} from "@north/domain";
import { AlertPicker, shareCalendar } from "../components/Alerts.tsx";
import { Modal } from "../components/ui.tsx";
import { usd0 } from "../fmt.ts";
import { prettyDate } from "../time.ts";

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
    else if (d.kind === "done") next = next.map((i) => (i.id === id ? withStatus(i, "done") : i));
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

export function PlanSheet({ item, isNew, windows, north, categories, today, onClose, onSave, onDelete }: {
  item: PlanItem; isNew: boolean; today: string; windows: TimeWindow[]; north?: { title: string; sub: string }; categories: string[];
  onClose: () => void; onSave: (next: PlanItem) => void; onDelete: () => void;
}) {
  const [text, setText] = useState(item.text);
  const [kind, setKind] = useState(item.kind);
  const [due, setDue] = useState(item.due ?? "");
  const [remindAt, setRemindAt] = useState(item.remindAt ?? "");
  const [status, setStatus] = useState<PlanStatus>(statusOf(item));
  const [priority, setPriority] = useState<Priority>(item.priority ?? "medium");
  const [time, setTime] = useState(item.time ?? "");
  const [duration, setDuration] = useState(item.durationMin ? String(item.durationMin) : "");
  const [category, setCategory] = useState(item.category ?? "");
  const [notes, setNotes] = useState(item.notes ?? "");
  const [alerts, setAlerts] = useState<number[]>(item.alerts ?? (item.remindAt && item.due ? [] : [0]));
  const [windowId, setWindowId] = useState(item.windowId ?? "");
  const dayWindows = due ? windows.filter((w) => w.date === due && !w.closed && !w.rest && w.category !== "sleep").sort((a, b) => a.start.localeCompare(b.start)) : [];
  const winOk = dayWindows.some((w) => w.id === windowId);
  const [msg, setMsg] = useState<string | null>(null);
  const draft: PlanItem = { ...item, text: text.trim() || (north?.title ?? ""), kind, due: due || undefined, remindAt: remindAt || undefined, status, done: status === "done",
    priority, time: time || undefined, durationMin: Number(duration) > 0 ? Math.round(Number(duration)) : undefined,
    category: category.trim() || undefined, notes: notes.trim() || undefined, alerts, windowId: winOk ? windowId : undefined };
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
      <form className="grid" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); if (!empty) onSave(draft); }}>
        {north ? <p className="muted">{north.sub} · live from your workspace</p>
          : <label className="field">Text<textarea data-autofocus rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write anything" /></label>}
        {!north && <div className="controls" role="radiogroup" aria-label="Card type">
          <label className="check"><input type="radio" name="kind" checked={kind === "note"} onChange={() => setKind("note")} /> Sticky note</label>
          <label className="check"><input type="radio" name="kind" checked={kind === "task"} onChange={() => setKind("task")} /> Task with checkbox</label>
        </div>}
        <fieldset className="plan-prio" aria-label="Priority"><legend className="small muted">Priority</legend>
          {PRIORITIES.map((p) => (
            <label key={p.id} className="check"><input type="radio" name="priority" checked={priority === p.id} onChange={() => setPriority(p.id)} />
              <span className="dot" style={{ background: p.color }} /> {p.label}</label>))}
        </fieldset>
        <div className="grid g2" style={{ gap: 12 }}>
          <div className="field">
            <label className="field">Day (change it to move the plan)<input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
            <div className="controls plan-quickmove">
              <button type="button" className="chip" onClick={() => setDue(today)}>Today</button>
              <button type="button" className="chip" onClick={() => setDue(addDays(today, 1))}>Tomorrow</button>
              <button type="button" className="chip" onClick={() => setDue(addDays(mondayOf(today), 7))}>Next Monday</button>
            </div>
          </div>
          <label className="field">Deadline time<input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
          <label className="field">Remind me at<input type="datetime-local" value={remindAt} onChange={(e) => setRemindAt(e.target.value)} /></label>
          <label className="field">Duration (minutes)<input type="number" min={0} step={5} inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="e.g. 30" /></label>
          {due && <label className="field">Window<select data-testid="plan-window" value={winOk ? windowId : ""} onChange={(e) => setWindowId(e.target.value)}>
            <option value="">{due === today ? "Auto: the next window when it starts" : "Auto: a window on the day"}</option>
            {dayWindows.map((w) => <option key={w.id} value={w.id}>{w.start.slice(11)}–{w.end.slice(11)} · {w.title}</option>)}
          </select></label>}
          <label className="field">Category<input value={category} list="plan-categories" onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Money, Travel, Health" maxLength={30} /></label>
        </div>
        <AlertPicker value={alerts} onChange={setAlerts} target={target} label={draft.due ? (draft.time ? "Remind me before the deadline" : "Remind me before the day (09:00)") : "Remind me"} testid="plan-alerts" />
        <datalist id="plan-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        {!north && <label className="field">Notes<textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Details, links, addresses" /></label>}
        <fieldset className="plan-prio" aria-label="Status"><legend className="small muted">Status</legend>
          {STATUSES.map((x) => (
            <label key={x.id} className="check"><input type="radio" name="status" checked={status === x.id} onChange={() => setStatus(x.id)} /> {x.label}</label>))}
        </fieldset>
        <div className="controls">
          <button className="btn primary" type="submit" disabled={empty}>Save</button>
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

