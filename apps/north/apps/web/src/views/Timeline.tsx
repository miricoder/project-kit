import { useEffect, useMemo, useRef, useState, type ReactNode, type FocusEvent as RFocusEvent, type MouseEvent as RMouseEvent } from "react";
import type { Workspace } from "@north/test-fixtures";
import {
  SCALES, timelineBuckets, timelineLabel, shiftAnchor, mondayOf, PRIORITIES, STATUSES, statusOf, withStatus,
  alertLabel, formatMinutes, daySummary, moneySeries, addDays, autoPlace, autoTarget, unplaced, membersOf, heldBy, isRest, windowsOn, defaultRoutine, localStamp, moveTo, followUpLine, refreshLabels, MONEY_SCALES, type MoneyScale, type TimelineScale, type PlanItem, type PlanStatus,
} from "@north/domain";
import { useStore } from "../store.tsx";
import { Modal } from "../components/ui.tsx";
import { prettyDate } from "../time.ts";
import { MoveSheet } from "./PlanParts.tsx";
import { StoryView } from "./Focus.tsx";
import { SchengenBandView } from "../components/SchengenPlaces.tsx";

/**
 * Plan timeline (slice 38): every plan on one board, seen by day, week, month or year.
 * Hover a note (or focus it) for its details; tap it on a phone for the same details and status buttons.
 * Read-only projection of the plans Windows keeps, plus status changes through the same field.
 */
const SCALE_KEY = "north.plan.timeline";
const readScale = (): TimelineScale => {
  try { const v = JSON.parse(localStorage.getItem(SCALE_KEY) ?? "null"); if (v && SCALES.some((s) => s.id === v.scale)) return v.scale; } catch { /* per-device convenience */ }
  return "week";
};
const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const prio = (i: PlanItem) => PRIORITIES.find((p) => p.id === (i.priority ?? "medium"))!;
const stat = (i: PlanItem) => STATUSES.find((s) => s.id === statusOf(i))!;
const canHover = () => { try { return matchMedia("(hover: hover) and (pointer: fine)").matches; } catch { return false; } };

