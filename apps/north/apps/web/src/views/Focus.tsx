import { useEffect, useMemo, useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import {
  TONE_LABEL, childPeriods, clashAt, clockInPreview, dayStory, defaultRoutine, fmtMin, levelPace, minutesBetween, periodOf, periodStory, periodTone,
  periodPlans, spanLastDay, spanWindow, spansIn, statusOf, windowBurn, windowPace, windowPlans, zoneName, addDays,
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
/** Week, month or year as design A shows a window: its line and pace, a strip to drill down, its windows and unscheduled plans. */
export function LevelView({ level, date, today, now, ws, onLevel, onDay, onOpenSpan, onNewSpan, onAddPlan, onOpenPlan }: {
  level: Exclude<Level, "day">; date: string; today: string; now: string; ws: Workspace;
  onLevel: (l: Level, date: string) => void; onDay: (date: string) => void; onOpenSpan: (id: string) => void;
  onNewSpan: (p: Period) => void; onAddPlan: (p: Period) => void; onOpenPlan: (id: string) => void;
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
  return (
    <section className="level" data-testid={`level-${level}`} aria-label={p.label}>
      <div className="card focus-card">
        <div className="focus-top"><h2 className="focus-title">{p.label}</h2><PacePill tone={lp.pace.tone} label={lp.pace.label} testid="level-pace" /></div>
        <span className="small muted">{level === "year" ? p.label : range(p)} · {lp.pace.done} of {lp.pace.total} plans · {daysLeft >= 1 ? `${Math.round(daysLeft * 2) / 2} days left` : `${fmtMin(Math.round(daysLeft * 1440))} left`}</span>
        <Burndown burn={lp.burn} tone={lp.pace.tone} label={`${p.label}: ${lp.pace.sentence}`} startLabel={level === "year" ? "Jan" : `${MON[+p.from.slice(5, 7) - 1]} ${+p.from.slice(8)}`} endLabel={level === "year" ? "Dec" : `${MON[+p.to.slice(5, 7) - 1]} ${+p.to.slice(8)}`} />
        <p className="focus-sentence">{lp.pace.sentence}</p>
      </div>

      {level === "week" && (
        <div className="strip week" role="list" aria-label="Days of the week">
          {kids.map((c) => { const t = tone(c), n = periodPlans(items, c).length; return (
            <button key={c.key} type="button" role="listitem" className={`strip-cell ${t}${c.from === today ? " today" : ""}`} data-testid="strip-day"
              aria-label={`${c.label}: ${n} plan${n === 1 ? "" : "s"}, ${TONE_LABEL[t].toLowerCase()}. Open day`} onClick={() => transition(() => onDay(c.from))}>
              <span>{c.label.slice(0, 3)}</span><b>{+c.from.slice(8)}</b></button>); })}
        </div>)}
      {level === "month" && (
        <div className="strip month" aria-label="Days of the month">
          {["", "M", "T", "W", "T", "F", "S", "S"].map((d, k) => <span key={k} className="small muted cal-wd" aria-hidden="true">{d}</span>)}
          {kids.map((wk) => (
            <div key={wk.key} className="cal-row" role="group" aria-label={wk.label}>
              <button type="button" className="cal-week small" data-testid="strip-week" onClick={() => transition(() => onLevel("week", wk.from))} aria-label={`Open ${wk.label}`}>{wk.short}</button>
              {childPeriods(wk).map((d) => { const inMonth = d.from >= p.from && d.from <= p.to, t = tone(d); return inMonth
                ? <button key={d.key} type="button" className={`cal-day ${t}${d.from === today ? " today" : ""}`} data-testid="strip-day" aria-label={`${d.label} ${MON[+d.from.slice(5, 7) - 1]}: ${TONE_LABEL[t].toLowerCase()}. Open day`} onClick={() => transition(() => onDay(d.from))}>{+d.from.slice(8)}</button>
                : <span key={d.key} className="cal-day out" aria-hidden="true" />; })}
            </div>))}
        </div>)}
      {level === "year" && (
        <div className="strip year" role="list" aria-label="Months">
          {kids.map((m) => { const t = tone(m), mp = levelPace(m, items, now); return (
            <button key={m.key} type="button" role="listitem" className={`month-tile ${t}${today.startsWith(m.key) ? " today" : ""}`} data-testid="strip-month"
              aria-label={`${m.label}: ${mp.pace.done} of ${mp.pace.total} done. Open month`} onClick={() => transition(() => onLevel("month", m.from))}>
              <span>{m.short}</span><b>{mp.pace.total ? `${Math.round((mp.pace.done / mp.pace.total) * 100)}%` : "—"}</b></button>); })}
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
        <button type="button" className="btn primary" data-testid="level-add-window" onClick={() => onNewSpan(p)}>+ Window in {p.label}</button>
      </div>
    </section>
  );
}

/** A window over whole days: name, range, its plans and line. */
export function SpanSheet({ w, period, items, now, onSave, onDelete, onAddPlan, onToggle, onClose }: {
  w?: TimeWindow; period?: Period; items: PlanItem[]; now: string;
  onSave: (w: TimeWindow) => void; onDelete?: () => void; onAddPlan?: (id: string) => void; onToggle: (id: string) => void; onClose: () => void;
}) {
  const [title, setTitle] = useState(w?.title ?? "");
  const [from, setFrom] = useState(w ? w.start.slice(0, 10) : period!.from);
  const [to, setTo] = useState(w ? spanLastDay(w) : period!.to);
  const level: SpanLevel = w?.level ?? (period?.level as SpanLevel) ?? "span";
  const mine = w ? windowPlans(w, items) : [];
  const pace = w ? windowPace(w, items, now) : null;
  const save = () => {
    const t = to < from ? from : to;
    const base = spanWindow(from === period?.from && t === period?.to ? level : w?.level === level && w ? level : "span", from, t, title || (period?.label ?? "Window"), w?.id ?? crypto.randomUUID(), w?.createdAt ?? new Date().toISOString());
    onSave(w ? { ...w, ...base, itemIds: w.itemIds, level: w.level } : base);
  };
  return (
    <Modal open onClose={onClose} title={w ? w.title : `New window in ${period!.label}`}>
      <div className="grid" style={{ gap: 12 }} data-testid="span-sheet">
        <label className="field">Name<input data-autofocus value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder={period?.label ?? "Name"} data-testid="span-title" /></label>
        <div className="grid g2" style={{ gap: 10 }}>
          <label className="field">From<input type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
          <label className="field">To<input type="date" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} /></label>
        </div>
        {w && pace && <>
          <div className="focus-top"><strong>{pace.done} of {pace.total} done</strong><PacePill tone={pace.tone} label={pace.label} /></div>
          <Burndown burn={windowBurn(w, items, now)} tone={pace.tone} label={`${w.title}: ${pace.sentence}`} startLabel={w.start.slice(5, 10)} endLabel={spanLastDay(w).slice(5, 10)} />
          {mine.length > 0 && <ul className="win-plans">{mine.map((i) => (
            <li key={i.id} className={`win-plan${statusOf(i) === "done" ? " done" : ""}`}>
              <input type="checkbox" checked={statusOf(i) === "done"} onChange={() => onToggle(i.id)} aria-label={`${i.text} done`} />
              <span className="grow">{i.text}</span><span className="small muted">{i.windowId && i.windowId !== w.id ? "scheduled" : i.due ? `by ${i.due.slice(5)}` : ""}</span>
            </li>))}</ul>}
        </>}
        <div className="controls">
          <button type="button" className="btn primary" data-testid="span-save" onClick={save}>{w ? "Save" : "Make the window"}</button>
          {w && onAddPlan && <button type="button" className="btn" onClick={() => { save(); onAddPlan(w.id); }}>+ Plan</button>}
          {w && onDelete && <button type="button" className="btn ghost danger" onClick={onDelete}>Delete window</button>}
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- the story (Timeline, design E)
type StoryScale = "day" | "week" | "month";
const STORY_KEY = "north.plan.story";
export function StoryView({ ws, today, onOpenDay, onOpenWindows }: { ws: Workspace; today: string; onOpenDay: (d: string) => void; onOpenWindows?: () => void }) {
  const [scale, setScaleState] = useState<StoryScale>(() => { try { const v = localStorage.getItem(STORY_KEY); return v === "week" || v === "month" ? v : "day"; } catch { return "day"; } });
  const [anchor, setAnchor] = useState(today);
  const [now, setNow] = useState(() => localNow());
  useEffect(() => { const t = setInterval(() => setNow(localNow()), 20_000); return () => clearInterval(t); }, []);
  const setScale = (s: StoryScale) => transition(() => { setScaleState(s); setAnchor(today); try { localStorage.setItem(STORY_KEY, s); } catch { /* per-device */ } });
  const items = ws.planItems ?? [], windows = ws.windows ?? [];
  const story = useMemo(() => (scale === "day" ? dayStory(windows, items, anchor, now) : periodStory(scale, anchor, items, now)), [scale, anchor, windows, items, now]);
  const step = (k: number) => setAnchor(scale === "day" ? addDays(anchor, k) : scale === "week" ? addDays(anchor, 7 * k) : (() => { const y = +anchor.slice(0, 4), m = +anchor.slice(5, 7) - 1 + k; const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12; return `${yy}-${String(mm + 1).padStart(2, "0")}-01`; })());
  const p = scale === "day" ? periodOf("day", anchor) : periodOf(scale, anchor);
  const title = scale === "day" ? (anchor === today ? "Today" : p.label) : scale === "week" ? p.label : `${p.label} ${anchor.slice(0, 4)}`;
  const sum = story.earnedMin + story.lostMin + story.leftMin;
  const here = story.chapters.findIndex((c) => c.when === "now");
  const open = (c: (typeof story.chapters)[number]) => (scale === "day" ? (c.date === today && onOpenWindows ? onOpenWindows() : onOpenDay(c.date!)) : scale === "week" ? onOpenDay(c.date!) : transition(() => { setScaleState("week"); setAnchor(c.date!); }));
  return (
    <section className="card story" data-testid="tl-story" aria-label="The story">
      <div className="story-head">
        <div className="story-nav">
          <button type="button" className="btn ghost" aria-label={`Previous ${scale}`} onClick={() => step(-1)}>‹</button>
          <strong data-testid="story-title">{title}</strong>
          <button type="button" className="btn ghost" aria-label={`Next ${scale}`} onClick={() => step(1)}>›</button>
        </div>
        <div className="seg" role="tablist" aria-label="Story scale">
          {(["day", "week", "month"] as StoryScale[]).map((s) => <button key={s} type="button" role="tab" aria-selected={scale === s} onClick={() => setScale(s)}>{s[0]!.toUpperCase() + s.slice(1)}</button>)}
        </div>
      </div>
      <div className="budget" data-testid="story-budget">
        <span className="small muted">Time as currency</span>
        <strong className="budget-big">{story.headline}</strong>
        {sum > 0 && <div className="budget-bar" aria-hidden="true">
          <span className="earned" style={{ flex: story.earnedMin }} /><span className="lost" style={{ flex: story.lostMin }} /><span className="left" style={{ flex: story.leftMin }} /></div>}
        <span className="small muted"><Dot tone="green" /> earned: plans done · <Dot tone="red" /> lost: planned time not turned into done plans · <Dot tone="idle" /> left</span>
      </div>
      {story.chapters.length === 0 ? (
        <button type="button" className="lane-empty" onClick={onOpenWindows}>No windows {scale === "day" ? "this day" : "here"} yet. Open Windows to start one.</button>
      ) : (
        <ol className="river" data-testid="story-river">
          {story.chapters.map((c, k) => (
            <li key={c.key} className={`chapter ${c.tone} ${c.when}`} data-testid="story-chapter" data-tone={c.tone}>
              {k === here && <span className="you-are-here small" data-testid="story-now">you are here · {hm(now)}</span>}
              <button type="button" className="chapter-body" onClick={() => open(c)} aria-label={`${c.title}: ${c.caption}. Open`}>
                <span className="small muted">{scale === "day" ? `${hm(c.from)}–${hm(c.to)} · ` : ""}{c.title}</span>
                <strong className={`chapter-cap ${c.tone}`}>{c.caption}</strong>
                {c.detail && <span className="small muted">{c.detail}</span>}
              </button>
            </li>))}
        </ol>)}
    </section>
  );
}
function localNow() { const d = new Date(); const p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }
