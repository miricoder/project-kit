import { useState } from "react";
import { LENGTH_UNITS, addDays, mondayOfDate, spanLastDay, spanWindow, windowLength, type LengthUnit, type TimeWindow } from "@north/domain";
import { Modal } from "../components/ui.tsx";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const longDay = (d: string) => new Date(`${d}T12:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const withYear = (d: string, other: string) => longDay(d) + (d.slice(0, 4) !== other.slice(0, 4) ? `, ${d.slice(0, 4)}` : "");
const dim = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const DEFAULT: Record<LengthUnit, number> = { hours: 2, days: 1, weeks: 1, months: 1 };

export interface NewWindowResult { kind: "timed"; start: string; end: string; title: string }
/**
 * Slice 67: make a window in three steps: pick the year and the month from lists, tap the day it starts,
 * then say how long in hours, days, weeks or months. Up to 24 hours is an ordinary timed window.
 */
export function NewWindow({ windows, today, initial, atMonth = false, onSpan, onTimed, onClose }: {
  windows: TimeWindow[]; today: string; initial?: string;
  /** Opened from a month or week: start on that month's days. */
  atMonth?: boolean;
  onSpan: (w: TimeWindow) => void; onTimed: (r: NewWindowResult) => void; onClose: () => void;
}) {
  const start0 = initial ?? today;
  const [step, setStep] = useState<"month" | "day" | "length">(atMonth ? "day" : "month");
  const [year, setYear] = useState(+start0.slice(0, 4));
  const [month, setMonth] = useState(+start0.slice(5, 7));
  const [day, setDay] = useState<string | null>(null);
  const [unit, setUnit] = useState<LengthUnit>("days");
  const [count, setCount] = useState(1);
  const [time, setTime] = useState("09:00");
  const [title, setTitle] = useState("");
  const [where, setWhere] = useState("");
  const [budget, setBudget] = useState(false);

  const spans = windows.filter((w) => w.level === "span");
  const inMonth = (y: number, m: number) => { const a = `${y}-${String(m).padStart(2, "0")}-01`, b = `${y}-${String(m).padStart(2, "0")}-${dim(y, m)}`; return spans.filter((w) => w.start.slice(0, 10) <= b && spanLastDay(w) >= a).length; };
  const covered = (d: string) => spans.some((w) => w.start.slice(0, 10) <= d && spanLastDay(w) >= d);
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  const grid: (string | null)[] = [];
  for (let d = mondayOfDate(first); d < first; d = addDays(d, 1)) grid.push(null);
  for (let k = 0; k < dim(year, month); k++) grid.push(addDays(first, k));
  const max = LENGTH_UNITS.find((u) => u.id === unit)!.max;
  const len = day ? windowLength(day, unit, count, time) : null;
  const unitInfo = LENGTH_UNITS.find((u) => u.id === unit)!;
  const amount = `${count} ${count === 1 ? unitInfo.one : unitInfo.label.toLowerCase()}`;
  const sum = !len ? "" : unit === "hours"
    ? (len.endAt.slice(0, 10) === len.startAt.slice(0, 10) || len.endAt.slice(11, 16) === "00:00" && len.days === 1
      ? `${longDay(len.from)} · ${len.startAt.slice(11, 16)} → ${len.endAt.slice(11, 16) === "00:00" ? "24:00" : len.endAt.slice(11, 16)}`
      : `${longDay(len.from)} ${len.startAt.slice(11, 16)} → ${withYear(len.endAt.slice(0, 10), len.from)} ${len.endAt.slice(11, 16)}`)
    : len.days === 1 ? longDay(len.from) : `${withYear(len.from, len.to)} → ${withYear(len.to, len.from)}`;
  const sub = !len ? "" : unit === "hours" ? amount : `${amount}${unit === "days" ? "" : ` · ${len.days} days`}`;
  const create = () => {
    if (!len) return;
    const name = title.trim();
    if (len.timed) { onTimed({ kind: "timed", start: len.startAt, end: len.endAt, title: name }); return; }
    const at = unit === "hours" ? { start: len.startAt.slice(11, 16), end: len.endAt.slice(11, 16) } : undefined;
    const w = spanWindow("span", len.from, len.to, name || "New window", crypto.randomUUID(), new Date().toISOString(), at);
    onSpan({ ...w, ...(where.trim() ? { where: where.trim().slice(0, 80) } : {}), ...(budget ? { budget: { on: true, lines: [] } } : {}) });
  };

  return (
    <Modal open onClose={onClose} title="New window" className="new-window-dialog">
      <div className="new-window" data-testid="new-window" data-step={step}>
        <ol className="nw-steps small" aria-label="Steps">
          <li className={step === "month" ? "on" : ""}><button type="button" onClick={() => setStep("month")}>{year} · {MONTHS[month - 1]}</button></li>
          <li className={step === "day" ? "on" : ""}>{day ? <button type="button" onClick={() => setStep("day")}>{longDay(day)}</button> : "Start day"}</li>
          <li className={step === "length" ? "on" : ""}>How long</li>
        </ol>

        {step === "month" && <>
          <span className="nw-label">Year</span>
          <div className="nw-years" role="group" aria-label="Year">
            <button type="button" className="btn" data-testid="nw-year-prev" aria-label="Earlier years" onClick={() => setYear(year - 1)}>‹</button>
            {[year - 1, year, year + 1].map((y) => <button key={y} type="button" className={`nw-year${y === year ? " on" : ""}`} aria-pressed={y === year} data-testid="nw-year" onClick={() => setYear(y)}>{y}</button>)}
            <button type="button" className="btn" data-testid="nw-year-next" aria-label="Later years" onClick={() => setYear(year + 1)}>›</button>
          </div>
          <span className="nw-label">Month</span>
          <div className="nw-months" role="group" aria-label={`Months of ${year}`}>
            {MONTHS.map((m, k) => { const n = inMonth(year, k + 1), past = `${year}-${String(k + 1).padStart(2, "0")}` < today.slice(0, 7); return (
              <button key={m} type="button" className={`nw-month${k + 1 === month ? " on" : ""}${past ? " past" : ""}`} data-testid="nw-month" aria-pressed={k + 1 === month}
                onClick={() => { setMonth(k + 1); setDay(null); setStep("day"); }}>
                <b>{m}</b><small>{n ? `${n} window${n === 1 ? "" : "s"}` : "—"}</small></button>); })}
          </div>
        </>}

        {step === "day" && <>
          <div className="nw-head"><b className="nw-title" data-testid="nw-month-title">{MONTHS[month - 1]} {year}</b><span className="small muted">Tap the day it starts</span></div>
          <div className="nw-cal" role="group" aria-label={`Days of ${MONTHS[month - 1]} ${year}`}>
            {["M", "T", "W", "T", "F", "S", "S"].map((d, k) => <span key={k} className="small muted nw-wd" aria-hidden="true">{d}</span>)}
            {grid.map((d, k) => d
              ? <button key={d} type="button" data-testid="nw-day" aria-pressed={d === day} aria-label={`${longDay(d)}${covered(d) ? ", has a window" : ""}`}
                  className={`nw-day${d === day ? " on" : ""}${d === today ? " today" : ""}${covered(d) ? " trip" : ""}`} onClick={() => setDay(d)}>{+d.slice(8)}</button>
              : <span key={`x${k}`} aria-hidden="true" />)}
          </div>
          <div className="controls">
            <button type="button" className="btn" onClick={() => setStep("month")}>Back</button>
            <button type="button" className="btn primary grow" data-testid="nw-next" disabled={!day} onClick={() => setStep("length")}>{day ? `Starts ${longDay(day)} · Next` : "Pick a day"}</button>
          </div>
        </>}

        {step === "length" && len && <>
          <div className="seg-days nw-units" role="group" aria-label="Length in">
            {LENGTH_UNITS.map((u) => <button key={u.id} type="button" className={unit === u.id ? "on" : ""} aria-pressed={unit === u.id} data-testid={`nw-unit-${u.id}`} onClick={() => { setUnit(u.id); setCount(DEFAULT[u.id]); }}>{u.label}</button>)}
          </div>
          <div className={`nw-amount${unit === "hours" ? " with-time" : ""}`}>
            {unit === "hours" && <label className="field">Starts<input type="time" value={time} onChange={(e) => e.target.value && setTime(e.target.value)} data-testid="nw-time" /></label>}
            <div className="nw-stepper" role="group" aria-label="How many">
              <button type="button" className="btn" data-testid="nw-minus" aria-label={`One ${unitInfo.one} less`} disabled={count <= 1} onClick={() => setCount(count - 1)}>−</button>
              <input type="number" inputMode="numeric" min={1} max={max} value={count} aria-label={`Number of ${unitInfo.label.toLowerCase()}`} data-testid="nw-count"
                onChange={(e) => { const v = Math.round(Number(e.target.value)); if (Number.isFinite(v)) setCount(Math.max(1, Math.min(max, v))); }} />
              <button type="button" className="btn" data-testid="nw-plus" aria-label={`One ${unitInfo.one} more`} disabled={count >= max} onClick={() => setCount(count + 1)}>+</button>
            </div>
          </div>
          <div className="nw-sum" data-testid="nw-sum"><b>{sum}</b><span className="small muted">{sub}{len.timed ? " · a window on that day" : ""}</span></div>
          <label className="field">Name<input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Hyrox Glasgow" data-testid="nw-name" /></label>
          {!len.timed && <>
            <label className="field">Where<input value={where} maxLength={80} onChange={(e) => setWhere(e.target.value)} placeholder="Optional, e.g. Glasgow, United Kingdom" data-testid="nw-where" /></label>
            <label className="wp-budget-on">
              <span><b>Has a budget</b><br /><span className="small muted">Costs on each day, added up</span></span>
              <input type="checkbox" role="switch" checked={budget} onChange={(e) => setBudget(e.target.checked)} data-testid="nw-budget" />
            </label>
          </>}
          <div className="controls">
            <button type="button" className="btn" onClick={() => setStep("day")}>Back</button>
            <button type="button" className="btn primary grow" data-testid="nw-create" onClick={create}>Create window</button>
          </div>
        </>}
      </div>
    </Modal>
  );
}