const VIEW_KEY = "north.plan.timeline.view";
export function Timeline({ ws, today, onOpenDay, onOpenWindows, notice }: { ws: Workspace; today: string; onOpenDay: (date: string) => void; onOpenWindows?: () => void; notice?: { text: string; at: number } | null }) {
  const { dispatch } = useStore();
  const [view, setViewState] = useState<"board" | "list">(() => { try { return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "board"; } catch { return "board"; } });
  const setView = (v: "board" | "list") => { setViewState(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* per-device convenience */ } };
  const [scale, setScaleState] = useState<TimelineScale>(readScale);
  const [anchor, setAnchor] = useState(today);
  const [peek, setPeek] = useState<{ id: string; x: number; y: number } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const items = useMemo(() => ws.planItems ?? [], [ws.planItems]);
  const { buckets, undated } = useMemo(() => timelineBuckets(items, scale, anchor), [items, scale, anchor]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const windows = useMemo(() => new Map((ws.windows ?? []).map((w) => [w.id, w])), [ws.windows]);
  const peekAt = useRef(0);
  // Scrolling closes the peek, except the scroll that brought the note into view (it lands just after hovering).
  useEffect(() => { const f = () => { if (Date.now() - peekAt.current > 400) setPeek(null); }; addEventListener("scroll", f, true); return () => removeEventListener("scroll", f, true); }, []);

  const setScale = (s: TimelineScale) => { setScaleState(s); try { localStorage.setItem(SCALE_KEY, JSON.stringify({ scale: s })); } catch { /* fine */ } };
  const zoom = (s: TimelineScale, d: string) => { setScale(s); setAnchor(d); };
  const setStatus = (id: string, s: PlanStatus) => dispatch({ type: "patch", patch: { planItems: items.map((i) => (i.id === id ? withStatus(i, s, localStamp(new Date())) : i)) } });

  const hoverOn = (id: string) => (e: RMouseEvent<HTMLElement> | RFocusEvent<HTMLElement>) => {
    if (e.type === "mouseenter" && !canHover()) return;
    const r = e.currentTarget.getBoundingClientRect();
    peekAt.current = Date.now();
    setPeek({ id, x: Math.min(r.left, innerWidth - 300), y: r.bottom + 6 > innerHeight - 220 ? Math.max(8, r.top - 226) : r.bottom + 6 });
  };
  const note = (i: PlanItem, compact = false) => {
    const s = stat(i);
    return (
      <button key={i.id} type="button" className={`tl-note${compact ? " compact" : ""}${statusOf(i) === "done" ? " done" : ""}`} style={{ borderLeftColor: prio(i).color }}
        data-testid="tl-note" data-id={i.id} aria-label={`${i.text}, ${s.label}${i.time ? `, ${i.time}` : ""}. Show details`}
        onMouseEnter={hoverOn(i.id)} onMouseLeave={() => setPeek(null)} onFocus={hoverOn(i.id)} onBlur={() => setPeek(null)}
        onClick={(e) => { e.stopPropagation(); setPeek(null); setOpen(i.id); }}>
        <span className="tl-glyph" style={{ color: s.color }} aria-hidden="true">{s.glyph}</span>
        {i.time && !compact && <span className="tl-time">{i.time}</span>}
        <span className="tl-text">{i.text || "Untitled"}</span>
      </button>
    );
  };
  const empty = <p className="small muted tl-empty">No plans</p>;

  let body;
  if (scale === "day") {
    const b = buckets[0]!;
    body = (
      <div className="card tl-day" data-testid="tl-day">
        <p className="small muted">{b.items.length ? daySummary(b.items).text : "Nothing planned."}</p>
        <div className="tl-list">{b.items.length ? b.items.map((i) => note(i)) : empty}</div>
        <button type="button" className="btn ghost" onClick={() => onOpenDay(b.key)}>Plan this day in Windows</button>
      </div>);
  } else if (scale === "week") {
    body = (
      <div className="tl-week" data-testid="tl-week">
        {buckets.map((b, k) => (
          <section key={b.key} className={`card tl-cell${b.key === today ? " today" : ""}`} data-testid={`tl-day-${b.key}`}>
            <button type="button" className="tl-head" onClick={() => zoom("day", b.key)}>{WD[k]} {Number(b.key.slice(8))}<span className="small muted">{b.items.length || ""}</span></button>
            <div className="tl-list">{b.items.length ? b.items.map((i) => note(i)) : empty}</div>
          </section>))}
      </div>);
  } else if (scale === "month") {
    const lead = (new Date(`${buckets[0]!.key}T12:00:00`).getDay() + 6) % 7;
    body = (
      <div className="tl-month" data-testid="tl-month">
        {WD.map((d) => <span key={d} className="tl-wd small muted" aria-hidden="true">{d.slice(0, 2)}</span>)}
        {Array.from({ length: lead }, (_, k) => <span key={`x${k}`} />)}
        {buckets.map((b) => (
          <section key={b.key} className={`tl-mcell${b.key === today ? " today" : ""}`} data-testid={`tl-day-${b.key}`}>
            <button type="button" className="tl-mday" aria-label={`${prettyDate(b.key, true)}: ${b.items.length} plan${b.items.length === 1 ? "" : "s"}. Open day`} onClick={() => zoom("day", b.key)}>{Number(b.key.slice(8))}</button>
            {b.items.slice(0, 3).map((i) => note(i, true))}
            {b.items.length > 3 && <button type="button" className="linkish small" onClick={() => zoom("day", b.key)}>+{b.items.length - 3}</button>}
          </section>))}
      </div>);
  } else {
    body = (
      <div className="tl-year" data-testid="tl-year">
        {buckets.map((b) => {
          const counts = STATUSES.map((s) => ({ s, n: b.items.filter((i) => statusOf(i) === s.id).length }));
          return (
            <section key={b.key} className={`card tl-cell${today.startsWith(b.key) ? " today" : ""}`} data-testid={`tl-month-${b.key}`}>
              <button type="button" className="tl-head" onClick={() => zoom("month", b.from)}>{b.label}<span className="small muted">{b.items.length || ""}</span></button>
              {b.items.length > 0 && <div className="tl-bar" role="img" aria-label={counts.filter((c) => c.n).map((c) => `${c.n} ${c.s.label}`).join(", ")}>
                {counts.filter((c) => c.n).map((c) => <span key={c.s.id} style={{ flex: c.n, background: c.s.color }} />)}
              </div>}
              <div className="tl-list">{b.items.length ? b.items.slice(0, 4).map((i) => note(i, true)) : empty}</div>
              {b.items.length > 4 && <button type="button" className="linkish small" onClick={() => zoom("month", b.from)}>+{b.items.length - 4} more</button>}
            </section>);
        })}
      </div>);
  }

  const peekItem = peek ? byId.get(peek.id) : undefined;
  const openItem = open ? byId.get(open) : undefined;
  return (
    <div className="timeline" data-testid="view-timeline">
      {/* Design E (slice 44): the story first — time earned, lost and left, and a line through the windows. */}
      <StoryView ws={ws} today={today} onOpenDay={onOpenDay} onOpenWindows={onOpenWindows} />
      <SchengenBandView ws={ws} today={today} />
      <TimeMoney items={items} today={today} toggle={
        <button type="button" className="btn tl-view" data-testid="tl-view" aria-label={view === "board" ? "Show as a list" : "Show as a board"} onClick={() => setView(view === "board" ? "list" : "board")}>{view === "board" ? "List" : "Board"}</button>} />
      {notice && <p className="small muted" role="status" data-testid="tl-notice">{notice.text}</p>}
      {view === "board" && <Lanes ws={ws} today={today} onOpenDay={onOpenDay} onOpenWindows={onOpenWindows} onOpen={(id) => setOpen(id)} />}
      {view === "list" && <>
      <div className="tl-scale" role="group" aria-label="Timeline scale">
        {SCALES.map((s) => <button key={s.id} type="button" aria-pressed={scale === s.id} onClick={() => setScale(s.id)}>{s.label}</button>)}
      </div>
      <div className="tl-nav controls">
        <button type="button" className="btn" aria-label={`Previous ${scale}`} onClick={() => setAnchor(shiftAnchor(scale, anchor, -1))}>‹</button>
        <strong data-testid="tl-label">{timelineLabel(scale, anchor)}</strong>
        <button type="button" className="btn" aria-label={`Next ${scale}`} onClick={() => setAnchor(shiftAnchor(scale, anchor, 1))}>›</button>
        {!(scale === "week" ? mondayOf(anchor) === mondayOf(today) : scale === "day" ? anchor === today : anchor.slice(0, scale === "year" ? 4 : 7) === today.slice(0, scale === "year" ? 4 : 7))
          && <button type="button" className="btn ghost" onClick={() => setAnchor(today)}>Today</button>}
      </div>
      <p className="small muted tl-hint">{canHover() ? "Hover a note for details; click it to change its status." : "Tap a note for its details and status."}</p>
      {body}
      {undated.length > 0 && (
        <section className="card tl-undated" data-testid="tl-undated">
          <h3>No date</h3>
          <div className="tl-list">{undated.map((i) => note(i))}</div>
        </section>)}
      </>}

      {peekItem && (
        <div className="tl-peek card" role="tooltip" data-testid="tl-peek" style={{ left: Math.max(8, peek!.x), top: peek!.y }}>
          <Details item={peekItem} windowTitle={peekItem.windowId ? windows.get(peekItem.windowId)?.title : undefined} />
        </div>)}
      <Modal open={!!openItem} onClose={() => setOpen(null)} title={openItem?.text || "Plan"}>
        {openItem && (
          <div className="grid" style={{ gap: 12 }} data-testid="tl-details">
            <Details item={openItem} windowTitle={openItem.windowId ? windows.get(openItem.windowId)?.title : undefined} />
            <div className="controls" role="group" aria-label="Status">
              {STATUSES.map((s) => <button key={s.id} type="button" className="btn" aria-pressed={statusOf(openItem) === s.id} onClick={() => setStatus(openItem.id, s.id)}>{s.glyph} {s.label}</button>)}
            </div>
            {!openItem.due && <label className="field">Plan it for a day<input type="date" data-testid="tl-plan-day" onChange={(e) => { const d = e.target.value; if (/^\d{4}-\d{2}-\d{2}$/.test(d)) dispatch({ type: "patch", patch: { planItems: items.map((i) => (i.id === openItem.id ? { ...i, due: d } : i)) } }); }} /></label>}
            <div className="controls">
              <button type="button" className="btn primary" data-testid="tl-move" onClick={() => { setOpen(null); setMoving(openItem.id); }}>Move or follow up…</button>
              {openItem.due && <button type="button" className="btn" onClick={() => { setOpen(null); onOpenDay(openItem.due!); }}>Edit in Windows</button>}
            </div>
          </div>)}
      </Modal>
      {moving && byId.get(moving) && <MoveSheet item={byId.get(moving)!} today={today} now={localStamp(new Date())} windows={ws.windows ?? []} onClose={() => setMoving(null)}
        onMove={(t) => { const r = moveTo(ws.windows ?? [], items, moving, t, localStamp(new Date())); dispatch({ type: "patch", patch: { windows: refreshLabels(r.windows, r.items), planItems: r.items } }); setMoving(null); }} />}
    </div>
  );
}

/** Everything about one plan: when, status, reminders, what it entails. */
function Details({ item: i, windowTitle }: { item: PlanItem; windowTitle?: string }) {
  const s = stat(i), p = prio(i);
  const reminders = [
    ...(i.remindAt ? [`Reminder ${prettyDate(i.remindAt.slice(0, 10))} ${i.remindAt.slice(11, 16)}`] : []),
    ...(i.alerts ?? []).map((m) => alertLabel(m)),
  ];
  const when = i.due ? `${prettyDate(i.due, true)}${i.time ? ` · by ${i.time}` : ""}${i.durationMin ? ` · ${formatMinutes(i.durationMin)}` : ""}` : "No date";
  return (
    <dl className="tl-dl">
      <dt>Status</dt><dd><span className="tl-pill" style={{ background: s.color }}>{s.glyph} {s.label}</span></dd>
      <dt>When</dt><dd>{when}</dd>
      <dt>Priority</dt><dd><span className="tl-dot" style={{ background: p.color }} aria-hidden="true" /> {p.label}</dd>
      {i.category && <><dt>Category</dt><dd>{i.category}</dd></>}
      {windowTitle && <><dt>Window</dt><dd>{windowTitle}</dd></>}
      <dt>Reminders</dt><dd data-testid="tl-reminders">{reminders.length ? reminders.join(" · ") : i.due && i.time && !i.done ? "At the time" : "None"}</dd>
      {(i.actions?.length ?? 0) > 0 && <><dt>Action items</dt><dd data-testid="tl-actions"><ul className="tl-actions">{i.actions!.map((x) => <li key={x.id} className={x.done ? "muted" : ""}>{x.done ? "☑" : "☐"} {x.text}</li>)}</ul></dd></>}
      <dt>Details</dt><dd className="tl-notes">{i.notes?.trim() || <span className="muted">No description</span>}</dd>
      {(i.carried ?? 0) > 0 && <><dt>Carried</dt><dd>{i.carried}×</dd></>}
      {i.ref && <><dt>Linked</dt><dd>NORTH {i.ref.type}</dd></>}
    </dl>
  );
}


/**
 * Time as currency (slice 39): planned minutes are what you set out to spend, done plans are what you earned.
 * The line is the share earned per period; the dashed baseline is the previous period's share.
 */
const MONEY_KEY = "north.plan.money";
const MONEY_NAMES: Record<MoneyScale, string> = { "1D": "today", "1W": "last 7 days", "1M": "last 30 days", "1Y": "last 52 weeks", "5Y": "last 5 years" };
function TimeMoney({ items, today, toggle }: { items: PlanItem[]; today: string; toggle?: ReactNode }) {
  const [scale, setScaleState] = useState<MoneyScale>(() => { try { const v = localStorage.getItem(MONEY_KEY); if (MONEY_SCALES.includes(v as MoneyScale)) return v as MoneyScale; } catch { /* fine */ } return "1W"; });
  const [hover, setHover] = useState<number | null>(null);
  const series = useMemo(() => moneySeries(items, scale, today), [items, scale, today]);
  const setScale = (s: MoneyScale) => { setScaleState(s); setHover(null); try { localStorage.setItem(MONEY_KEY, s); } catch { /* fine */ } };
  const W = 600, H = 160, P = 8;
  const pts = series.points;
  const xs = (k: number) => P + (pts.length <= 1 ? 0 : (k * (W - 2 * P)) / (pts.length - 1));
  const ys = (r: number) => H - P - Math.min(1.2, Math.max(0, r)) / 1.2 * (H - 2 * P);
  const known = pts.map((p, k) => ({ k, r: p.ratio })).filter((p): p is { k: number; r: number } => p.r !== null);
  const path = known.map((p, n) => `${n ? "L" : "M"}${xs(p.k).toFixed(1)},${ys(p.r).toFixed(1)}`).join(" ");
  const up = (series.change ?? 0) >= 0;
  const tone = series.change === null ? "flat" : up ? "up" : "down";
  const pct = (r: number | null) => (r === null ? "—" : `${Math.round(r * 100)}%`);
  const shown = hover !== null ? pts[hover]! : null;
  const head = shown ? { r: shown.ratio, e: shown.earnedMin, p: shown.plannedMin, label: shown.label } : { r: series.now.ratio, e: series.now.earnedMin, p: series.now.plannedMin, label: null };
  const scrub = (clientX: number, el: SVGSVGElement) => {
    const b = el.getBoundingClientRect(); const x = ((clientX - b.left) / b.width) * W;
    setHover(Math.max(0, Math.min(pts.length - 1, Math.round(((x - P) / (W - 2 * P)) * (pts.length - 1)))));
  };
  return (
    <section className={`card money ${tone}`} data-testid="time-money" aria-label="Time as currency">
      <div className="money-head">
        <div className="money-top"><span className="small muted">Time as currency{head.label ? ` · ${head.label}` : ""}</span>{toggle}</div>
        <strong className="money-big" data-testid="money-ratio">{pct(head.r)}</strong>
        <span className="small" data-testid="money-earned">{formatMinutes(head.e) || "0m"} earned of {formatMinutes(head.p) || "0m"} planned</span>
        {!shown && <span className={`small money-change ${tone}`} data-testid="money-change">
          {series.change === null ? "No earlier period to compare yet" : `${up ? "▲" : "▼"} ${Math.abs(Math.round(series.change * 100))} pts vs previous period`}</span>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="money-chart" role="img" preserveAspectRatio="none"
        aria-label={`Share of planned time earned, ${MONEY_NAMES[scale]}: ${pct(series.now.ratio)}`}
        onPointerMove={(e) => scrub(e.clientX, e.currentTarget)} onPointerDown={(e) => scrub(e.clientX, e.currentTarget)} onPointerLeave={() => setHover(null)}>
        {series.before.ratio !== null && <line x1={P} x2={W - P} y1={ys(series.before.ratio)} y2={ys(series.before.ratio)} className="money-base" />}
        {path && <path d={path} className="money-line" fill="none" />}
        {known.length === 1 && <circle cx={xs(known[0]!.k)} cy={ys(known[0]!.r)} r={4} className="money-dot" />}
        {hover !== null && <line x1={xs(hover)} x2={xs(hover)} y1={P} y2={H - P} className="money-scrub" />}
        {hover !== null && pts[hover]!.ratio !== null && <circle cx={xs(hover)} cy={ys(pts[hover]!.ratio!)} r={5} className="money-dot" />}
      </svg>
      {known.length === 0 && <p className="small muted">Give plans a time or a length and mark them done; this fills in as you go.</p>}
      <div className="money-scales" role="group" aria-label="Time as currency range">
        {MONEY_SCALES.map((s) => <button key={s} type="button" aria-label={MONEY_NAMES[s]} aria-pressed={scale === s} onClick={() => setScale(s)}>{s}</button>)}
      </div>
    </section>
  );
}

/**
 * Timeline board (slice 40, design C): Now (today's windows and what has no window yet), Next (the coming
 * days) and Later (plans with no date), on one screen. The List button shows the same plans by day, week, month or year.
 */
const dayName = (d: string) => `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(`${d}T12:00`).getDay()]} ${prettyDate(d)}`;
function Lanes({ ws, today, onOpenDay, onOpenWindows, onOpen }: { ws: Workspace; today: string; onOpenDay: (d: string) => void; onOpenWindows?: () => void; onOpen: (id: string) => void }) {
  const { dispatch } = useStore();
  const [now, setNow] = useState(() => localStamp(new Date()));
  useEffect(() => { const t = setInterval(() => setNow(localStamp(new Date())), 20_000); return () => clearInterval(t); }, []);
  const [adding, setAdding] = useState("");
  const items = ws.planItems ?? [], windows = ws.windows ?? [];
  const routine = ws.routines?.[0] ?? defaultRoutine();
  const todays = windowsOn(windows, today).filter((w) => !isRest(w));
  const loose = unplaced(items, windows, today);
  const target = autoTarget(routine, windows, now);
  const open = (i: PlanItem) => !i.dropped && i.kind !== "north";
  const dueToday = items.filter((i) => open(i) && i.due === today);
  const doneToday = dueToday.filter((i) => statusOf(i) === "done").length;
  const later = items.filter((i) => open(i) && !i.due && statusOf(i) !== "done");
  const next = Array.from({ length: 6 }, (_, k) => addDays(today, k + 1)).map((d) => ({
    d, plans: items.filter((i) => open(i) && i.due === d).length, wins: windowsOn(windows, d).filter((w) => !isRest(w)).length,
  }));
  const t = (st: string) => st.slice(11, 16);
  const assign = () => {
    const a = autoPlace(routine, windows, items, now, crypto.randomUUID(), new Date().toISOString(), { now: true });
    if (a.placed) dispatch({ type: "patch", patch: { windows: a.windows, planItems: a.items } });
  };
  const addLater = () => {
    const text = adding.trim(); if (!text) return;
    dispatch({ type: "patch", patch: { planItems: [...items, { id: crypto.randomUUID(), kind: "task", text, createdAt: new Date().toISOString() }] } });
    setAdding("");
  };
  const lenLabel = (m: number) => (m % 60 ? `${m} min` : `${m / 60} h`);
  const where = routine.autoPlace === false ? "Auto-placement is off; tap Assign to place them."
    : !target ? "No free time left today; tap Assign to start a window now."
    : target.window ? `They go into ${target.window.title} at ${target.at <= now ? "once it is due" : t(target.at)}.`
    : `They go into a ${lenLabel(target.minutes)} window at ${t(target.at)}.`;
  return (
    <div className="lanes" data-testid="tl-lanes">
      <section className="lane" aria-label="Now" data-testid="lane-now">
        <div className="lane-head"><strong>Now · {dayName(today)}</strong><span className="small muted" data-testid="now-done">{doneToday}/{dueToday.length} done</span></div>
        {todays.length === 0 ? (
          <button type="button" className="lane-empty" onClick={onOpenWindows}>No windows yet today. Open Windows to start one.</button>
        ) : (
          <div className="lane-wins">
            {todays.map((w) => {
              const m = w.closed ? heldBy(w, items) : membersOf(w, items);
              const done = m.filter((i) => statusOf(i) === "done").length;
              const live = w.start <= now && now < w.end && !w.closed;
              return (
                <button key={w.id} type="button" className={`lane-win${live ? " live" : ""}${w.end <= now ? " past" : ""}`} data-testid="lane-window" data-title={w.title} onClick={onOpenWindows}
                  aria-label={`${w.title}, ${t(w.start)} to ${t(w.end)}, ${done} of ${m.length} done${live ? ", now" : ""}. Open Windows`}>
                  <span className="small muted">{t(w.start)}–{t(w.end)}</span>
                  <strong className="lane-win-title">{w.title}</strong>
                  <span className="lane-bar"><span style={{ width: `${m.length ? Math.round((done / m.length) * 100) : 0}%` }} /></span>
                  <span className="small muted">{done}/{m.length} done{live ? " · now" : ""}</span>
                </button>);
            })}
          </div>)}
        {loose.length > 0 && (
          <div className="lane-loose" data-testid="lane-unplaced">
            <span>{loose.length} plan{loose.length === 1 ? " has" : "s have"} no window. {where}</span>
            <button type="button" className="btn" onClick={assign}>Assign</button>
          </div>)}
      </section>
      <section className="lane" aria-label="Next" data-testid="lane-next">
        <div className="lane-head"><strong>Next · this week</strong><span className="small muted">{next.reduce((s, x) => s + x.plans, 0)} plans</span></div>
        <div className="lane-days">
          {next.map((x) => (
            <button key={x.d} type="button" className="lane-day" data-testid="lane-day" onClick={() => onOpenDay(x.d)} aria-label={`${dayName(x.d)}: ${x.plans} plans, ${x.wins} windows. Plan this day`}>
              <strong>{dayName(x.d)}</strong>
              <span className="small muted">{x.plans ? `${x.plans} plan${x.plans === 1 ? "" : "s"}` : "nothing yet"}{x.wins ? ` · ${x.wins} window${x.wins === 1 ? "" : "s"}` : ""}</span>
            </button>))}
        </div>
      </section>
      <section className="lane" aria-label="Later" data-testid="lane-later">
        <div className="lane-head"><strong>Later · undecided</strong><span className="small muted">{later.length}</span></div>
        <form className="lane-add" onSubmit={(e) => { e.preventDefault(); addLater(); }}>
          <input aria-label="Add for later" placeholder="Something for later…" value={adding} onChange={(e) => setAdding(e.target.value)} maxLength={120} />
          <button type="submit" className="btn" disabled={!adding.trim()}>Add</button>
        </form>
        <div className="lane-chips">
          {later.map((i) => <button key={i.id} type="button" className="lane-chip" data-testid="later-chip" onClick={() => onOpen(i.id)}>{i.text || "Untitled"}</button>)}
          {later.length === 0 && <span className="small muted">Nothing undecided. Add ideas here and give them a day when you are ready.</span>}
        </div>
      </section>
    </div>
  );
}
