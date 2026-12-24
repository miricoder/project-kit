/**
 * Overlapping windows (slice 51) and time as currency (slice 52): the overlap note and labels, the combine
 * preview, the time wallet with its offer, the reward and spend sheets, and the end-of-day summary.
 */
import { useState } from "react";
import {
  addDays, addMin, canCombine, membersOf, minutesBetween, onTimeDay, statusOf, unionMinutes, windowOrder, windowRelations, plannedMinutes, fmtMin,
  restLength, restTaken, type RestOutcome,
  type AlertTarget, type Ledger, type PlanItem, type Relation, type RewardChoice, type TimeWindow,
} from "@north/domain";
import { Modal } from "../components/ui.tsx";
import { Tip } from "../components/Tip.tsx";

const time = (stamp: string) => stamp.slice(11, 16);
const short = (t: string, n = 40) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
const m = (x: number) => fmtMin(Math.max(0, Math.round(x)));
const signed = (x: number) => (x >= 0 ? `+${m(x)}` : `−${m(-x)}`);

// ---------------------------------------------------------------- overlaps
/** The words for a relation, always with a word as well as a colour. */
export function relationText(r: Relation): { icon: string; text: string; cls: string } {
  const name = short(r.other.title, 30);
  if (r.kind === "inside") return { icon: "◧", text: `Inside ${name}`, cls: "rel-inside" };
  if (r.kind === "holds") return { icon: "◧", text: `Holds ${name}`, cls: "rel-inside" };
  if (r.kind === "overlap") return { icon: "⚠", text: `Overlaps ${name} · ${m(r.minutes)}`, cls: "rel-overlap" };
  return { icon: "↔", text: `${m(r.minutes)} after ${name}`, cls: "rel-near" };
}
/** Labels on a window row; a Combine chip when the clash can be combined. */
export function OverlapLabels({ w, windows, now, onCombine }: { w: TimeWindow; windows: readonly TimeWindow[]; now?: string; onCombine: (other: TimeWindow) => void }) {
  const rel = windowRelations(w, windows, now);
  if (!rel.length) return null;
  const pair = rel.find((r) => r.kind !== "near" && canCombine(w, r.other));
  return (
    <span className="rel-labels" data-testid="overlap-labels">
      {rel.slice(0, 2).map((r) => { const t = relationText(r); return <span key={r.other.id} className={`rel-chip ${t.cls}`} data-testid="overlap-label"><span aria-hidden="true">{t.icon}</span> {t.text}</span>; })}
      {pair && <button type="button" className="chip rel-combine" data-testid="combine-open" onClick={() => onCombine(pair.other)} aria-label={`Combine ${w.title} with ${pair.other.title}`}>Combine?</button>}
    </span>
  );
}
/** The warning in a window or start sheet: never blocks saving. */
export function OverlapNote({ draft, windows, items, actions }: { draft: TimeWindow; windows: readonly TimeWindow[]; items: readonly PlanItem[]; actions?: React.ReactNode }) {
  const rel = windowRelations(draft, windows.filter((w) => w.id !== draft.id));
  const clash = rel.find((r) => r.kind !== "near"), near = rel.find((r) => r.kind === "near");
  if (!clash && !near) return null;
  if (!clash) return <p className="small rel-near-note" data-testid="overlap-note"><span aria-hidden="true">↔</span> {relationText(near!).text}. Close, not a problem.</p>;
  const o = clash.other, n = membersOf(o, items).length;
  const head = clash.kind === "inside" ? `Inside ${short(o.title)}` : clash.kind === "holds" ? `Holds ${short(o.title)}` : `Overlaps ${short(o.title)} by ${m(clash.minutes)}`;
  return (
    <div className={`callout rel-callout ${clash.kind === "overlap" ? "rel-overlap" : "rel-inside"}`} role="status" data-testid="overlap-note">
      <strong><span aria-hidden="true">{clash.kind === "overlap" ? "⚠" : "◧"}</span> {head}</strong>
      <span className="small">{short(o.title)} runs {time(o.start)}–{time(o.end)} with {n} plan{n === 1 ? "" : "s"}. You can still save. Overlapping time is counted once.</span>
      {actions}
    </div>
  );
}
/** Combine preview: what the one window will be, its plans in order, and the numbers. */
export function CombineSheet({ a, b, items, now, onCombine, onKeep, onClose }: { a: TimeWindow; b: TimeWindow; items: readonly PlanItem[]; now: string; onCombine: () => void; onKeep: () => void; onClose: () => void }) {
  const [x, y] = [a, b].sort((p, q) => p.start.localeCompare(q.start) || p.createdAt.localeCompare(q.createdAt));
  const mx = windowOrder(membersOf(x!, items)), my = windowOrder(membersOf(y!, items));
  const start = x!.start < y!.start ? x!.start : y!.start, end = x!.end > y!.end ? x!.end : y!.end;
  const total = unionMinutes([{ start, end }]);
  const todo = [...mx, ...my].filter((i) => statusOf(i) !== "done").reduce((s, i) => s + plannedMinutes(i), 0);
  const leftNow = Math.max(0, minutesBetween(now.slice(0, 16) > start ? now.slice(0, 16) : start, end));
  return (
    <Modal open onClose={onClose} title="Combine 2 windows?">
      <div className="grid" style={{ gap: 12 }} data-testid="combine-sheet">
        <ul className="combine-from">
          {[x!, y!].map((w) => <li key={w.id}>{w.title} · {time(w.start)}–{time(w.end)} · {membersOf(w, items).length} plans</li>)}
        </ul>
        <p className="combine-into" data-testid="combine-into"><strong>{x!.title} · {time(start)}–{time(end)} · {mx.length + my.length} plans</strong></p>
        <ol className="combine-plans" data-testid="combine-plans">
          {[...mx, ...my].map((i) => <li key={i.id}><span className="ptext">{i.text}</span>{my.includes(i) ? <span className="small muted"> · from {short(y!.title, 30)}</span> : null}{i.clock && !i.clock.out && statusOf(i) !== "done" ? <span className="small clock-on"> · running since {time(i.clock.in)}</span> : null}</li>)}
        </ol>
        <p className="small muted" data-testid="combine-numbers">Kept: every plan, its order, priority, 2-minute start and clock. Window time {m(total)} (counted once). {m(todo)} still to do and {m(leftNow)} left{now.slice(0, 16) > start ? " from now" : ""}, so {signed(leftNow - todo)} of slack.</p>
        <div className="controls">
          <button type="button" className="btn primary" data-testid="combine-go" onClick={onCombine}>Combine</button>
          <button type="button" className="btn" data-testid="combine-keep" onClick={onKeep}>Keep both</button>
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- the time wallet
/** Design A: the time bank, four numbers, and the window's offer (or the race you said yes to). */
export function Wallet({ l, windows, now, onOffer, onDecline, onSpend }: { l: Ledger; windows: readonly TimeWindow[]; now: string; onOffer: () => void; onDecline: () => void; onSpend: () => void }) {
  const [why, setWhy] = useState(false);
  const racing = windows.find((w) => w.offer?.status === "accepted" && w.date === now.slice(0, 10));
  const reward = racing?.offer?.rewardId ? windows.find((w) => w.id === racing.offer!.rewardId) : undefined;
  const parts = [l.banked && `${m(l.banked)} banked by finishing early`, l.extras && `${m(l.extras)} from extra plans`, l.rewards && `${m(l.rewards)} rewards`,
    l.carry && `${m(l.carry)} carried in`, l.spent > 0 && `${m(l.spent)} used`, l.spent < 0 && `${m(-l.spent)} given back by rests`, l.overdrawn > 0 && `${m(l.overdrawn)} of rest past the bank (lost)`].filter(Boolean);
  return (
    <div className="wallet" data-testid="wallet" aria-label="Time wallet">
      <div className="wallet-top">
        <span className="small muted wallet-label">Your time bank today
          {/* Slice 101: what the bank is for, one tap away. */}
          <Tip id="wallet-bank"><b>Time bank</b> is time you have already earned and can spend on yourself: a walk, a call, a game.
            It fills when you finish plans before they are due, do extra plans, or keep a reward, and up to 2 h carries over from yesterday.
            Tap <b>Use my time</b> to turn it into a rest block; it then shows as “From your time bank”. Remove that block and the minutes come back.</Tip></span>
        <strong className="wallet-bank" data-testid="wallet-bank">{m(l.bank)}</strong>
      </div>
      <span className="small muted" data-testid="wallet-parts">{parts.length ? parts.join(" · ") : "Finish plans early to bank time."} · rate {l.rate}×{l.streak >= 3 ? ` (${l.streak} on-time days)` : ""}</span>
      <div className="wallet-tiles">
        <button type="button" className="wallet-tile" onClick={() => setWhy(!why)} aria-expanded={why}><b data-testid="wallet-planned">{m(l.scheduled)}</b><span>planned</span></button>
        <button type="button" className="wallet-tile" onClick={() => setWhy(!why)} aria-expanded={why}><b data-testid="wallet-done">{m(l.done)}</b><span>done{l.behind ? ` · ${m(l.behind)} behind` : ""}</span></button>
        <button type="button" className="wallet-tile" onClick={() => setWhy(!why)} aria-expanded={why}><b data-testid="wallet-left">{m(l.left)}</b><span>left today</span></button>
        <button type="button" className="wallet-tile" onClick={() => setWhy(!why)} aria-expanded={why}><b data-testid="wallet-slack" className={l.daySlack < 0 ? "warn-text" : "pos"}>{signed(l.daySlack)}</b><span>day slack</span></button>
      </div>
      <span className="small muted wallet-slack-tip">What is day slack?
        <Tip id="wallet-slack"><b>Day slack</b> is spare room left in today's windows: window time still ahead minus the plans still to do.
          Plus means today fits with room to spare; minus means more is planned than the windows can hold, so move or drop something.
          It is not time you own: unlike the <b>time bank</b>, slack is never saved or spent, and it changes as the day goes on.</Tip></span>
      {why && <div className="small wallet-why" data-testid="wallet-why">
        <p><b>Planned</b>: minutes of today's plans (30 min when a plan has no length). <b>Done</b>: those finished. <b>Behind</b>: due before now but not done ({m(l.dueByNow)} due, {m(l.doneByNow)} done).</p>
        <p><b>Left today</b> = planned − done. <b>Day slack</b> = window time still ahead ({m(l.dayAhead)}, overlaps once) − left today.</p>
        {l.window && <p><b>{short(l.window.title)}</b>: {m(l.window.timeLeft)} left, {m(l.window.workLeft)} of work, slack {signed(l.window.slack)}.</p>}
        <p><b>Bank</b> = carried in + banked (each plan finished before its due time, up to its length) + extras + rewards kept − time used. Up to 2 h carries to tomorrow.</p>
        <p><b>Rate</b> = 1 + 0.25 for 3 on-time days in a row + 0.25 when every high-priority plan due so far is done (most 1.5×). Offers: up to 60 min a window.</p>
      </div>}
      {(() => { const last = windows.filter((w) => w.offer?.status === "earned" && w.offer.doneAt?.slice(0, 10) === now.slice(0, 10)).sort((p, q) => (q.offer!.doneAt ?? "").localeCompare(p.offer!.doneAt ?? ""))[0];
        if (!last) return null; const rw = last.offer!.rewardId ? windows.find((w) => w.id === last.offer!.rewardId) : undefined;
        return <p className="wallet-earned" data-testid="wallet-earned">✓ {m(last.offer!.earned ?? 0)} earned in {short(last.title, 30)}{rw ? <> · {short(rw.title, 30)} {time(rw.start)}–{time(rw.end)} unlocked</> : last.offer!.mode === "bank" ? " · in your bank" : ""}.</p>; })()}
      {racing && <p className="wallet-race" data-testid="wallet-race">Racing: finish {short(racing.title)} by <b>{time(racing.offer!.target)}</b> for <b>+{m(racing.offer!.minutes)}</b>{reward ? <> · {short(reward.title, 30)} {time(reward.start)}–{time(reward.end)}, locked</> : racing.offer!.mode === "bank" ? " · into your bank" : ""}.</p>}
      {!racing && l.offer && (
        <div className="wallet-offer" data-testid="wallet-offer">
          <span className="small pos">Offer · {short(windows.find((w) => w.id === l.offer!.windowId)?.title ?? "", 30)} · {m(l.window?.slack ?? 0)} of slack</span>
          <strong data-testid="offer-text">Finish this window's plans by {time(l.offer.target)} and earn {m(l.offer.minutes)}</strong>
          <span className="small">{m(l.offer.freed)} freed × {l.offer.rate}. Finish later and you still earn what you free up.</span>
          <div className="controls">
            <button type="button" className="btn primary" data-testid="offer-yes" onClick={onOffer}>I'm in · what will I do with it?</button>
            <button type="button" className="btn" data-testid="offer-no" onClick={onDecline}>Not today</button>
          </div>
        </div>)}
      {l.bank >= 5 && <button type="button" className="chip" data-testid="spend-open" onClick={onSpend}>Use my time · {m(l.bank)}</button>}
    </div>
  );
}

const IDEAS = ["Walk outside", "Read", "Call a friend", "Gaming"];
/** "What will you do with 50 min?" Choose a reward, when, and whether it goes on the phone's calendar. */
export function RewardSheet({ minutes, target, windowTitle, onAccept, onClose }: { minutes: number; target: string; windowTitle: string; onAccept: (c: RewardChoice, toCalendar: boolean) => void; onClose: () => void }) {
  const [activity, setActivity] = useState(IDEAS[0]!);
  const [mode, setMode] = useState<RewardChoice["mode"]>("asap");
  const [at, setAt] = useState("20:00");
  const [cal, setCal] = useState(false);
  return (
    <Modal open onClose={onClose} title={`What will you do with ${m(minutes)}?`}>
      <div className="grid" style={{ gap: 12 }} data-testid="reward-sheet">
        <p className="small">Something you'd enjoy. It goes on your calendar as a reward, and it's yours once {short(windowTitle)} is done.</p>
        <div className="controls" role="group" aria-label="Ideas">
          {IDEAS.map((x) => <button key={x} type="button" className="chip" aria-pressed={activity === x} onClick={() => setActivity(x)}>{x}</button>)}
        </div>
        <label className="field">Or type your own<input value={activity} maxLength={80} onChange={(e) => setActivity(e.target.value)} data-testid="reward-activity" /></label>
        <fieldset className="window-criteria"><legend className="small muted">When</legend>
          <label className="check"><input type="radio" name="reward-when" checked={mode === "asap"} onChange={() => setMode("asap")} /> As soon as I finish · about {time(target)}–{time(addMin(target, minutes))}</label>
          <label className="check"><input type="radio" name="reward-when" checked={mode === "at"} onChange={() => setMode("at")} /> Today at <input type="time" value={at} onChange={(e) => { setAt(e.target.value); setMode("at"); }} aria-label="Reward time" style={{ width: "auto" }} /></label>
          <label className="check"><input type="radio" name="reward-when" checked={mode === "bank"} onChange={() => setMode("bank")} data-testid="reward-bank" /> Keep it in my time bank</label>
        </fieldset>
        {mode !== "bank" && <label className="check"><input type="checkbox" checked={cal} onChange={(e) => setCal(e.target.checked)} /> Also add it to my phone's calendar</label>}
        <div className="controls">
          <button type="button" className="btn primary" data-testid="reward-go" disabled={!activity.trim()} onClick={() => onAccept({ activity, mode, ...(mode === "at" ? { at } : {}) }, cal && mode !== "bank")}>Add reward · start the race</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}
/** Use minutes from the bank, now or later today. */
export function SpendSheet({ bank, now, onSpend, onClose }: { bank: number; now: string; onSpend: (minutes: number, activity: string, start: string) => void; onClose: () => void }) {
  const [mins, setMins] = useState(String(Math.min(bank, 30)));
  const [activity, setActivity] = useState(IDEAS[0]!);
  const [at, setAt] = useState(now.slice(11, 16));
  const n = Math.max(1, Math.min(bank, Number(mins) || 0));
  return (
    <Modal open onClose={onClose} title={`Use your time · ${m(bank)} in the bank`}>
      <div className="grid" style={{ gap: 12 }} data-testid="spend-sheet">
        <div className="controls" role="group" aria-label="Ideas">
          {IDEAS.map((x) => <button key={x} type="button" className="chip" aria-pressed={activity === x} onClick={() => setActivity(x)}>{x}</button>)}
        </div>
        <label className="field">What<input value={activity} maxLength={80} onChange={(e) => setActivity(e.target.value)} data-testid="spend-activity" /></label>
        <div className="grid g2" style={{ gap: 10 }}>
          <label className="field">Minutes<input inputMode="numeric" value={mins} onChange={(e) => setMins(e.target.value.replace(/\D/g, "").slice(0, 3))} data-testid="spend-minutes" /></label>
          <label className="field">From<input type="time" value={at} onChange={(e) => e.target.value && setAt(e.target.value)} data-testid="spend-at" /></label>
        </div>
        <div className="controls">
          <button type="button" className="btn primary" data-testid="spend-go" disabled={!activity.trim()} onClick={() => onSpend(n, activity, `${now.slice(0, 10)}T${at}`)}>Use {m(n)}</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}
/**
 * Slice 102: manage a rest from the time bank (or a reward): change what, when and how long, push it later,
 * swap times with another rest that day, or remove it (time-bank minutes go back into the bank).
 */
export function RestSheet({ w, windows, bank, now, onSave, onPostpone, onSwap, onRemove, onClose }: {
  w: TimeWindow; windows: readonly TimeWindow[]; bank: number; now: string;
  onSave: (title: string, start: string, minutes: number) => void; onPostpone: (by: number) => void; onSwap: (otherId: string) => void; onRemove: () => void; onClose: () => void;
}) {
  const len = minutesBetween(w.start, w.end);
  const fromBank = !!w.reward?.fromBank;
  const [title, setTitle] = useState(w.title);
  const [at, setAt] = useState(time(w.start));
  const [mins, setMins] = useState(String(len));
  const [sure, setSure] = useState(false);
  const most = fromBank ? len + Math.max(0, bank) : len;
  const n = fromBank ? Math.max(1, Math.min(most, Number(mins) || 0)) : len;
  const left = minutesBetween(w.start, `${addDays(w.date, 1)}T00:00`);
  const others = windows.filter((x) => x.id !== w.id && x.reward && x.date === w.date).sort((a, b) => a.start.localeCompare(b.start));
  const [other, setOther] = useState(others[0]?.id ?? "");
  const kind = fromBank ? "From your time bank" : w.reward?.status === "earned" ? "Reward you earned" : "Reward, locked until its window is done";
  return (
    <Modal open onClose={onClose} title={`Rest · ${short(w.title, 30)}`}>
      <div className="grid" style={{ gap: 12 }} data-testid="rest-sheet">
        <p className="small muted" data-testid="rest-kind">{kind} · {time(w.start)}–{time(w.end)} · {m(len)}{fromBank ? ` · ${m(bank)} more in the bank` : ""}</p>
        <div className="controls" role="group" aria-label="Swap for another activity">
          {IDEAS.map((x) => <button key={x} type="button" className="chip" aria-pressed={title === x} onClick={() => setTitle(x)}>{x}</button>)}
        </div>
        <label className="field">What<input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} data-testid="rest-title" /></label>
        <div className="grid g2" style={{ gap: 10 }}>
          <label className="field">From<input type="time" value={at} onChange={(e) => e.target.value && setAt(e.target.value)} data-testid="rest-at" /></label>
          <label className="field">Minutes{fromBank ? ` (up to ${m(most)})` : ""}<input inputMode="numeric" value={fromBank ? mins : String(len)} disabled={!fromBank}
            onChange={(e) => setMins(e.target.value.replace(/\D/g, "").slice(0, 3))} data-testid="rest-minutes" /></label>
        </div>
        <div className="controls">
          <button type="button" className="btn primary" data-testid="rest-save" disabled={!title.trim()} onClick={() => onSave(title, `${w.date}T${at}`, n)}>Save</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
        </div>
        <fieldset className="window-criteria"><legend className="small muted">Postpone</legend>
          <div className="controls" data-testid="rest-postpone">
            {[15, 30, 60].map((by) => <button key={by} type="button" className="btn" disabled={left - by < len} onClick={() => onPostpone(by)}>+{m(by)}</button>)}
          </div>
        </fieldset>
        {others.length > 0 && <fieldset className="window-criteria"><legend className="small muted">Swap times with another rest</legend>
          <div className="controls">
            <select aria-label="Rest to swap with" value={other} onChange={(e) => setOther(e.target.value)} data-testid="rest-swap-with" style={{ flex: "1 1 160px" }}>
              {others.map((x) => <option key={x.id} value={x.id}>{short(x.title, 30)} · {time(x.start)}–{time(x.end)}</option>)}
            </select>
            <button type="button" className="btn" data-testid="rest-swap" disabled={!other} onClick={() => onSwap(other)}>Swap</button>
          </div>
        </fieldset>}
        <div className="controls">
          {!sure ? <button type="button" className="btn ghost danger" data-testid="rest-remove" onClick={() => setSure(true)}>Remove this rest</button>
            : <button type="button" className="btn danger" data-testid="rest-remove-yes" onClick={onRemove}>Remove · {fromBank ? `${m(len)} back to your bank` : "keep the reward in your bank"}</button>}
        </div>
        {now > w.end && <p className="small muted">This rest has already ended.</p>}
      </div>
    </Modal>
  );
}
/** A reward window's label in the day list. */
export function rewardLabel(w: TimeWindow, windows: readonly TimeWindow[]): string {
  if (w.reward?.fromBank) return `From your time bank · ${m(w.reward.fromBank)}`;
  const f = windows.find((x) => x.id === w.reward?.forId);
  return w.reward?.status === "earned" ? `Earned · ${m(minutesBetween(w.start, w.end))}, enjoy` : `Locked · unlocks when ${f ? short(f.title, 30) : "its window"} is done`;
}
/** The reward on the phone's calendar, as an event at its start. */
export const rewardTarget = (w: TimeWindow): AlertTarget => ({
  key: `reward:${w.id}`, kind: "start", name: `Reward · ${w.title}`, detail: `${m(minutesBetween(w.start, w.end))} you earned`, deadline: w.start, allDay: false, alerts: [0], route: "#/plan",
});

// ---------------------------------------------------------------- end of day
const WEEK = ["M", "T", "W", "T", "F", "S", "S"];
/** The day in a few numbers, leading with what went right. */
export function DayEnd({ l, items, date, today, unfinished, onTomorrow }: { l: Ledger; items: readonly PlanItem[]; date: string; today: string; unfinished: PlanItem[]; onTomorrow: () => void }) {
  const dow = (new Date(`${date}T12:00`).getDay() + 6) % 7;
  const monday = addDays(date, -dow);
  const earned = l.banked + l.extras + l.rewards;
  const spentOn = Math.max(0, l.rewards - l.kept + l.spent);
  const tomorrow = Math.min(120, l.bank);
  const streak = l.streak + (onTimeDay(items, date) ? 1 : 0);
  const head = l.scheduled === 0 ? "A quiet day" : l.done >= l.scheduled ? `Everything done: ${m(l.done)}` : l.done / l.scheduled >= 0.75 ? `Good day: ${m(l.done)} of ${m(l.scheduled)} done` : `${m(l.done)} of ${m(l.scheduled)} done`;
  return (
    <div className="day-end" data-testid="day-end" aria-label="End of day">
      <strong className="day-end-head" data-testid="day-end-head">{head}</strong>
      <div className="wallet-tiles">
        <span className="wallet-tile"><b className="pos" data-testid="day-end-earned">{m(earned)}</b><span>earned</span></span>
        <span className="wallet-tile"><b>{m(spentOn)}</b><span>spent on rewards</span></span>
        <span className="wallet-tile"><b className="pos" data-testid="day-end-carry">{m(tomorrow)}</b><span>to tomorrow</span></span>
        <span className="wallet-tile"><b data-testid="day-end-streak">{streak} day{streak === 1 ? "" : "s"}</b><span>on time in a row</span></span>
      </div>
      <div className="week-dots" aria-label="This week, on-time days">
        {WEEK.map((d, k) => { const day = addDays(monday, k); const on = day <= date && onTimeDay(items, day);
          return <span key={k} className={`week-dot${on ? " on" : ""}${day === date ? " today" : ""}`} title={`${day}: ${day > today ? "ahead" : on ? "on time" : "not on time"}`}>{d}</span>; })}
      </div>
      <p className="small" data-testid="day-end-next">{unfinished.length ? `${unfinished.length === 1 ? `The one thing left, ${short(unfinished[0]!.text)}, rolls on` : `${unfinished.length} unfinished plans roll on`}. ` : ""}
        {streak > 0 ? `Be on time tomorrow to keep your ${streak}-day run${streak + 1 >= 3 ? " and start at 1.25×" : ""}` : "Tomorrow is a fresh start: just 2 minutes on the first plan counts"}{tomorrow ? `, with ${m(tomorrow)} already in the bank` : ""}.</p>
      {date === today && <button type="button" className="btn primary" data-testid="day-end-tomorrow" onClick={onTomorrow}>Plan tomorrow</button>}
    </div>
  );
}

// ---------------------------------------------------------------- slice 106: how a rest went
/** The status line on a rest: unset reads as taken as planned once it is over, and upcoming before. */
export function restStatusLabel(w: TimeWindow, now: string): string {
  const len = restLength(w), t = restTaken(w), o = w.restDone;
  if (!o) return now.slice(0, 16) >= w.end ? "✓ Taken · set status" : "Status · upcoming";
  if (o.status === "done") return `✓ Taken · ${m(len)}`;
  if (o.status === "skipped") return `Skipped · ${m(len)} back to the bank`;
  if (o.status === "short") return `✓ Took ${m(t)} of ${m(len)} · ${m(len - t)} back`;
  return `⚠ Took ${m(t)} of ${m(len)} · ${m(t - len)} over`;
}
const OUTCOMES: { id: RestOutcome; label: string }[] = [
  { id: "done", label: "✓ Taken as planned" }, { id: "short", label: "Shorter" }, { id: "over", label: "Longer" }, { id: "skipped", label: "Skipped" },
];
/** Set how a rest went: what it gives back to, or takes from, the time bank, before you save. */
export function RestStatusSheet({ w, bank, onSave, onClear, onClose }: {
  w: TimeWindow; bank: number; onSave: (status: RestOutcome, minutes?: number) => void; onClear: () => void; onClose: () => void;
}) {
  const len = restLength(w);
  const [st, setSt] = useState<RestOutcome>(w.restDone?.status ?? "done");
  const [mins, setMins] = useState(w.restDone && (w.restDone.status === "short" || w.restDone.status === "over") ? String(w.restDone.minutes) : "");
  const n = Number(mins) || 0;
  const bad = (st === "short" && !(n >= 1 && n < len)) || (st === "over" && !(n > len && n <= 720));
  const taken = st === "done" ? len : st === "skipped" ? 0 : n;
  // The bank shown already counts the rest as it is saved now; work out the change from that.
  const before = restTaken(w), delta = taken - before, after = bank - delta;
  const effect = bad ? (st === "short" ? `Enter 1 to ${len - 1} min.` : `Enter more than ${len} min (at most 12 h).`)
    : taken < len ? `${m(len - taken)} go back to your time bank.` : taken > len ? (after < 0 ? `${m(taken - len)} more come out of your time bank; ${m(-after)} of that is past what it holds and counts as lost time.` : `${m(taken - len)} more come out of your time bank.`)
      : "Your time bank stays as it is.";
  return (
    <Modal open onClose={onClose} title={`How did ${short(w.title, 24)} go?`}>
      <div className="grid" style={{ gap: 12 }} data-testid="rest-status-sheet">
        <p className="small muted" style={{ margin: 0 }}>Planned {time(w.start)}–{time(w.end)} · {m(len)}. Counts in your time bank, Today at a glance and Timeline.</p>
        <div className="controls" role="group" aria-label="How the rest went">
          {OUTCOMES.map((o) => <button key={o.id} type="button" className="chip" aria-pressed={st === o.id} data-testid={`rest-st-${o.id}`} onClick={() => setSt(o.id)}>{o.label}</button>)}
        </div>
        {(st === "short" || st === "over") && <label className="field">Minutes you really took<input inputMode="numeric" value={mins} autoFocus
          onChange={(e) => setMins(e.target.value.replace(/\D/g, "").slice(0, 3))} data-testid="rest-st-minutes" /></label>}
        <p className={`small ${!bad && taken > len && after < 0 ? "over-text" : "muted"}`} style={{ margin: 0 }} data-testid="rest-st-effect" role="status">{effect}</p>
        <div className="controls">
          <button type="button" className="btn primary" data-testid="rest-st-save" disabled={bad} onClick={() => onSave(st, st === "short" || st === "over" ? n : undefined)}>Save</button>
          {w.restDone && <button type="button" className="btn ghost" data-testid="rest-st-clear" onClick={onClear}>Clear status</button>}
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}
