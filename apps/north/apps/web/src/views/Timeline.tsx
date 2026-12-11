import { useEffect, useMemo, useState, type FocusEvent as RFocusEvent, type MouseEvent as RMouseEvent } from "react";
import type { Workspace } from "@north/test-fixtures";
import {
  SCALES, timelineBuckets, timelineLabel, shiftAnchor, mondayOf, PRIORITIES, STATUSES, statusOf, withStatus,
  alertLabel, formatMinutes, daySummary, type TimelineScale, type PlanItem, type PlanStatus,
} from "@north/domain";
import { useStore } from "../store.tsx";
import { Modal } from "../components/ui.tsx";
import { prettyDate } from "../time.ts";

/**
 * Plan timeline (slice 38): every plan on one board, seen by day, week, month or year.
 * Hover a note (or focus it) for its details; tap it on a phone for the same details and status buttons.
 * Read-only projection of the plans Notebook already keeps, plus status changes through the same field.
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

export function Timeline({ ws, today, onOpenDay }: { ws: Workspace; today: string; onOpenDay: (date: string) => void }) {
  const { dispatch } = useStore();
  const [scale, setScaleState] = useState<TimelineScale>(readScale);
  const [anchor, setAnchor] = useState(today);
  const [peek, setPeek] = useState<{ id: string; x: number; y: number } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const items = useMemo(() => ws.planItems ?? [], [ws.planItems]);
  const { buckets, undated } = useMemo(() => timelineBuckets(items, scale, anchor), [items, scale, anchor]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const windows = useMemo(() => new Map((ws.windows ?? []).map((w) => [w.id, w])), [ws.windows]);
  useEffect(() => { const f = () => setPeek(null); addEventListener("scroll", f, true); return () => removeEventListener("scroll", f, true); }, []);

  const setScale = (s: TimelineScale) => { setScaleState(s); try { localStorage.setItem(SCALE_KEY, JSON.stringify({ scale: s })); } catch { /* fine */ } };
  const zoom = (s: TimelineScale, d: string) => { setScale(s); setAnchor(d); };
  const setStatus = (id: string, s: PlanStatus) => dispatch({ type: "patch", patch: { planItems: items.map((i) => (i.id === id ? withStatus(i, s) : i)) } });

  const hoverOn = (id: string) => (e: RMouseEvent<HTMLElement> | RFocusEvent<HTMLElement>) => {
    if (e.type === "mouseenter" && !canHover()) return;
    const r = e.currentTarget.getBoundingClientRect();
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
        <button type="button" className="btn ghost" onClick={() => onOpenDay(b.key)}>Open this day in Notebook</button>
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
            {openItem.due && <button type="button" className="btn" onClick={() => { setOpen(null); onOpenDay(openItem.due!); }}>Edit in Notebook</button>}
          </div>)}
      </Modal>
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
      <dt>Details</dt><dd className="tl-notes">{i.notes?.trim() || <span className="muted">No description</span>}</dd>
      {(i.carried ?? 0) > 0 && <><dt>Carried</dt><dd>{i.carried}×</dd></>}
      {i.ref && <><dt>Linked</dt><dd>NORTH {i.ref.type}</dd></>}
    </dl>
  );
}

