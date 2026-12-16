import { useState } from "react";
import {
  aheadDate, aheadDays, budgetTotal, diffDays, usd, windowPlans, windowsAhead, aheadJumps, comingUp, daySlots, isRest, layoutDay, looseOn, membersOf, spansOn, statusOf, windowsOn,
  type PlanItem, type Routine, type Slot, type TimeWindow,
} from "@north/domain";
import { Modal } from "../components/ui.tsx";
import { SpanBanner, spanRange } from "./SpanBanner.tsx";

const hm = (stamp: string) => stamp.slice(11, 16);

/**
 * Upcoming (slice 68; Plan ahead from slice 62): New window first, then every window still ahead to open and change,
 * then pick tomorrow, a day this week or any date ahead and set that day's windows and plans.
 * Tapping a free slot or a window opens the window sheet NORTH already has.
 */
export function PlanAhead({ windows, items, routine, today, onClose, onSlot, onOpenWindow, onAdd, onCalendar }: {
  windows: readonly TimeWindow[]; items: readonly PlanItem[]; routine: Routine; today: string;
  onClose: () => void; onSlot: (slot: Slot) => void; onOpenWindow: (id: string) => void; onCalendar?: () => void;
  /** Add a plan typed for `day`; returns what to say. */
  onAdd: (text: string, day: string) => string | null;
}) {
  const days = aheadDays(today);
  const [day, setDay] = useState(days[0]!.date);
  const [picking, setPicking] = useState(false);
  const [pick, setPick] = useState(days[0]!.date);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const go = (d: string) => { setDay(d); setPick(d); setPicking(false); setMsg(null); };

  const dayWins = windowsOn(windows, day).filter((w) => !w.level);
  const entries = layoutDay(dayWins.filter((w) => !w.closed), daySlots(routine, day));
  const wins = entries.flatMap((e) => (e.kind === "window" ? [e.w] : []));
  const free = entries.flatMap((e) => (e.kind === "slot" && !e.slot.rest ? [e.slot] : []));
  const loose = looseOn(windows, items, day);
  const planned = dayWins.filter((w) => !isRest(w));
  const nPlans = items.filter((i) => i.due === day && !i.dropped && i.kind !== "north").length;
  const coming = comingUp(windows, items, today);
  const has = new Set(coming.map((c) => c.date));
  const label = aheadDate(day, today);
  const short = days.find((d) => d.date === day)?.label ?? label.split(",")[0]!;
  const ahead = windowsAhead(windows, today);
  const inDays = (d: string) => { const n = diffDays(d, today); return n <= 0 ? "now" : n === 1 ? "tomorrow" : `in ${n} days`; };
  const add = () => { const t = text.trim(); if (!t) return; setMsg(onAdd(t, day)); setText(""); };

  return (
    <Modal open onClose={onClose} title="Upcoming" className="ahead-dialog">
      <div className="ahead" data-testid="plan-ahead">
        {onCalendar && <button type="button" className="btn primary ahead-cal" data-testid="ahead-calendar" onClick={onCalendar}>+ New window · hours, days, weeks or months</button>}
        <section className="ahead-wins" aria-label="Windows ahead">
          <div className="ahead-head"><h3>Windows ahead</h3><span className="small muted">{ahead.length ? `${ahead.length} · tap to change` : ""}</span></div>
          {ahead.length === 0 ? <p className="small muted">None yet. Tap New window to make one.</p>
            : <ul className="ahead-up">{ahead.map((w) => { const span = w.level === "span", ps = windowPlans(w, [...items]), dn = ps.filter((i) => statusOf(i) === "done").length;
              return <li key={w.id}><button type="button" className="ahead-up-row" data-testid="ahead-span" onClick={() => onOpenWindow(w.id)} aria-label={`Open ${w.title}`}>
                <span><span className="ahead-when">{span && w.date <= today ? "now" : inDays(w.date)}</span><b>{w.title}</b>
                  <span className="small muted">{span ? spanRange(w) : `${aheadDate(w.date, today)} · ${hm(w.start)}–${hm(w.end)}`} · {dn} / {ps.length} tasks{w.budget?.on ? ` · ${usd(budgetTotal(w))}` : ""}</span></span>
                <span className="chev" aria-hidden="true">›</span></button></li>; })}</ul>}
        </section>
        <h3 className="ahead-sub">Plan a day ahead</h3>
        <div className="ahead-days" role="group" aria-label="Days ahead">
          {days.map((d) => (
            <button key={d.date} type="button" className={`ahead-chip${d.date === day && !picking ? " on" : ""}${has.has(d.date) ? " dot" : ""}`}
              aria-pressed={d.date === day && !picking} data-testid="ahead-day" onClick={() => go(d.date)} aria-label={`${aheadDate(d.date, today)}${has.has(d.date) ? ", planned" : ""}`}>
              <span>{d.label}</span><b>{d.day}</b>
            </button>))}
          <button type="button" className={`ahead-chip pick${picking || !days.some((d) => d.date === day) ? " on" : ""}`} aria-expanded={picking} data-testid="ahead-pick" onClick={() => setPicking((x) => !x)}>
            <span>{days.some((d) => d.date === day) ? "Pick a" : `${label.split(", ")[1]!.split(" ")[0]}${day.slice(0, 4) === today.slice(0, 4) ? "" : ` ${day.slice(2, 4)}`}`}</span><b className="pick-b">{days.some((d) => d.date === day) ? "date…" : +day.slice(8)}</b>
          </button>
        </div>

        {picking && <section className="ahead-picker" data-testid="ahead-picker" aria-label="Pick a date">
          <div className="ahead-jumps">{aheadJumps(today).map((j) => <button key={j.label} type="button" className="chip" onClick={() => go(j.date)}>{j.label}</button>)}</div>
          <form className="ahead-row" onSubmit={(e) => { e.preventDefault(); if (pick > today) go(pick); }}>
            <input type="date" aria-label="Date ahead" data-testid="ahead-date" value={pick} min={days[0]!.date} onChange={(e) => setPick(e.target.value)} />
            <button type="submit" className="btn primary" disabled={!pick || pick <= today}>Open</button>
          </form>
        </section>}

        <div className="ahead-head">
          <h3 data-testid="ahead-title">{label}</h3>
          <span className="small muted" data-testid="ahead-sum">{planned.length ? `${planned.length} window${planned.length === 1 ? "" : "s"} · ` : ""}{nPlans} plan{nPlans === 1 ? "" : "s"}</span>
        </div>

        {spansOn(windows, day).map((w) => <SpanBanner key={w.id} w={w} date={day} items={[...items]} onOpen={() => onOpenWindow(w.id)} />)}

        {wins.length > 0 ? <ol className="ahead-list" aria-label={`${label}: windows`}>
          {wins.map((w) => {
            const mem = membersOf(w, items);
            return <li key={w.id}><span className="ahead-t">{hm(w.start)}</span>
              <button type="button" className={`ahead-win${isRest(w) ? " rest" : ""}`} data-testid="ahead-window" onClick={() => onOpenWindow(w.id)} aria-label={`Open ${w.title}`}>
                <span className="ahead-win-h"><b>{w.title}</b><span className="small muted">{hm(w.start)}–{hm(w.end)}</span></span>
                {mem.length > 0 ? <ul className="ahead-plans">{mem.map((i) => <li key={i.id} className={statusOf(i) === "done" ? "done" : ""}>{i.text}</li>)}</ul>
                  : !isRest(w) && <span className="small muted">No plans yet · tap to add</span>}
              </button></li>;
          })}
        </ol> : <p className="small muted ahead-empty">No windows on this day yet. Pick a free time below to set one.</p>}

        {free.length > 0 && <section className="ahead-free-wrap" aria-label="Free time">
          <h3 className="small muted">Free time · tap to set a window</h3>
          <div className="ahead-free-grid">{free.map((sl) => (
            <button key={sl.start} type="button" className="ahead-free" data-testid="ahead-slot" onClick={() => onSlot(sl)} aria-label={`Set a window on ${label} ${hm(sl.start)} to ${hm(sl.end)}`}>
              <b>{hm(sl.start)}</b><span>to {hm(sl.end)}</span></button>))}</div>
        </section>}

        {loose.length > 0 && <section className="ahead-loose" data-testid="ahead-loose">
          <h3 className="small muted">Not in a window yet · {loose.length}</h3>
          <ul>{loose.map((i) => <li key={i.id}>{i.text}{i.start ? <span className="small muted"> · {i.start}</span> : i.time ? <span className="small muted"> · by {i.time}</span> : null}</li>)}</ul>
        </section>}

        <form className="ahead-row" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input aria-label={`New plan for ${label}`} data-testid="ahead-input" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} placeholder={`Add a plan for ${short}…`} />
          <button type="submit" className="btn primary" disabled={!text.trim()}>Add</button>
        </form>
        {msg && <p className="small muted" role="status" data-testid="ahead-msg">{msg}</p>}

        <section className="ahead-coming" aria-label="Coming up">
          <div className="ahead-head"><h3>Coming up</h3><span className="small muted">{coming.length ? `${coming.length} day${coming.length === 1 ? "" : "s"}` : ""}</span></div>
          {coming.length === 0 ? <p className="small muted">Nothing planned ahead yet. Pick a day above to start.</p>
            : <ul className="ahead-up">{coming.map((c) => (
              <li key={c.date}><button type="button" className={`ahead-up-row${c.date === day ? " on" : ""}`} data-testid="ahead-coming" onClick={() => go(c.date)}>
                <span><span className="ahead-when">{c.when}</span><b>{c.label}</b><span className="small muted">{c.summary}</span></span><span className="chev" aria-hidden="true">›</span>
              </button></li>))}</ul>}
        </section>
      </div>
    </Modal>
  );
}
