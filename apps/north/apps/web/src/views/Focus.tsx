import { Measures } from "../components/Measures.tsx";
import { budgetStats, costLabel, hourPressure, pressure, pressureRange, type DayPressure, headStartLine, headStartRecord, costsBetween, earned as earnedIn, workedBetween, planCostSum, sumCosts, windowPlans as plansInWindow, withWindowCosts } from "@north/domain";
import { usd as usdC } from "../fmt.ts";
import { prettyDate } from "../time.ts";
import { useEffect, useMemo, useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import {
  TONE_LABEL, foldStory, childPeriods, clashAt, clockInPreview, dayStory, defaultRoutine, fmtMin, levelPace, minutesBetween, periodOf, periodStory, periodTone,
  periodPlans, spanLastDay, diffDays, spanTimes, spanWindow, spansIn, statusOf, windowBurn, windowPace, windowPlans, zoneName, addDays, velocitySummary,
  LEVEL_NAMES, UNLOCK_SHOWUPS, levelOf, recentShowUps, ringLeft, streak, suggestStarters, weekDots, isHabit,
  type Burn, type ClockState, type GiveChoice, type Level, type Period, type PlanItem, type Routine, type SpanLevel, type TimeWindow, type Tone,
} from "@north/domain";
import { Modal } from "../components/ui.tsx";

/**
 * Design A (focus stack) and E (story river), slice 44: the pieces Windows and Timeline share. Pace colours
 * follow one rule everywhere: green on or ahead of the ideal line, yellow behind with at least half done, red under half.
 */
export const hm = (s: string) => s.slice(11, 16);
export const zone = () => { try { return zoneName(Intl.DateTimeFormat().resolvedOptions().timeZone); } catch { return ""; } };
/** Animate a change of level where the browser can (View Transitions), else just change. */
export function transition(f: () => void) {
  const d = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  try { if (d.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) { d.startViewTransition(f); return; } } catch { /* fall through */ }
  f();
}

export function PacePill({ tone, label, testid }: { tone: Tone; label?: string; testid?: string }) {
  return <span className={`pace-pill ${tone}`} data-testid={testid} data-tone={tone}>{label ?? TONE_LABEL[tone]}</span>;
}
export const Dot = ({ tone }: { tone: Tone }) => <span className={`pace-dot ${tone}`} aria-hidden="true" />;

/** The burndown line: dashed ideal from all plans to none, the actual remaining as a step line up to now. */
export function Burndown({ burn, tone, startLabel, endLabel, label, mini = false, testid }: { burn: Burn; tone: Tone; startLabel?: string; endLabel?: string; label: string; mini?: boolean; testid?: string }) {
  const W = mini ? 60 : 340, H = mini ? 20 : 132, P = mini ? 2 : 6, B = mini ? 0 : 16;
  const x = (t: number) => P + t * (W - 2 * P);
  const y = (v: number) => P + (burn.total ? 1 - v / burn.total : 0) * (H - 2 * P - B);
  const path = burn.actual.map((p, k) => `${k ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join(" ");
  const last = burn.actual[burn.actual.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={`burn${mini ? " mini" : ""}`} role={mini ? undefined : "img"} aria-hidden={mini ? true : undefined} aria-label={mini ? undefined : label} data-testid={testid}>
      <path d={`M${x(0)} ${y(burn.total)} L${x(1)} ${y(0)}`} className="burn-ideal" />
      {burn.nowT !== null && !mini && <line x1={x(burn.nowT)} x2={x(burn.nowT)} y1={0} y2={H - B} className="burn-now" />}
      {path && <path d={path} className={`burn-actual ${tone}`} />}
      {last && !mini && <circle cx={x(last.t)} cy={y(last.v)} r={4.5} className={`burn-dot ${tone}`} />}
      {!mini && startLabel && <text x={0} y={H - 2} className="burn-label">{startLabel}</text>}
      {!mini && endLabel && <text x={W} y={H - 2} textAnchor="end" className="burn-label">{endLabel}</text>}
    </svg>
  );
}

/** Year › Month › Week › Day › window, each with its pace dot; the last step is where you are. */
export function Crumbs({ date, now, items, routine, current, level, onLevel }: {
  date: string; now: string; items: PlanItem[]; routine: Routine; current?: string; level: Level | null; onLevel: (l: Level | null) => void;
}) {
  const day = { start: routine.dayStart, end: routine.dayEnd };
  const steps: Level[] = ["year", "month", "week", "day"];
  const here = level ?? "day";
  return (
    <nav className="crumbs" aria-label="Window levels" data-testid="crumbs">
      {steps.map((l, k) => {
        const p = periodOf(l, date), tone = periodTone(p, items, now, day);
        const isHere = l === here && !(l === "day" && current);
        return (
          <span key={l} className="crumb-step">
            {k > 0 && <span className="crumb-sep" aria-hidden="true">›</span>}
            <button type="button" className={`crumb${isHere ? " here" : ""}`} aria-current={isHere ? "page" : undefined} data-testid={`crumb-${l}`}
              aria-label={`${p.label}, ${TONE_LABEL[tone].toLowerCase()}`} onClick={() => transition(() => onLevel(l === "day" ? null : l))}>
              <Dot tone={tone} />{p.label}
            </button>
          </span>);
      })}
      {current && level === null && <span className="crumb-step"><span className="crumb-sep" aria-hidden="true">›</span><span className="crumb here" aria-current="page">{current}</span></span>}
    </nav>
  );
}

/** Clock in (early or late, keep the end or shift), skip, clock out, extend. */
export function ClockPanel({ w, state, now, windows, onIn, onSkip, onOut, onExtend }: {
  w: TimeWindow; state: ClockState; now: string; windows: TimeWindow[];
  onIn: (mode: "keep" | "shift") => void; onSkip: () => void; onOut: () => void; onExtend: (m: number) => void;
}) {
  const [mode, setMode] = useState<"keep" | "shift">("keep");
  if (state === "soon" || state === "late") {
    const early = state === "soon", gap = Math.abs(minutesBetween(w.start, now.slice(0, 16)));
    const keep = clockInPreview(w, now, "keep"), shift = clockInPreview(w, now, "shift");
    const clash = clashAt(windows, w, shift.start, shift.end);
    const left = minutesBetween(now.slice(0, 16), w.end);
    return (
      <div className="clock card" data-testid="clock-panel" data-state={state}>
        <strong>Clock in to {w.title}</strong>
        <span className="small">{early ? `It starts at ${hm(w.start)}: you're ${fmtMin(gap)} early.` : `It started at ${hm(w.start)}: you're ${fmtMin(gap)} late, ${fmtMin(left)} left.`}</span>
        <div role="radiogroup" aria-label="How the window runs" className="clock-opts">
          <label className={`clock-opt${mode === "keep" ? " on" : ""}`}><input type="radio" name={`clock-${w.id}`} checked={mode === "keep"} onChange={() => setMode("keep")} />
            <span><b>Start now, keep the end</b><br /><span className="small muted">{hm(keep.start)}–{hm(keep.end)} · {early ? `you gain ${fmtMin(gap)}` : `${fmtMin(left)}, the line re-drawn`}</span></span></label>
          <label className={`clock-opt${mode === "shift" ? " on" : ""}`}><input type="radio" name={`clock-${w.id}`} checked={mode === "shift"} onChange={() => setMode("shift")} />
            <span><b>Shift the whole window</b><br /><span className={`small ${clash ? "warn-text" : "muted"}`}>{hm(shift.start)}–{hm(shift.end)} · {clash ? `clashes with ${clash.title} at ${hm(clash.start)}` : "same length, plans move with it"}</span></span></label>
        </div>
        <div className="controls">
          <button type="button" className="btn primary" data-testid="clock-in" onClick={() => onIn(mode)}>Clock in · {hm(now)}</button>
          {!early && <button type="button" className="btn ghost" data-testid="clock-skip" onClick={onSkip}>Skip this window</button>}
        </div>
      </div>);
  }
  if (state === "running" || state === "wrapup") {
    return (
      <div className={`clock-row${state === "wrapup" ? " wrapup" : ""}`} data-testid="clock-panel" data-state={state}>
        {state === "running" && <span className="small" data-testid="clocked-in"><b>Clocked in {hm(w.clockIn ?? w.start)}</b> · ends {hm(w.end)}</span>}
        {state === "wrapup" && <span className="small"><b>{fmtMin(Math.max(0, minutesBetween(now.slice(0, 16), w.end)))} left.</b> Wrap up or extend.</span>}
        <span className="controls">
          <button type="button" className={`btn${state === "wrapup" ? " primary" : " ghost"}`} data-testid="clock-out" onClick={onOut}>Clock out</button>
          {state === "wrapup" && <><button type="button" className="btn" data-testid="extend-15" onClick={() => onExtend(15)}>+15 min</button>
            <button type="button" className="btn" onClick={() => onExtend(30)}>+30 min</button></>}
        </span>
      </div>);
  }
  return null;
}

/** Give it a window: a choice, never an automatic drop. */
export function GiveSheet({ item, choices, routine, onPick, onClose }: { item: PlanItem; choices: GiveChoice[]; routine: Routine; onPick: (c: GiveChoice, minutes?: number) => void; onClose: () => void }) {
  const fresh = choices.find((c) => c.kind === "new")!;
  const [start, setStart] = useState(fresh.start ?? "09:00");
  const [minutes, setMinutes] = useState(routine.windowMin || 120);
  return (
    <Modal open onClose={onClose} title={`Give “${item.text}” a window`}>
      <div className="grid" style={{ gap: 8 }} data-testid="give-sheet">
        {choices.filter((c) => c.kind !== "new").map((c) => (
          <button key={c.kind} type="button" className="btn give-opt" data-testid={`give-${c.kind}`} onClick={() => onPick(c)}>
            <b>{c.label}</b><span className="small muted">{c.detail}</span>
          </button>))}
        <fieldset className="give-new">
          <legend className="small muted">Or a new window</legend>
          <div className="controls">
            <label className="field">Starts<input type="time" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} data-testid="give-start" /></label>
            <label className="field">Length<select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>{[30, 60, 90, 120, 180, 240].map((m) => <option key={m} value={m}>{fmtMin(m)}</option>)}</select></label>
          </div>
          <button type="button" className="btn primary" data-testid="give-new-go" onClick={() => onPick({ ...fresh, start }, minutes)}>New window at {start}</button>
        </fieldset>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- levels
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const range = (p: Pick<Period, "from" | "to">) => `${MON[+p.from.slice(5, 7) - 1]} ${+p.from.slice(8)} – ${MON[+p.to.slice(5, 7) - 1]} ${+p.to.slice(8)}`;
const longDay = (d: string) => new Date(`${d}T12:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
/** A picked range as a period the span sheet can take (slice 65): the period's own level when it is the whole period. */
export function pickedPeriod(base: Period, from: string, to: string): Period {
  if (from === base.from && to === base.to) return base;
  const label = from === to ? longDay(from) : range({ from, to });
  return { level: "span" as unknown as Level, key: `${from}_${to}`, from, to, label, short: label };
}
/** The date one period before or after (slice 65): any year, never held to this one. */
export function stepLevel(level: Exclude<Level, "day">, date: string, k: number): string {
  if (level === "week") return addDays(date, 7 * k);
  const y = +date.slice(0, 4), m = +date.slice(5, 7) - 1;
  if (level === "year") return `${y + k}-${String(m + 1).padStart(2, "0")}-01`;
  const mm = m + k, yy = y + Math.floor(mm / 12);
  return `${yy}-${String(((mm % 12) + 12) % 12 + 1).padStart(2, "0")}-01`;
}
/** Week, month or year as design A shows a window: its line and pace, a strip to drill down, its windows and unscheduled plans. */
export function LevelView({ level, date, today, now, ws, note, onLevel, onNav, onDay, onOpenSpan, onNewWindow, onAddPlan, onOpenPlan }: {
  level: Exclude<Level, "day">; date: string; today: string; now: string; ws: Workspace; note?: string;
  onLevel: (l: Level, date: string) => void; onNav: (date: string) => void; onDay: (date: string) => void; onOpenSpan: (id: string) => void;
  onNewWindow: (start: string) => void; onAddPlan: (p: Period) => void; onOpenPlan: (id: string) => void;
}) {
  const items = ws.planItems ?? [], windows = ws.windows ?? [];
  const routine = ws.routines?.[0] ?? defaultRoutine();
  const p = periodOf(level, date);
  const lp = levelPace(p, items, now);
  const spans = spansIn(windows, p);
  const spanIds = new Set(spans.map((w) => w.id));
  const loose = lp.plans.filter((i) => statusOf(i) !== "done" && (!i.windowId || spanIds.has(i.windowId)));
  const daysLeft = Math.max(0, minutesBetween(now.slice(0, 16), `${addDays(p.to, 1)}T00:00`) / 1440);
  const tone = (c: Period) => periodTone(c, items, now, { start: routine.dayStart, end: routine.dayEnd });
  const kids = childPeriods(p);
  // Slice 65: days of several-day windows are underlined; slice 67 makes windows in the New window flow.
  const trips = windows.filter((w) => w.level === "span");
  const tripOn = (d: string) => trips.find((w) => w.start.slice(0, 10) <= d && spanLastDay(w) >= d);
  const dayCls = (d: Period) => (tripOn(d.from) ? " trip" : "");
  const tripSay = (d: string) => { const w = tripOn(d); return w ? `, in ${w.title}` : ""; };
  const here = today >= p.from && today <= p.to;
  return (
    <section className="level" data-testid={`level-${level}`} aria-label={p.label}>
      <div className="seg level-tabs" role="tablist" aria-label="Calendar">
        {(["week", "month", "year"] as const).map((l) => <button key={l} type="button" role="tab" aria-selected={l === level} data-testid={`level-tab-${l}`} onClick={() => l !== level && transition(() => onLevel(l, date))}>{l[0]!.toUpperCase() + l.slice(1)}</button>)}
      </div>
      <div className="level-nav">
        <button type="button" className="btn" data-testid="level-prev" aria-label={`Previous ${level}`} onClick={() => transition(() => onNav(stepLevel(level, date, -1)))}>‹</button>
        <strong data-testid="level-title">{level === "year" ? p.label : level === "month" ? `${p.label} ${date.slice(0, 4)}` : `${p.label} · ${range(p)}${p.from.slice(0, 4) !== today.slice(0, 4) ? ` ${p.from.slice(0, 4)}` : ""}`}</strong>
        <button type="button" className="btn" data-testid="level-next" aria-label={`Next ${level}`} onClick={() => transition(() => onNav(stepLevel(level, date, 1)))}>›</button>
        {!here && <button type="button" className="chip" data-testid="level-today" onClick={() => transition(() => onNav(today))}>This {level}</button>}
      </div>
      {note && <p className="toast small" role="status" data-testid="level-msg">{note}</p>}
      <div className="card focus-card">
        <div className="focus-top"><h2 className="focus-title">{p.label}</h2><PacePill tone={lp.pace.tone} label={lp.pace.label} testid="level-pace" /></div>
        <span className="small muted">{level === "year" ? p.label : range(p)} · {lp.pace.done} of {lp.pace.total} plans · <span data-testid="level-when">{today > p.to ? "ended" : today < p.from ? `starts in ${diffDays(p.from, today)} day${diffDays(p.from, today) === 1 ? "" : "s"}` : daysLeft >= 1 ? `${Math.round(daysLeft * 2) / 2} days left` : `${fmtMin(Math.round(daysLeft * 1440))} left`}</span></span>
        <Burndown burn={lp.burn} tone={lp.pace.tone} label={`${p.label}: ${lp.pace.sentence}`} startLabel={level === "year" ? "Jan" : `${MON[+p.from.slice(5, 7) - 1]} ${+p.from.slice(8)}`} endLabel={level === "year" ? "Dec" : `${MON[+p.to.slice(5, 7) - 1]} ${+p.to.slice(8)}`} />
        <p className="focus-sentence">{lp.pace.sentence}</p>
      </div>

      {level === "week" && (
        <div className="strip week" role="list" aria-label="Days of the week">
          {kids.map((c) => { const t = tone(c), n = periodPlans(items, c).length; return (
            <button key={c.key} type="button" role="listitem" className={`strip-cell ${t}${c.from === today ? " today" : ""}${dayCls(c)}`} data-testid="strip-day"
              aria-label={`${c.label}: ${n} plan${n === 1 ? "" : "s"}, ${TONE_LABEL[t].toLowerCase()}${tripSay(c.from)}. Open day`} onClick={() => transition(() => onDay(c.from))}>
              <span>{c.label.slice(0, 3)}</span><b>{+c.from.slice(8)}</b></button>); })}
        </div>)}
      {level === "month" && (
        <div className="strip month" aria-label="Days of the month">
          {["", "M", "T", "W", "T", "F", "S", "S"].map((d, k) => <span key={k} className="small muted cal-wd" aria-hidden="true">{d}</span>)}
          {kids.map((wk) => (
            <div key={wk.key} className="cal-row" role="group" aria-label={wk.label}>
              <button type="button" className="cal-week small" data-testid="strip-week" onClick={() => transition(() => onLevel("week", wk.from))} aria-label={`Open ${wk.label}`}>{wk.short}</button>
              {childPeriods(wk).map((d) => { const inMonth = d.from >= p.from && d.from <= p.to, t = tone(d); return inMonth
                ? <button key={d.key} type="button" className={`cal-day ${t}${d.from === today ? " today" : ""}${dayCls(d)}`} data-testid="strip-day"
                    aria-label={`${d.label} ${MON[+d.from.slice(5, 7) - 1]}: ${TONE_LABEL[t].toLowerCase()}${tripSay(d.from)}. Open day`} onClick={() => transition(() => onDay(d.from))}>{+d.from.slice(8)}</button>
                : <span key={d.key} className="cal-day out" aria-hidden="true" />; })}
            </div>))}
        </div>)}
      {level === "year" && (
        <div className="strip year" role="list" aria-label="Months">
          {kids.map((m) => { const t = tone(m), mp = levelPace(m, items, now), mt = spansIn(trips, m); return (
            <button key={m.key} type="button" role="listitem" className={`month-tile ${t}${today.startsWith(m.key) ? " today" : ""}`} data-testid="strip-month"
              aria-label={`${m.label}: ${mp.pace.done} of ${mp.pace.total} done${mt.length ? `, ${mt.map((w) => w.title).join(", ")}` : ""}. Open month`} onClick={() => transition(() => onLevel("month", m.from))}>
              <span>{m.short}</span><b>{mp.pace.total ? `${Math.round((mp.pace.done / mp.pace.total) * 100)}%` : "—"}</b>
              {mt.length > 0 && <small className="tile-trip" data-testid="tile-trip">{mt[0]!.title}{mt.length > 1 ? ` +${mt.length - 1}` : ""}</small>}</button>); })}
        </div>)}

      <section className="level-list" aria-label={`Windows in ${p.label}`}>
        <h3>Windows in {p.label}</h3>
        {spans.length === 0 && <p className="small muted">None yet. A window here holds plans for the whole {level === "year" ? "year" : level}, like “Move house” or “Run a half marathon”.</p>}
        {spans.map((w) => { const pace = windowPace(w, items, now); return (
          <button key={w.id} type="button" className="win-line" data-testid="span-row" onClick={() => onOpenSpan(w.id)} aria-label={`${w.title}: ${pace.done} of ${pace.total} done, ${pace.label.toLowerCase()}. Open`}>
            <span className="grow">{w.title} <span className="small muted">· {range({ from: w.start.slice(0, 10), to: spanLastDay(w) })}</span></span>
            <Burndown burn={windowBurn(w, items, now)} tone={pace.tone} label="" mini />
            <span className={`pct ${pace.tone}`}>{pace.total ? `${Math.round((pace.done / pace.total) * 100)}%` : "—"}</span>
          </button>); })}
      </section>
      <section className="level-list" aria-label={`Plans for ${p.label} not scheduled`}>
        <h3>Not scheduled yet <span className="small muted">· {loose.length}</span></h3>
        {loose.length === 0 ? <p className="small muted">Every plan here has a window or is done.</p> : (
          <div className="lane-chips">{loose.slice(0, 12).map((i) => <button key={i.id} type="button" className="lane-chip" data-testid="level-plan" onClick={() => onOpenPlan(i.id)}>{i.text}</button>)}
            {loose.length > 12 && <span className="small muted">+{loose.length - 12} more</span>}</div>)}
      </section>
      <div className="controls level-actions">
        <button type="button" className="btn" data-testid="level-add-plan" onClick={() => onAddPlan(p)}>+ Plan this {level}</button>
        <button type="button" className="btn primary" data-testid="level-add-window" onClick={() => onNewWindow(today >= p.from && today <= p.to ? today : p.from)}>+ Window</button>
      </div>
    </section>
  );
}

/** A window over whole days: name, range, whole days or set times (slice 65), its plans and line. */
export interface SpanPlan { text: string; due: string }
export function SpanSheet({ w, period, items, now, onSave, onDelete, onAddPlan, onToggle, onClose }: {
  w?: TimeWindow; period?: Period; items: PlanItem[]; now: string;
  onSave: (w: TimeWindow, plans: SpanPlan[]) => void; onDelete?: () => void; onAddPlan?: (id: string) => void; onToggle: (id: string) => void; onClose: () => void;
}) {
  const kept = w ? spanTimes(w) : undefined;
  const [title, setTitle] = useState(w?.title ?? "");
  const [from, setFrom] = useState(w ? w.start.slice(0, 10) : period!.from);
  const [to, setTo] = useState(w ? spanLastDay(w) : period!.to);
  const [timed, setTimed] = useState(!!kept);
  const [start, setStart] = useState(kept?.start ?? "09:00");
  const [end, setEnd] = useState(kept && kept.end !== "00:00" ? kept.end : "18:00");
  const [where, setWhere] = useState(w?.where ?? "");
  const [budgetOn, setBudgetOn] = useState(!!w?.budget?.on);
  const isNew = !w;
  const level: SpanLevel = w?.level ?? (period?.level as SpanLevel) ?? "span";
  const mine = w ? windowPlans(w, items) : [];
  const pace = w ? windowPace(w, items, now) : null;
  const t = to < from ? from : to;
  const n = diffDays(t, from) + 1;
  const bad = timed && from === t && end <= start;
  const fmt = (d: string) => `${MON[+d.slice(5, 7) - 1]} ${+d.slice(8)}${from.slice(0, 4) !== to.slice(0, 4) ? ` ${d.slice(0, 4)}` : ""}`;
  const save = () => {
    if (bad) return;
    const lv: SpanLevel = w ? level : from === period?.from && t === period?.to ? level : "span";
    const base = spanWindow(lv, from, t, title || (period?.label ?? "Window"), w?.id ?? crypto.randomUUID(), w?.createdAt ?? new Date().toISOString(), timed ? { start, end } : undefined);
    const extraFields = isNew ? { ...(where.trim() ? { where: where.trim().slice(0, 80) } : {}), ...(budgetOn ? { budget: { on: true, lines: [] } } : {}) } : {};
    onSave(w ? { ...w, ...base, itemIds: w.itemIds, level: w.level } : { ...base, ...extraFields }, []);
  };
  return (
    <Modal open onClose={onClose} title={w ? w.title : period!.level === ("span" as Level) ? "New window" : `New window in ${period!.label}`}>
      <div className="grid" style={{ gap: 12 }} data-testid="span-sheet">
        <label className="field">Name<input data-autofocus value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder={isNew && period!.level === ("span" as Level) ? "e.g. Hyrox Glasgow" : period?.label ?? "Name"} data-testid="span-title" /></label>
        <div className="grid g2" style={{ gap: 10 }}>
          <label className="field">From<input type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} data-testid="span-from" /></label>
          <label className="field">To<input type="date" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} data-testid="span-to" /></label>
        </div>
        {isNew && <label className="field">Where <span className="small muted">(optional)</span><input value={where} maxLength={80} onChange={(e) => setWhere(e.target.value)} placeholder="e.g. Glasgow, United Kingdom" data-testid="span-where" /></label>}
        {isNew && <label className="wp-budget-on">
          <span><b>Has a budget</b><br /><span className="small muted">Plan and track money for this window</span></span>
          <input type="checkbox" role="switch" checked={budgetOn} onChange={(e) => setBudgetOn(e.target.checked)} data-testid="span-budget-on" />
        </label>}
        {!isNew && <div className="seg-days" role="group" aria-label="Times">
          <button type="button" className={timed ? "" : "on"} aria-pressed={!timed} data-testid="span-whole" onClick={() => setTimed(false)}>Whole days</button>
          <button type="button" className={timed ? "on" : ""} aria-pressed={timed} data-testid="span-set-times" onClick={() => setTimed(true)}>Set times</button>
        </div>}
        {timed && <div className="grid g2" style={{ gap: 10 }}>
          <label className="field">Starts {fmt(from)}<input type="time" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} data-testid="span-start" /></label>
          <label className="field">Ends {fmt(t)}<input type="time" value={end} onChange={(e) => e.target.value && setEnd(e.target.value)} data-testid="span-end" /></label>
        </div>}
        <span className={`small ${bad ? "warn-text" : "muted"}`} data-testid="span-sum">{bad ? "Pick an end after the start." : `${n} day${n === 1 ? "" : "s"} · ${fmt(from)}${timed ? ` ${start}` : ""} – ${fmt(t)}${timed ? ` ${end}` : ""}`}</span>
        {w && pace && <>
          <div className="focus-top"><strong>{pace.done} of {pace.total} done</strong><PacePill tone={pace.tone} label={pace.label} /></div>
          <Burndown burn={windowBurn(w, items, now)} tone={pace.tone} label={`${w.title}: ${pace.sentence}`} startLabel={w.start.slice(5, 10)} endLabel={spanLastDay(w).slice(5, 10)} />
          {mine.length > 0 && <ul className="win-plans">{mine.map((i) => (
            <li key={i.id} className={`win-plan${statusOf(i) === "done" ? " done" : ""}`}>
              <input type="checkbox" checked={statusOf(i) === "done"} onChange={() => onToggle(i.id)} aria-label={`${i.text} done`} />
              <span className="pbody"><span className="ptext">{i.text}</span><span className="small muted pmeta">{i.windowId && i.windowId !== w.id ? "scheduled" : i.due ? `by ${i.due.slice(5)}` : ""}</span></span>
            </li>))}</ul>}
        </>}
        <div className="controls">
          <button type="button" className="btn primary" data-testid="span-save" disabled={bad} onClick={save}>{w ? "Save" : "Create"}</button>
          {w && onAddPlan && <button type="button" className="btn" onClick={() => { save(); onAddPlan(w.id); }}>+ Plan</button>}
          {w && onDelete && <button type="button" className="btn ghost danger" onClick={onDelete}>Delete window</button>}
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- the story (Timeline, design E)
type StoryScale = "day" | "week" | "month" | "year";
const STORY_KEY = "north.plan.story";
export function StoryView({ ws, today, onOpenDay, onOpenWindows }: { ws: Workspace; today: string; onOpenDay: (d: string) => void; onOpenWindows?: () => void }) {
  const [scale, setScaleState] = useState<StoryScale>(() => { try { const v = localStorage.getItem(STORY_KEY); return v === "week" || v === "month" || v === "year" ? v : "day"; } catch { return "day"; } });
  const [anchor, setAnchor] = useState(today);
  const [now, setNow] = useState(() => localNow());
  useEffect(() => { const t = setInterval(() => setNow(localNow()), 20_000); return () => clearInterval(t); }, []);
  const setScale = (s: StoryScale) => transition(() => { setScaleState(s); setAnchor(today); try { localStorage.setItem(STORY_KEY, s); } catch { /* per-device */ } });
  const items = ws.planItems ?? [], windows = ws.windows ?? [];
  const story = useMemo(() => (scale === "day" ? dayStory(windows, items, anchor, now) : periodStory(scale, anchor, items, now, windows)), [scale, anchor, windows, items, now]);
  // Slice 146: in a week, month or year, two or more empty days, weeks or months in a row read as one line; tap to open.
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  // Rollback: "Show every line" turns folding off on this device.
  const [foldOn, setFoldOn] = useState(() => { try { return localStorage.getItem("north.story.fold") !== "off"; } catch { return true; } });
  const setFold = (on: boolean) => { setFoldOn(on); try { localStorage.setItem("north.story.fold", on ? "on" : "off"); } catch { /* private mode */ } };
  const rows = useMemo(() => (scale === "day" || !foldOn ? story.chapters.map((chapter) => ({ kind: "one" as const, chapter })) : foldStory(story.chapters)), [scale, story, foldOn]);
  const inside = new Set(rows.flatMap((r) => (r.kind === "fold" && unfolded.has(r.key) ? r.chapters.map((c) => c.key) : [])));
  const canFold = scale !== "day" && story.chapters.some((c, k, a) => c.total === 0 && c.when !== "now" && a[k + 1] && a[k + 1]!.total === 0 && a[k + 1]!.when !== "now");
  const flip = (key: string) => setUnfolded((u) => { const n = new Set(u); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const unit = scale === "week" ? "day" : scale === "month" ? "week" : "month";
  const step = (k: number) => setAnchor(scale === "day" ? addDays(anchor, k) : scale === "week" ? addDays(anchor, 7 * k) : scale === "year" ? `${+anchor.slice(0, 4) + k}-01-01` : (() => { const y = +anchor.slice(0, 4), m = +anchor.slice(5, 7) - 1 + k; const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12; return `${yy}-${String(mm + 1).padStart(2, "0")}-01`; })());
  const p = scale === "day" ? periodOf("day", anchor) : periodOf(scale, anchor);
  const title = scale === "day" ? (anchor === today ? "Today" : p.label) : scale === "week" || scale === "year" ? p.label : `${p.label} ${anchor.slice(0, 4)}`;
  const sum = story.earnedMin + story.lostMin + story.leftMin;
  const here = story.chapters.findIndex((c) => c.when === "now");
  const open = (c: (typeof story.chapters)[number]) => (scale === "day" ? (c.date === today && onOpenWindows ? onOpenWindows() : onOpenDay(c.date!)) : scale === "week" ? onOpenDay(c.date!) : transition(() => { setScaleState(scale === "year" ? "month" : "week"); setAnchor(c.date!); }));
  return (
    <section className="card story" data-testid="tl-story" aria-label="The story">
      <div className="story-head">
        <div className="story-nav">
          <button type="button" className="btn ghost" aria-label={`Previous ${scale}`} onClick={() => step(-1)}>‹</button>
          <strong data-testid="story-title">{title}</strong>
          <button type="button" className="btn ghost" aria-label={`Next ${scale}`} onClick={() => step(1)}>›</button>
        </div>
        <div className="seg" role="tablist" aria-label="Story scale">
          {(["day", "week", "month", "year"] as StoryScale[]).map((s) => <button key={s} type="button" role="tab" aria-selected={scale === s} onClick={() => setScale(s)}>{s[0]!.toUpperCase() + s.slice(1)}</button>)}
        </div>
      </div>
      {/* Slice 120 (PBI 37, design A): how busy each day was and how much got done under it. */}
      <PressureCalendar ws={ws} today={today} scale={scale} anchor={anchor} onOpenDay={onOpenDay} onZoom={(s, d) => transition(() => { setScaleState(s); setAnchor(d); })} />
      <div className="budget" data-testid="story-budget">
        <span className="small muted">Time as currency</span>
        <strong className="budget-big">{story.headline}</strong>
        {sum > 0 && <div className="budget-bar" aria-hidden="true">
          <span className="earned" style={{ flex: story.earnedMin }} /><span className="lost" style={{ flex: story.lostMin }} /><span className="left" style={{ flex: story.leftMin }} /></div>}
        <span className="small muted"><Dot tone="green" /> earned: plans done · <Dot tone="red" /> lost: planned time not turned into done plans · <Dot tone="idle" /> left</span>
      </div>
      {/* Slice 147 (asks review step 4): real minutes worked beside the minutes planned. */}
      {(() => { const pl = earnedIn(items, p.from, p.to).plannedMin, wk = workedBetween(items, p.from, p.to, now); return (
        <div className="budget story-worked" data-testid="story-worked">
          <span className="small muted">Time worked · real minutes</span>
          <strong className="budget-big"><span data-testid="story-planned">Planned {fmtMin(pl)}</span> · <span data-testid="story-worked-min">Worked {fmtMin(wk.workedMin)}</span></strong>
          <span className="small muted">{wk.workedMin
            ? `${fmtMin(wk.timedMin)} timed with ▶ · ${fmtMin(wk.setMin)} set by you (a start or end fixed by hand)`
            : "Nothing timed yet. Press ▶ on a plan to time it, or ⏱ Add time on a past day."}</span>
        </div>); })()}
      {(() => { const m = costsBetween(withWindowCosts(items, windows, ws.dayCosts), p.from, p.to); return (
        <div className="budget story-money" data-testid="story-money">
          <span className="small muted">Money · plan costs</span>
          <strong className="budget-big">{m.count ? costLabel(m, usdC) : "No costs yet"}</strong>
          <span className="small muted">{m.count ? `${m.plans.length} plan${m.plans.length === 1 ? "" : "s"} with costs · tap $ on a plan in Windows to add one` : "Tap $ on a plan in Windows to add what it cost (Eat, Work…)."}</span>
        </div>); })()}
      {/* Slice 96: did the days keep to the daily spending limit, and how much was saved or overspent. */}
      <LimitStats ws={ws} from={p.from} to={p.to} today={today} scale={scale} />
      {/* Slice 119: head starts in this period, and on-time finishes with and without one. */}
      {(() => { const l = headStartLine(headStartRecord(windows, items, p.from, p.to, now)); return l ? <p className="small muted" data-testid="story-headstart">Windows {title === "Today" ? "today" : "here"}: {l}</p> : null; })()}
      <Measures here="currency" currency={story.headline} currencyScope={`All windows · ${title}`}
        velocity={velocitySummary(windows, items, today)} velocityScope="Trip and event windows" />
      {story.chapters.length === 0 ? (
        <button type="button" className="lane-empty" onClick={onOpenWindows}>No windows {scale === "day" ? "this day" : "here"} yet. Open Windows to start one.</button>
      ) : (
        <ol className="river" data-testid="story-river">
          {rows.flatMap((r) => (r.kind === "one" ? [r.chapter] : unfolded.has(r.key) ? [r, ...r.chapters] : [r])).map((c) => {
            if ("kind" in c) {
              const open = unfolded.has(c.key);
              return (<li key={c.key} className="chapter idle story-fold" data-testid="story-fold">
                <button type="button" className="chapter-body" aria-expanded={open} onClick={() => flip(c.key)}>
                  <span className="small muted">{prettyDate(c.from)} – {prettyDate(c.to)}</span>
                  <strong className="chapter-cap idle">{c.chapters.length} {unit}s, nothing planned</strong>
                  <span className="small muted">{open ? "Fold ⌃" : "Open ›"}</span>
                </button>
              </li>);
            }
            const k = story.chapters.indexOf(c);
            return (
            <li key={c.key} className={`chapter ${c.tone} ${c.when}${inside.has(c.key) ? " folded-in" : ""}`} data-testid="story-chapter" data-tone={c.tone}>
                {k === here && <span className="you-are-here small" data-testid="story-now">you are here · {hm(now)}</span>}
                <button type="button" className="chapter-body" onClick={() => open(c)} aria-label={`${c.title}: ${c.caption}. Open`}>
                  <span className="small muted">{scale === "day" ? `${hm(c.from)}–${hm(c.to)} · ` : ""}{c.title}</span>
                  <strong className={`chapter-cap ${c.tone}`}>{c.caption}</strong>
                  {c.detail && <span className="small muted">{c.detail}</span>}
                  {(() => { const w = scale === "day" ? windows.find((x) => x.id === c.windowId) : undefined;
                    const t = w ? (() => { const a = sumCosts(plansInWindow(w, items)), b = planCostSum(w); return { spent: a.spent + b.spent, planned: a.planned + b.planned, total: a.total + b.total, count: a.count + b.count }; })() : costsBetween(withWindowCosts(items, windows, ws.dayCosts), c.from.slice(0, 10), addDays(c.to.slice(0, 10), -1));
                    return t.count ? <span className="small chapter-cost" data-testid="chapter-cost">💵 {costLabel(t, usdC)}</span> : null; })()}
                </button>
              </li>);
          })}
        </ol>)}
      {canFold && (
        <button type="button" className="linkish small" data-testid="story-fold-toggle" onClick={() => setFold(!foldOn)}>
          {foldOn ? "Show every line" : "Fold empty runs into one line"}
        </button>)}
    </section>
  );
}
function localNow() { const d = new Date(); const p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }

// ---------------------------------------------------------------- the 2-minute start (slice 46)
/** The 2-minute start, set when the plan is added (slice 47): a short field and three ideas from the plan's words. */
export function StarterField({ text, value, onChange, id = "starter" }: { text: string; value: string; onChange: (v: string) => void; id?: string }) {
  const ideas = useMemo(() => (text.trim() ? suggestStarters(text) : []), [text]);
  return (
    <div className="starter-field" data-testid={`${id}-field`}>
      <label className="field">2-minute start <span className="small muted">(optional: the first tiny step)</span>
        <input value={value} maxLength={120} onChange={(e) => onChange(e.target.value)} data-testid={`${id}-input`} placeholder={ideas[0] ?? "e.g. Open the document"} /></label>
      {ideas.length > 0 && <div className="controls">{ideas.map((x) => <button key={x} type="button" className="chip" data-testid={`${id}-idea`} aria-pressed={value === x} onClick={() => onChange(value === x ? "" : x)}>{x}</button>)}</div>}
    </div>
  );
}
/** Asked the first time you clock in to a plan (or when you edit it): its smallest first step. */
export function StarterSheet({ item, editing, onSave, onSkip, onClose }: { item: PlanItem; editing: boolean; onSave: (s: string) => void; onSkip: () => void; onClose: () => void }) {
  const ideas = useMemo(() => suggestStarters(item.text), [item.text]);
  const [text, setText] = useState(item.habit?.starter || ideas[0]!);
  return (
    <Modal open onClose={onClose} title="What's the 2-minute start?">
      <div className="grid" style={{ gap: 10 }} data-testid="starter-sheet">
        <p className="small muted" style={{ margin: 0 }}>The smallest step that gets “{item.text}” going. Tap one or type your own.</p>
        <div className="controls">{ideas.map((x) => <button key={x} type="button" className="chip" aria-pressed={text === x} onClick={() => setText(x)}>{x}</button>)}</div>
        <label className="field">2-minute start<input value={text} maxLength={120} onChange={(e) => setText(e.target.value)} data-testid="starter-input" /></label>
        <div className="controls">
          <button type="button" className="btn primary" data-testid="starter-save" disabled={!text.trim()} onClick={() => onSave(text)}>{editing ? "Save" : "Save and clock in"}</button>
          {!editing && <button type="button" className="btn" data-testid="starter-skip" onClick={onSkip}>Skip · just clock in</button>}
        </div>
        <span className="small muted">Kept for next time. Repeating plans level up from 2 minutes to 10, 25 and the full plan as you keep showing up.</span>
      </div>
    </Modal>
  );
}
/** The ring: only the first step on screen, counting down; calls onEnd once at 0 (also when NORTH reopens after it ended). */
export function RingCard({ item, windowLabel, onEnd, onSkip }: { item: PlanItem; windowLabel: string; onEnd: () => void; onSkip: () => void }) {
  const [ms, setMs] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setMs(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = ringLeft(item, ms) ?? 0, total = (item.habit?.ringMin ?? 2) * 60;
  useEffect(() => { if (left <= 0) onEnd(); }, [left <= 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const r = 94, c = 2 * Math.PI * r, frac = total ? left / total : 0;
  const mm = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  return (
    <div className="ring-card" data-testid="ring-card">
      <span className="small muted">Just start</span>
      <strong className="ring-step">{item.habit?.starter}</strong>
      <svg viewBox="0 0 220 220" width="200" height="200" role="timer" aria-label={`${mm} left of ${fmtMin(total / 60)}`}>
        <circle cx="110" cy="110" r={r} className="ring-track" />
        <circle cx="110" cy="110" r={r} className="ring-fill" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} transform="rotate(-90 110 110)" />
        <text x="110" y="118" textAnchor="middle" className="ring-time" data-testid="ring-left">{mm}</text>
        <text x="110" y="146" textAnchor="middle" className="ring-sub">left of {fmtMin(total / 60)}</text>
      </svg>
      <span className="small muted ptext">{item.text} · {windowLabel}</span>
      <button type="button" className="btn" data-testid="ring-skip" onClick={onSkip}>I'm already going · skip the ring</button>
    </div>
  );
}
/** At the end of the ring: you showed up, the week, and Keep going or Stop here. */
export function ShowedUpCard({ item, today, onKeep, onStop }: { item: PlanItem; today: string; onKeep: () => void; onStop: () => void }) {
  const days = weekDots(item, today), n = streak(item, today), lvl = levelOf(item);
  return (
    <div className="showed-up" data-testid="showed-up">
      <strong className="showed-title">✓ You showed up</strong>
      <span className="ptext">{item.text}{n > 1 ? ` · day ${n} in a row` : ""}</span>
      <div className="week-dots" aria-label={`Last 7 days: ${days.filter((d) => d.on).length} shown up`}>
        {days.map((d) => <span key={d.date} className={`wd${d.on ? " on" : ""}${d.date === today ? " today" : ""}`}>{"SMTWTFS"[new Date(`${d.date}T12:00`).getDay()]}</span>)}
      </div>
      {isHabit(item) && lvl < 4 && <span className="small muted" data-testid="unlock-progress">{Math.min(UNLOCK_SHOWUPS, recentShowUps(item, today))} of {UNLOCK_SHOWUPS} show-ups to unlock Level {lvl + 1} ({LEVEL_NAMES[lvl]})</span>}
      <button type="button" className="btn primary" data-testid="keep-going" onClick={onKeep}>Keep going · clock runs on</button>
      <button type="button" className="btn" data-testid="stop-here" onClick={onStop}>Stop here · it counts</button>
    </div>
  );
}
/** A repeating plan with 5 show-ups in 7 days: offer the next level. */
export function UnlockCard({ item, onUp, onStay }: { item: PlanItem; onUp: () => void; onStay: () => void }) {
  const lvl = levelOf(item);
  return (
    <div className="unlock" data-testid="unlock-card">
      <span className="small" style={{ color: "var(--accent)" }}>Unlocked · {UNLOCK_SHOWUPS} show-ups this week</span>
      <strong className="ptext">{item.text} · Level {lvl + 1}</strong>
      <ol className="ladder">{LEVEL_NAMES.map((n, k) => <li key={n} className={k + 1 < lvl + 1 ? "done" : k + 1 === lvl + 1 ? "next" : "locked"}><b>Level {k + 1} · {n}</b><span>{k + 1 <= lvl ? "✓ done" : k + 1 === lvl + 1 ? "next" : "🔒"}</span></li>)}</ol>
      <button type="button" className="btn primary" data-testid="level-up" onClick={onUp}>Step up to {LEVEL_NAMES[lvl]}</button>
      <button type="button" className="btn" data-testid="level-stay" onClick={onStay}>Stay at {LEVEL_NAMES[lvl - 1]} for now</button>
    </div>
  );
}

// ---------------------------------------------------------------- slice 120: the pressure calendar (PBI 37, design A)
const WDAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTH3 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const wdOf = (d: string) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7;
const dayName = (d: string) => `${WDAY[wdOf(d)]} ${+d.slice(8, 10)} ${MONTH3[+d.slice(5, 7) - 1]}`;
const pctOf = (done: number, of: number) => `${Math.round((done / of) * 100)}%`;
function PressureCell({ d, pick, picked, label }: { d: DayPressure; pick: (d: string) => void; picked: boolean; label: string }) {
  const ring = d.donePct === null ? null : Math.round(d.donePct * 100);
  return (
    <button type="button" className={`pcell h${d.heat}${d.future ? " future" : ""}`} data-testid="pressure-cell" data-date={d.date} data-heat={d.heat} aria-pressed={picked}
      aria-label={`${dayName(d.date)}: ${fmtMin(d.busyMin)} busy${ring === null ? "" : `, ${ring}% done`}`} onClick={() => pick(d.date)}>
      <span className="pnum">{label}</span>
      {ring !== null && <span className="pring" style={{ ["--p" as string]: `${ring}%` }} aria-hidden="true" />}
    </button>);
}
export function PressureCalendar({ ws, today, scale, anchor, onOpenDay, onZoom }: { ws: Workspace; today: string; scale: StoryScale; anchor: string; onOpenDay: (d: string) => void; onZoom: (s: StoryScale, d: string) => void }) {
  const windows = ws.windows ?? [], items = ws.planItems ?? [];
  const { from, to } = pressureRange(scale, anchor);
  const costItems = useMemo(() => withWindowCosts(items, windows, ws.dayCosts), [items, windows, ws.dayCosts]);
  const r = useMemo(() => pressure(windows, items, costItems, ws.dayBudget, from, to, today), [windows, items, costItems, ws.dayBudget, from, to, today]);
  const [picked, setPicked] = useState<string | null>(null);
  const inView = (d: string | null) => !!d && d >= from && d <= to;
  const sel = inView(picked) ? picked! : inView(today) ? today : (r.busiest?.date ?? from);
  const day = r.days.find((d) => d.date === sel)!;
  const goalName = (id: string) => (ws.goals ?? []).find((g) => g.id === id)?.name ?? "A goal";
  const hours = scale === "day" ? hourPressure(windows, anchor) : [];
  const lead = scale === "month" ? wdOf(from) : 0;
  return (
    <section className="pressure" data-testid="story-pressure" aria-label="How busy each day was">
      {scale === "day" ? (
        <div className="pgrid hours" aria-label="Busy by the hour">
          {hours.map((m, h) => <span key={h} className={`pcell h${m <= 0 ? 0 : Math.max(1, Math.ceil((m / 60) * 4))}`} data-testid="pressure-hour" data-min={m} title={`${String(h).padStart(2, "0")}:00 · ${m} min busy`}><span className="pnum">{h}</span></span>)}
        </div>
      ) : scale === "year" ? (
        <div className="pyear">
          {MONTH3.map((m, k) => { const mm = `${from.slice(0, 4)}-${String(k + 1).padStart(2, "0")}`; const ds = r.days.filter((d) => d.date.startsWith(mm));
            return (
              <button key={m} type="button" className="pmonth" data-testid="pressure-month" aria-label={`Open ${m}`} onClick={() => onZoom("month", `${mm}-01`)}>
                <span className="small muted">{m}</span>
                <span className="pmini">{Array.from({ length: wdOf(`${mm}-01`) }, (_, i) => <i key={`b${i}`} />)}{ds.map((d) => <i key={d.date} className={`h${d.heat}`} />)}</span>
              </button>); })}
        </div>
      ) : (
        <>
          <div className="pgrid head" aria-hidden="true">{WDAY.map((w) => <span key={w}>{w[0]}</span>)}</div>
          <div className="pgrid">
            {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
            {r.days.map((d) => <PressureCell key={d.date} d={d} pick={setPicked} picked={d.date === sel} label={String(+d.date.slice(8, 10))} />)}
          </div>
        </>)}
      <div className="plegend small muted" aria-hidden="true"><span>Calm</span>{[0, 1, 2, 3, 4].map((h) => <i key={h} className={`h${h}`} />)}<span>Busiest</span><span className="pring key" style={{ ["--p" as string]: "70%" }} /> <span>done</span></div>
      {day && (
        <div className="pday" data-testid="pressure-day">
          <div className="pday-head"><strong>{dayName(day.date)}{r.busiest?.date === day.date ? " · busiest day" : ""}</strong>
            <button type="button" className="btn ghost small" onClick={() => onOpenDay(day.date)}>Open day</button></div>
          <div className="pstats">
            <span><b>{fmtMin(day.busyMin)}</b> planned{day.windows ? ` in ${day.windows} window${day.windows === 1 ? "" : "s"}` : ""}</span>
            <span><b className={day.donePct === null ? "" : day.donePct >= 0.75 ? "pos" : day.donePct >= 0.5 ? "mid" : "over-text"}>{day.plans ? pctOf(day.done, day.plans) : "—"}</b> done{day.plans ? ` · ${day.done} of ${day.plans} plans` : ""}</span>
            <span><b className={day.limit !== null && day.spent > day.limit ? "over-text" : ""}>{usdC(day.spent)}</b> spent{day.limit !== null ? ` · limit ${usdC(day.limit)}` : ""}</span>
          </div>
          {day.goals.length > 0 && <p className="small" data-testid="pressure-goals">Goals moved: {day.goals.map((g) => `${goalName(g.goalId)} +${fmtMin(g.minutes)}`).join(", ")}</p>}
        </div>)}
      {scale !== "day" && (
        <div className="psum small" data-testid="pressure-summary">
          {r.busiest && <p>Busiest: <b>{dayName(r.busiest.date)}</b>, {fmtMin(r.busiest.busyMin)}{r.busiest.plans ? `, ${pctOf(r.busiest.done, r.busiest.plans)} done` : ""}.</p>}
          {r.underPressure && r.otherDays && r.underPressure.plans > 0 && r.otherDays.plans > 0 && <p data-testid="pressure-under">On your {r.underPressure.days === 1 ? "busiest day" : `${r.underPressure.days} busiest days`} you finished <b>{pctOf(r.underPressure.done, r.underPressure.plans)}</b> of plans; on the other days <b>{pctOf(r.otherDays.done, r.otherDays.plans)}</b>.</p>}
          {r.goalMin > 0 && <p>{fmtMin(r.goalMin)} toward goals.</p>}
          {r.limited > 0 && <p className="muted">Within the daily limit {r.within} of {r.limited} days · {usdC(r.spent)} spent.</p>}
        </div>)}
    </section>);
}

function LimitStats({ ws, from, to, today, scale }: { ws: Workspace; from: string; to: string; today: string; scale: StoryScale }) {
  const st = budgetStats(ws.dayBudget, withWindowCosts(ws.planItems ?? [], ws.windows, ws.dayCosts), from, to, today);
  const soFar = from <= today && today <= to ? " so far" : "";
  if (!st.days.length) return (
    <div className="budget story-limit" data-testid="story-limit">
      <span className="small muted">Daily spending limit</span>
      <strong className="budget-big" data-testid="story-limit-head">{from > today ? "Not started yet" : "No limit set"}</strong>
      <span className="small muted">{from > today ? "Days still to come are counted once they happen." : "Set one in Windows → Today at a glance → Set daily limit."}</span>
    </div>);
  const saved = st.saved >= 0;
  const one = scale === "day";
  return (
    <div className={`budget story-limit ${saved ? "kept" : "over"}`} data-testid="story-limit">
      <span className="small muted">Daily spending limit{soFar}</span>
      <strong className={`budget-big ${saved ? "pos" : "over-text"}`} data-testid="story-limit-head">{saved ? `Saved ${usdC(st.saved)}` : `Overspent ${usdC(-st.saved)}`}</strong>
      <span className="small" data-testid="story-limit-line">{one
        ? (st.within ? `Within the ${usdC(st.limitTotal)} limit · spent ${usdC(st.spent)}` : `Over the ${usdC(st.limitTotal)} limit · spent ${usdC(st.spent)}`)
        : <><b>{st.within} of {st.days.length}</b> days within the limit · <b>{st.streak}</b>-day streak · spent {usdC(st.spent)} of {usdC(st.limitTotal)}</>}</span>
      {!one && <ol className="limit-days" aria-label="Each day against its limit">
        {st.days.map((d) => <li key={d.day} className={d.kept ? "kept" : "over"} data-testid="story-limit-day" data-kept={d.kept ? "yes" : "no"}
          title={`${d.day}: ${usdC(d.spent)} of ${usdC(d.limit)}`} aria-label={`${d.day}: ${usdC(d.spent)} of ${usdC(d.limit)}, ${d.kept ? "within" : "over"}`} />)}
      </ol>}
    </div>);
}
