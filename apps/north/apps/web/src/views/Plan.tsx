import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import type { Workspace } from "@north/test-fixtures";
import {
  PAGE_W, PAGE_H, CARD_W, CARD_H, weekFrames, matrixFrames, itemsByDay, livesOn, removeItem, newPage, starterNotebook, mondayOf,
  addDays, packPoints, strokePath, strokeHit, snapShape, wrapText, edgePoint, clampToPage, shortcutURL, reminderText, calendarFile, snapshot,
  sortPlans, daySummary, formatMinutes, PRIORITIES, STATUSES, statusOf, withStatus, movePlans, carryOver, focusRange, inFocus,
  type PlanStatus, type PlanFocus, type Priority, type PlanItem, type PlanPage, type PlanTemplate, type Rect, type Stroke, type NorthRef,
} from "@north/domain";
import { useStore } from "../store.tsx";
import { Modal } from "../components/ui.tsx";
import { story } from "../derive.ts";
import { usd0 } from "../fmt.ts";
import { prettyDate } from "../time.ts";

type Tool = "select" | "pen" | "highlighter" | "eraser" | "note" | "connect";
const TOOLS: Array<{ id: Tool; label: string; glyph: string }> = [
  { id: "select", label: "Select and move", glyph: "☝" },
  { id: "pen", label: "Pen", glyph: "✎" },
  { id: "highlighter", label: "Highlighter", glyph: "▬" },
  { id: "eraser", label: "Eraser", glyph: "⌫" },
  { id: "note", label: "Add a note", glyph: "▢" },
  { id: "connect", label: "Connect two cards", glyph: "→" },
];
const INKS = [
  { c: "#1b3a5c", n: "Blue ink" }, { c: "#1a1a1a", n: "Black ink" }, { c: "#a8321f", n: "Red ink" }, { c: "#2e7d5b", n: "Green ink" },
];
const HIGHLIGHTS = [{ c: "#f2c94c", n: "Yellow" }, { c: "#7fd6a8", n: "Green" }, { c: "#8fc9ff", n: "Blue" }];
const SANS = "Inter, system-ui, -apple-system, sans-serif";
const prioColor = (p?: Priority) => PRIORITIES.find((x) => x.id === (p ?? "medium"))!.color;
const PAPER = "#fbf8f1", FRAME = "#fffdf8", FRAME_LINE = "#ddd3c1", LABEL = "#6b5d45";
const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();

interface Snap { planItems: PlanItem[]; planPages: PlanPage[] }

/** Live text for a NORTH card: it is computed from the workspace every time, never copied. */
function northCard(ws: Workspace, ref: NorthRef, today: string, schengenLeft: number): { title: string; sub: string; accent: string } {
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

export function Plan({ ws, today }: { ws: Workspace; today: string }) {
  const { dispatch } = useStore();
  const items = ws.planItems ?? [];
  const pages = useMemo(() => [...(ws.planPages ?? [])].sort((a, b) => a.order - b.order), [ws.planPages]);
  const [pageId, setPageId] = useState<string | null>(null);
  const page = pages.find((p) => p.id === pageId) ?? pages[0];
  const [tool, setTool] = useState<Tool>("select");
  const [day, setDay] = useState<string | null>(null);
  const [focus, setFocusState] = useState<PlanFocus>(() => {
    try { const f = JSON.parse(localStorage.getItem("north.plan.focus") ?? "null"); if (f && (f.kind === "all" || f.kind === "week" || (f.kind === "day" && /^\d{4}-\d{2}-\d{2}$/.test(f.date)))) return f; } catch { /* per-device convenience */ }
    return { kind: "all" };
  });
  const [resched, setResched] = useState<null | { mode: "carry" } | { mode: "day"; date: string } | { mode: "week" }>(null);
  const [ink, setInk] = useState(INKS[0]!.c);
  const [hl, setHl] = useState(HIGHLIGHTS[0]!.c);
  const [zoom, setZoom] = useState(1);
  const [sheet, setSheet] = useState<{ id: string; isNew: boolean } | null>(null);
  const [linkEdit, setLinkEdit] = useState<string | null>(null);
  const [addPage, setAddPage] = useState(false);
  const [pageMenu, setPageMenu] = useState(false);
  const [northOpen, setNorthOpen] = useState(false);
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  const past = useRef<Snap[]>([]), future = useRef<Snap[]>([]);
  const [, bump] = useState(0);
  const svgRef = useRef<SVGSVGElement>(null);
  const schengenLeft = useMemo(() => { try { return story(ws, today).schengenRemaining; } catch { return 90; } }, [ws, today]);

  // A first visit gets a Week page and a Board page.
  useEffect(() => {
    if ((ws.planPages ?? []).length === 0) dispatch({ type: "patch", patch: { planPages: starterNotebook(now(), today, [uid(), uid()]), planItems: ws.planItems ?? [] } });
  }, [ws.planPages, ws.planItems, dispatch, today]);

  const snapNow = useCallback((): Snap => ({ planItems: ws.planItems ?? [], planPages: ws.planPages ?? [] }), [ws.planItems, ws.planPages]);
  const commit = useCallback((next: Partial<Snap>) => {
    past.current.push(snapNow()); if (past.current.length > 60) past.current.shift();
    future.current = [];
    dispatch({ type: "patch", patch: next });
    bump((n) => n + 1);
  }, [dispatch, snapNow]);
  const undo = useCallback(() => {
    const prev = past.current.pop(); if (!prev) return;
    future.current.push(snapNow()); dispatch({ type: "patch", patch: prev }); bump((n) => n + 1);
  }, [dispatch, snapNow]);
  const redo = useCallback(() => {
    const next = future.current.pop(); if (!next) return;
    past.current.push(snapNow()); dispatch({ type: "patch", patch: next }); bump((n) => n + 1);
  }, [dispatch, snapNow]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    };
    addEventListener("keydown", onKey); return () => removeEventListener("keydown", onKey);
  }, [undo, redo]);

  const setPage = useCallback((p: PlanPage) => commit({ planPages: (ws.planPages ?? []).map((x) => (x.id === p.id ? p : x)) }), [commit, ws.planPages]);

  // ------------------------------------------------------------- layout of the current page
  const byDay = useMemo(() => (page?.template === "week" && page.weekStart ? itemsByDay(items, page.weekStart) : new Map<string, PlanItem[]>()), [page, items]);
  const range = useMemo(() => focusRange(focus, today), [focus, today]);
  // A day in focus fills the whole Week page; otherwise the page shows the seven days and Notes.
  const frames = useMemo(() => {
    if (page?.template !== "week" || !page.weekStart) return [];
    const all = weekFrames(page.weekStart);
    const one = focus.kind === "day" ? all.find((f) => f.date === focus.date) : undefined;
    return one ? [{ ...one, x: 12, y: 12, w: PAGE_W - 24, h: PAGE_H - 24 }] : all;
  }, [page, focus]);
  const layout = useMemo(() => {
    const rects = new Map<string, Rect>();
    const overflow: Array<{ x: number; y: number; n: number }> = [];
    let hidden = 0;
    if (!page) return { rects, overflow, hidden };
    if (page.template === "week" && page.weekStart) {
      for (const f of frames) {
        if (!f.date) continue;
        if (!inFocus({ due: f.date }, range)) { hidden += (byDay.get(f.date) ?? []).length; continue; }
        const list = (byDay.get(f.date) ?? []).filter((i) => !page.placements[i.id]);
        const fits = Math.max(0, Math.floor((f.h - 46) / 33));
        list.slice(0, fits).forEach((it, i) => rects.set(it.id, { x: f.x + 6, y: f.y + 40 + i * 33, w: f.w - 12, h: 29 }));
        if (list.length > fits) overflow.push({ x: f.x + 9, y: f.y + f.h - 8, n: list.length - fits });
      }
    }
    for (const [id, p] of Object.entries(page.placements)) {
      const it = items.find((i) => i.id === id); if (!it) continue;
      if (!inFocus(it, range)) { hidden++; continue; }
      rects.set(id, { x: p.x, y: p.y, w: CARD_W, h: CARD_H });
    }
    if (page.template === "week" && page.weekStart && frames.length === 1)
      hidden += [...byDay.entries()].filter(([d]) => d !== frames[0]!.date).reduce((n, [, l]) => n + l.length, 0);
    return { rects, overflow, hidden };
  }, [page, byDay, items, range, frames]);
  const carry = useMemo(() => carryOver(items, today), [items, today]);
  // When Plan opens (once a day), prompt about unfinished plans left on earlier days.
  const carryChecked = useRef<string | null>(null);
  useEffect(() => {
    if (carryChecked.current === today) return;
    carryChecked.current = today;
    if (!carry.length) return;
    let asked: string | null = null;
    try { asked = localStorage.getItem("north.plan.carryAsked"); } catch { /* storage unavailable */ }
    if (asked === today) return;
    try { localStorage.setItem("north.plan.carryAsked", today); } catch { /* storage unavailable */ }
    setResched({ mode: "carry" });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today]);

  // ------------------------------------------------------------- pointer input
  const live = useRef<{ pts: Array<[number, number, number]>; tool: "pen" | "highlighter"; snapped: boolean; timer?: number } | null>(null);
  const [liveD, setLiveD] = useState<{ d: string; tool: Stroke["tool"]; color: string; size: number } | null>(null);
  const erasing = useRef<Set<string> | null>(null);
  const drag = useRef<{ id: string; dx: number; dy: number; x0: number; y0: number; moved: boolean } | null>(null);
  const [dragPos, setDragPos] = useState<{ id: string; x: number; y: number } | null>(null);

  const toPage = (e: { clientX: number; clientY: number }): [number, number] => {
    const svg = svgRef.current!, m = svg.getScreenCTM();
    if (!m) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  };
  const pressure = (e: PointerEvent | RPointerEvent): number => (e.pointerType === "pen" && e.pressure > 0 ? e.pressure : 0.5);
  const inkSize = (t: "pen" | "highlighter") => (t === "pen" ? 2.6 : 14);
  const inkColor = (t: "pen" | "highlighter") => (t === "pen" ? ink : hl);

  const renderLive = () => {
    const l = live.current; if (!l) return;
    const s = { tool: l.snapped ? "shape" as const : l.tool, size: inkSize(l.tool), points: packPoints(l.pts) };
    setLiveD({ d: strokePath(s), tool: s.tool, color: inkColor(l.tool), size: s.size });
  };

  // Two fingers always scroll, even while the pen is active: the stroke in progress is dropped.
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const panning = useRef<{ x: number; y: number } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const centre = () => { const v = [...touches.current.values()]; return { x: v.reduce((a, p) => a + p.x, 0) / v.length, y: v.reduce((a, p) => a + p.y, 0) / v.length }; };
  const onDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (!page || (e.pointerType === "mouse" && e.button !== 0)) return;
    if (e.pointerType === "touch") {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.current.size >= 2) {
        if (live.current) { clearTimeout(live.current.timer); live.current = null; setLiveD(null); }
        erasing.current = null; drag.current = null; setDragPos(null);
        panning.current = centre();
        return;
      }
    }
    const [x, y] = toPage(e);
    if (tool === "pen" || tool === "highlighter") {
      e.currentTarget.setPointerCapture(e.pointerId);
      live.current = { pts: [[x, y, pressure(e)]], tool, snapped: false };
      armSnap(); renderLive();
    } else if (tool === "eraser") {
      e.currentTarget.setPointerCapture(e.pointerId);
      erasing.current = new Set(); eraseAt(x, y);
    } else if (tool === "note") {
      createNoteAt(x, y);
    }
  };
  const armSnap = () => {
    const l = live.current; if (!l) return;
    clearTimeout(l.timer);
    l.timer = window.setTimeout(() => {
      const cur = live.current; if (!cur || cur.snapped || cur.pts.length < 6) return;
      const s = snapShape(packPoints(cur.pts));
      if (s) { cur.pts = s.points; cur.snapped = true; renderLive(); }
    }, 550);
  };
  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (panning.current) {
      const c = centre(), dx = c.x - panning.current.x, dy = c.y - panning.current.y;
      window.scrollBy(0, -dy); if (scrollRef.current) scrollRef.current.scrollLeft -= dx;
      panning.current = c; return;
    }
    if (drag.current) { moveDrag(e); return; }
    const l = live.current;
    if (l && !l.snapped) {
      const evs = (e.nativeEvent.getCoalescedEvents?.() ?? []).length ? e.nativeEvent.getCoalescedEvents() : [e.nativeEvent];
      for (const ev of evs) {
        const [x, y] = toPage(ev); const last = l.pts[l.pts.length - 1]!;
        if (Math.hypot(x - last[0], y - last[1]) < 1.2) continue;
        l.pts.push([x, y, pressure(ev)]);
        if (Math.hypot(x - last[0], y - last[1]) > 2) armSnap();
      }
      renderLive();
    } else if (erasing.current) { const [x, y] = toPage(e); eraseAt(x, y); }
  };
  const onUp = (e?: RPointerEvent<SVGSVGElement>) => {
    if (e) touches.current.delete(e.pointerId);
    if (panning.current) { if (touches.current.size < 2) panning.current = null; return; }
    if (drag.current) { endDrag(); return; }
    const l = live.current;
    if (l && page) {
      clearTimeout(l.timer);
      live.current = null; setLiveD(null);
      if (l.pts.length === 1) l.pts.push([l.pts[0]![0] + 0.5, l.pts[0]![1] + 0.5, l.pts[0]![2]]);
      const stroke: Stroke = { id: uid(), tool: l.snapped ? "shape" : l.tool, color: inkColor(l.tool), size: inkSize(l.tool), points: packPoints(l.pts) };
      setPage({ ...page, strokes: [...page.strokes, stroke] });
    }
    if (erasing.current && page) {
      const gone = erasing.current; erasing.current = null;
      if (gone.size) setPage({ ...page, strokes: page.strokes.filter((s) => !gone.has(s.id)) });
      bump((n) => n + 1);
    }
  };
  const eraseAt = (x: number, y: number) => {
    if (!page || !erasing.current) return;
    for (const s of page.strokes) if (!erasing.current.has(s.id) && strokeHit(s, x, y, 7 / zoom)) erasing.current.add(s.id);
    bump((n) => n + 1);
  };

  const createNoteAt = (x: number, y: number) => {
    if (!page) return;
    const item: PlanItem = { id: uid(), kind: "note", text: "", createdAt: now() };
    let placements = page.placements;
    const day = page.template === "week" && page.weekStart ? frames.find((f) => f.date && x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h) : undefined;
    if (day?.date) item.due = day.date;
    else placements = { ...placements, [item.id]: clampToPage(x - CARD_W / 2, y - CARD_H / 2) };
    commit({ planItems: [...items, item], planPages: (ws.planPages ?? []).map((p) => (p.id === page.id ? { ...page, placements } : p)) });
    setSheet({ id: item.id, isNew: true });
    setTool("select");
  };

  // Cards: tap opens the card; in select mode placed cards can be dragged.
  const onCardDown = (e: RPointerEvent<SVGGElement>, id: string) => {
    if (tool === "connect") {
      e.stopPropagation();
      if (!connectFrom) { setConnectFrom(id); return; }
      if (connectFrom !== id && page) {
        const link = { id: uid(), from: connectFrom, to: id };
        setPage({ ...page, links: [...page.links, link] });
        setLinkEdit(link.id);
      }
      setConnectFrom(null);
      return;
    }
    if (tool !== "select" || !page?.placements[id]) return; // day rows open on tap (click), so a swipe still scrolls
    e.stopPropagation();
    const r = layout.rects.get(id); if (!r) return;
    const [x, y] = toPage(e);
    drag.current = { id, dx: x - r.x, dy: y - r.y, x0: x, y0: y, moved: false };
    svgRef.current?.setPointerCapture(e.pointerId);
  };
  const moveDrag = (e: RPointerEvent<SVGSVGElement>) => {
    const d = drag.current!; const [x, y] = toPage(e);
    if (!d.moved && Math.hypot(x - d.x0, y - d.y0) < 6) return;
    if (!page?.placements[d.id]) return; // day cards stay in their day
    d.moved = true;
    setDragPos({ id: d.id, ...clampToPage(x - d.dx, y - d.dy) });
  };
  const endDrag = () => {
    const d = drag.current!; drag.current = null;
    if (!d.moved) { setSheet({ id: d.id, isNew: false }); return; }
    if (dragPos && page) setPage({ ...page, placements: { ...page.placements, [d.id]: { x: dragPos.x, y: dragPos.y } } });
    setDragPos(null);
  };

  // ------------------------------------------------------------- pages
  const addNewPage = (template: PlanTemplate, name: string) => {
    const p = newPage(template, uid(), now(), today, (pages[pages.length - 1]?.order ?? -1) + 1, name.trim() || undefined);
    commit({ planPages: [...(ws.planPages ?? []), p] });
    setPageId(p.id); setAddPage(false);
  };

  // ------------------------------------------------------------- share
  const sharePage = async () => {
    if (!svgRef.current || !page) return;
    setShareMsg(null);
    try {
      const blob = await svgToPng(svgRef.current);
      const file = new File([blob], `north-${page.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: page.name });
      } else {
        const url = URL.createObjectURL(blob); const a = document.createElement("a");
        a.href = url; a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        setShareMsg("Saved the page as an image. Attach it to an email to send it to yourself.");
      }
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") setShareMsg("Could not create the image of this page.");
    }
  };

  const onPageClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (tool !== "select" || page?.template !== "week" || !page.weekStart) return;
    const [x, y] = toPage(e);
    const f = frames.find((w) => w.date && x >= w.x && x <= w.x + w.w && y >= w.y && y <= w.y + w.h);
    if (f?.date) setDay(f.date);
  };
  const addPlan = (date: string, text: string, priority: Priority, time: string) => {
    const it: PlanItem = { id: uid(), kind: "task", text: text.trim(), due: date, priority, time: time || undefined, createdAt: now() };
    commit({ planItems: [...items, it] });
  };
  const toggleDone = (id: string) => commit({ planItems: items.map((i) => (i.id === id ? withStatus(i, i.done ? "committed" : "done") : i)) });
  const setStatus = (id: string, st: PlanStatus) => commit({ planItems: items.map((i) => (i.id === id ? withStatus(i, st) : i)) });
  const setFocus = (f: PlanFocus) => {
    setFocusState(f);
    try { localStorage.setItem("north.plan.focus", JSON.stringify(f)); } catch { /* per-device convenience */ }
    const r = focusRange(f, today);
    if (r && page?.template === "week" && page.weekStart !== mondayOf(r.from)) setPage({ ...page, weekStart: mondayOf(r.from) });
  };
  // The reschedule sheet: the daily prompt, a single day, or everything unfinished in view, any time.
  const reschedItems = (() => {
    if (!resched) return [];
    if (resched.mode === "carry") return carry;
    if (resched.mode === "day") return sortPlans(items.filter((i) => i.due === resched.date));
    const r = range ?? (page?.template === "week" && page.weekStart ? { from: page.weekStart, to: addDays(page.weekStart, 6) } : focusRange({ kind: "week" }, today)!);
    const inView = items.filter((i) => i.due && i.due >= r.from && i.due <= r.to && statusOf(i) !== "done");
    return [...carry.filter((c) => !inView.includes(c)), ...sortPlans(inView).sort((x, y) => x.due!.localeCompare(y.due!))];
  })();
  const carryEl = (
    <Reschedule open={!!resched && reschedItems.length > 0} items={reschedItems} today={today} carry={resched?.mode === "carry"}
      title={resched?.mode === "carry" ? "Unfinished plans" : resched?.mode === "day" ? `Reschedule ${prettyDate(resched.date, true)}` : "Reschedule plans"}
      onClose={() => setResched(null)}
      onApply={(decisions) => {
        let next = items;
        for (const [id, d] of decisions) {
          const it = next.find((i) => i.id === id); if (!it) continue;
          if (d.kind === "move") { if (d.date !== it.due) next = movePlans(next, [id], d.date); }
          else if (d.kind === "done") next = next.map((i) => (i.id === id ? withStatus(i, "done") : i));
          else if (it.due && it.due < today && statusOf(it) !== "done") next = next.map((i) => (i.id === id ? { ...i, stayed: true } : i));
        }
        if (next !== items) commit({ planItems: next });
        setResched(null);
      }} />
  );
  const carryBanner = carry.length > 0 && (
    <div className="plan-carry-banner" role="status" data-testid="plan-carry-banner">
      <span><strong>{carry.length}</strong> unfinished plan{carry.length === 1 ? "" : "s"} from earlier days</span>
      <button type="button" className="btn primary" onClick={() => setResched({ mode: "carry" })}>Decide where they go</button>
    </div>
  );

  if (!page) return <p className="muted" data-testid="view-plan">Opening your notebook…</p>;
  const sheetItem = sheet ? items.find((i) => i.id === sheet.id) : undefined;
  const drawing = tool === "pen" || tool === "highlighter" || tool === "eraser";

  const sheetEl = sheetItem && sheet ? (
    <CardSheet key={sheetItem.id} item={sheetItem} isNew={sheet.isNew} today={today} pages={pages} currentPage={page} categories={[...new Set(items.map((i) => i.category).filter((c): c is string => !!c))]}
      north={sheetItem.ref ? northCard(ws, sheetItem.ref, today, schengenLeft) : undefined}
      onClose={() => setSheet(null)}
      onSave={(next, placeOn) => {
        const planPages = (ws.planPages ?? []).map((p) => {
          if (p.template === "week") return p;
          const want = placeOn.includes(p.id), has = !!p.placements[next.id];
          if (want === has) return p;
          if (!want) { const { [next.id]: _gone, ...rest } = p.placements; return { ...p, placements: rest }; }
          return { ...p, placements: { ...p.placements, [next.id]: freeSpot(p) } };
        });
        commit({ planItems: items.map((i) => (i.id === next.id ? next : i)), planPages });
        setSheet(null);
      }}
      onDelete={() => { const r = removeItem(items, ws.planPages ?? [], sheetItem.id); commit({ planItems: r.items, planPages: r.pages }); setSheet(null); }}
    />
  ) : null;

  if (day) {
    return (
      <div className="plan" data-testid="view-plan">
        <DayPlanner date={day} today={today} items={sortPlans(items.filter((i) => i.due === day))}
          onBack={() => { setDay(null); if (page.template === "week" && page.weekStart && (day < page.weekStart || day > addDays(page.weekStart, 6))) setPage({ ...page, weekStart: mondayOf(day) }); }}
          onDay={(d) => setDay(d)} onAdd={(t, p, tm) => addPlan(day, t, p, tm)} onToggle={toggleDone} onOpen={(id) => setSheet({ id, isNew: false })}
          onStatus={setStatus} onReschedule={() => setResched({ mode: "day", date: day })} banner={carryBanner} />
        {sheetEl}
        {carryEl}
      </div>
    );
  }

  return (
    <div className="plan" data-testid="view-plan">
      <div className="plan-tabs" role="tablist" aria-label="Notebook pages">
        {pages.map((p) => (
          <button key={p.id} type="button" role="tab" aria-selected={p.id === page.id} className="plan-tab" onClick={() => { setPageId(p.id); setConnectFrom(null); }}>{p.name}</button>
        ))}
        <button type="button" className="plan-tab add" aria-label="Add a page" onClick={() => setAddPage(true)}>+</button>
        <button type="button" className="plan-tab" aria-label="Page options" onClick={() => setPageMenu(true)}>⋯</button>
      </div>

      <div className="plan-bar" role="toolbar" aria-label="Planning tools">
        {TOOLS.map((t) => (
          <button key={t.id} type="button" className="tool" aria-label={t.label} title={t.label} aria-pressed={tool === t.id}
            onClick={() => { setTool(t.id); setConnectFrom(null); }}><span aria-hidden="true">{t.glyph}</span></button>
        ))}
        {(tool === "pen" || tool === "highlighter") && <><span className="sep" />
        {(tool === "highlighter" ? HIGHLIGHTS : INKS).map((c) => (
          <button key={c.c} type="button" className="swatch" aria-label={c.n} aria-pressed={(tool === "highlighter" ? hl : ink) === c.c}
            style={{ background: c.c }} onClick={() => (tool === "highlighter" ? setHl(c.c) : setInk(c.c))} />
        ))}</>}
        <span className="sep" />
        <button type="button" className="tool" aria-label="Undo" disabled={!past.current.length} onClick={undo}>↶</button>
        <button type="button" className="tool" aria-label="Redo" disabled={!future.current.length} onClick={redo}>↷</button>
        <button type="button" className="tool" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => setZoom((z) => Math.max(1, z - 0.5))}>−</button>
        <button type="button" className="tool" aria-label="Zoom in" disabled={zoom >= 2.5} onClick={() => setZoom((z) => Math.min(2.5, z + 0.5))}>+</button>
      </div>

      {page.template === "week" && page.weekStart && (
        <div className="plan-week controls">
          <button type="button" className="btn" aria-label="Previous week" onClick={() => setPage({ ...page, weekStart: addDays(page.weekStart!, -7) })}>‹</button>
          <strong data-testid="plan-week-label">Week of {prettyDate(page.weekStart, true)}</strong>
          <button type="button" className="btn" aria-label="Next week" onClick={() => setPage({ ...page, weekStart: addDays(page.weekStart!, 7) })}>›</button>
          {page.weekStart !== mondayOf(today) && <button type="button" className="btn ghost" onClick={() => setPage({ ...page, weekStart: mondayOf(today) })}>This week</button>}
        </div>
      )}
      {carryBanner}
      <div className="plan-focus" role="group" aria-label="Focus">
        <span className="small muted">Focus</span>
        {([["all", "All"], ["week", "This week"], ["today", "Today"]] as const).map(([k, label]) => {
          const on = k === "today" ? focus.kind === "day" && focus.date === today : focus.kind === k;
          return <button key={k} type="button" className="chip" aria-pressed={on}
            onClick={() => setFocus(k === "today" ? { kind: "day", date: today } : { kind: k })}>{label}</button>;
        })}
        <label className={`chip${focus.kind === "day" && focus.date !== today ? " on" : ""}`}>
          <span className="sr-only">Focus on a day</span>
          <input type="date" aria-label="Focus on a day" value={focus.kind === "day" ? focus.date : ""}
            onChange={(e) => e.target.value && setFocus({ kind: "day", date: e.target.value })} />
        </label>
      </div>
      {range && <p className="small muted" role="status" data-testid="plan-focus-status">
        {focus.kind === "day" ? `Showing ${prettyDate(focus.date, true)} only` : "Showing this week only"}{layout.hidden ? ` · ${layout.hidden} card${layout.hidden === 1 ? "" : "s"} hidden` : ""} · <button type="button" className="linkish" onClick={() => setFocus({ kind: "all" })}>Show all</button>
      </p>}
      <div className="plan-actions controls">
        <button type="button" className="btn" onClick={() => setNorthOpen(true)}>Add NORTH card</button>
        <button type="button" className="btn" onClick={() => setResched({ mode: "week" })}>Reschedule…</button>
        <button type="button" className="btn" onClick={() => void sharePage()}>Share page</button>
        {page.template === "week" && tool === "select" && <span className="small muted">Tap a day to open it.</span>}
      </div>
      {tool === "connect" && <p className="small muted" role="status">{connectFrom ? "Now tap the card to connect it to." : "Tap the first card."}</p>}
      {tool === "note" && <p className="small muted" role="status">Tap the page to add a note{page.template === "week" ? "; tap inside a day to date it" : ""}.</p>}
      {(tool === "pen" || tool === "highlighter") && <p className="small muted hint">Hold still at the end of a circle, box or line to snap it clean. Two fingers scroll.</p>}
      {shareMsg && <p className="small muted" role="status">{shareMsg}</p>}

      <div className="plan-scroll" ref={scrollRef}>
        <svg ref={svgRef} className={`plan-page${drawing ? " drawing" : ""}`} viewBox={`0 0 ${PAGE_W} ${PAGE_H}`} width={PAGE_W} height={PAGE_H}
          style={{ width: `min(${zoom * 100}%, ${zoom * 560}px)`, height: "auto" }} role="img" aria-label={`${page.name} page`} data-testid="plan-page"
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onClick={onPageClick}>
          <defs>
            <pattern id="pg-dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="8" cy="8" r="0.9" fill="#d6ccb8" /></pattern>
            <pattern id="pg-lines" width="24" height="24" patternUnits="userSpaceOnUse"><line x1="0" y1="23.5" x2="24" y2="23.5" stroke="#e3dccd" /></pattern>
            <marker id="pg-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="#1b3a5c" /></marker>
          </defs>
          <rect width={PAGE_W} height={PAGE_H} fill={PAPER} />
          {page.template === "board" && <rect width={PAGE_W} height={PAGE_H} fill="url(#pg-dots)" />}
          {page.template === "blank" && <rect width={PAGE_W} height={PAGE_H} fill="url(#pg-lines)" />}
          {page.template === "week" && page.weekStart && frames.map((f) => (
            <g key={f.label} opacity={range && (!f.date || !inFocus({ due: f.date }, range)) ? 0.3 : 1} data-testid={f.date ? `plan-frame-${f.date}` : undefined}>
              <rect x={f.x} y={f.y} width={f.w} height={f.h} rx={10} fill={FRAME} stroke={f.date === today ? "#45bfff" : FRAME_LINE} strokeWidth={f.date === today ? 2 : 1} />
              <text x={f.x + 9} y={f.y + 18} fontSize={13} fontWeight={800} fill={LABEL} fontFamily={SANS}>{f.label}{f.date ? ` ${Number(f.date.slice(8))}` : ""}</text>
              {f.date && <text x={f.x + 9} y={f.y + 32} fontSize={9.5} fill="#8a7b62" fontFamily={SANS} data-testid="plan-day-summary">{daySummary(byDay.get(f.date) ?? []).text}</text>}
              {f.date && <text x={f.x + f.w - 14} y={f.y + 19} fontSize={14} fill="#8a7b62" fontFamily={SANS}>›</text>}
            </g>
          ))}
          {page.template === "matrix" && matrixFrames().map((f) => (
            <g key={f.label}>
              <rect x={f.x} y={f.y} width={f.w} height={f.h} rx={10} fill={FRAME} stroke={FRAME_LINE} strokeWidth={1} />
              <text x={f.x + 9} y={f.y + 18} fontSize={12} fontWeight={800} fill={LABEL} fontFamily="Inter, system-ui, sans-serif">{f.label}</text>
            </g>
          ))}
          {layout.overflow.map((o, i) => <text key={i} x={o.x} y={o.y} fontSize={10} fontWeight={700} fill={LABEL} fontFamily={SANS}>+{o.n} more · tap the day</text>)}

          {page.links.map((l) => {
            const a = rectOf(l.from, layout.rects, dragPos), b = rectOf(l.to, layout.rects, dragPos);
            if (!a || !b) return null;
            const [x1, y1] = edgePoint(a, b), [x2, y2] = edgePoint(b, a);
            const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
            return (
              <g key={l.id} className="plan-link" data-testid="plan-link" onPointerDown={(e) => { if (tool === "select") { e.stopPropagation(); setLinkEdit(l.id); } }}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={18} />
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#1b3a5c" strokeWidth={1.8} markerEnd="url(#pg-arrow)" />
                {l.label && <g><rect x={mx - l.label.length * 2.9 - 6} y={my - 9} width={l.label.length * 5.8 + 12} height={17} rx={8.5} fill="#efe7d6" />
                  <text x={mx} y={my + 3.5} fontSize={10} fontWeight={700} textAnchor="middle" fill={LABEL} fontFamily="Inter, system-ui, sans-serif">{l.label}</text></g>}
              </g>
            );
          })}

          {[...layout.rects].map(([id, r0]) => {
            const it = items.find((i) => i.id === id); if (!it) return null;
            const r = dragPos?.id === id ? { ...r0, x: dragPos.x, y: dragPos.y } : r0;
            const compact = r.h < CARD_H;
            const elsewhere = livesOn(it, pages).filter((l) => l.pageId !== page.id);
            return (
              <g key={id} className="plan-card" data-testid="plan-card" data-text={it.text} role="button" aria-label={`Card: ${it.text || "empty note"}`}
                onPointerDown={(e) => onCardDown(e, id)} style={{ touchAction: tool === "select" && page.placements[id] ? "none" : undefined }}
                onClick={(e) => { e.stopPropagation(); if (tool === "select" && !page.placements[id]) setSheet({ id, isNew: false }); }}>
                <CardShape it={it} r={r} compact={compact} north={it.ref ? northCard(ws, it.ref, today, schengenLeft) : undefined} selected={connectFrom === id} />
                {!compact && elsewhere.length > 0 && <g>
                  <rect x={r.x} y={r.y + r.h + 4} width={Math.min(r.w, elsewhere[0]!.label.length * 5.6 + 12)} height={16} rx={8} fill="#efe7d6" />
                  <text x={r.x + 6} y={r.y + r.h + 15.5} fontSize={9.5} fontWeight={700} fill={LABEL} fontFamily="Inter, system-ui, sans-serif" data-testid="plan-card-elsewhere">{elsewhere[0]!.label}</text>
                </g>}
              </g>
            );
          })}

          {page.strokes.map((s) => (
            <path key={s.id} d={strokePath(s)} fill={s.tool === "shape" ? "none" : s.color} stroke={s.tool === "shape" ? s.color : "none"}
              strokeWidth={s.tool === "shape" ? s.size : undefined} strokeLinecap="round" strokeLinejoin="round"
              opacity={erasing.current?.has(s.id) ? 0.2 : s.tool === "highlighter" ? 0.45 : 1} data-testid="plan-stroke" pointerEvents="none" />
          ))}
          {liveD && <path d={liveD.d} fill={liveD.tool === "shape" ? "none" : liveD.color} stroke={liveD.tool === "shape" ? liveD.color : "none"}
            strokeWidth={liveD.tool === "shape" ? liveD.size : undefined} strokeLinecap="round" opacity={liveD.tool === "highlighter" ? 0.45 : 1} pointerEvents="none" />}
        </svg>
      </div>

      {sheetEl}
      {carryEl}

      <LinkSheet link={page.links.find((l) => l.id === linkEdit)} onClose={() => setLinkEdit(null)}
        onSave={(label) => { setPage({ ...page, links: page.links.map((l) => (l.id === linkEdit ? { ...l, label: label.trim() || undefined } : l)) }); setLinkEdit(null); }}
        onDelete={() => { setPage({ ...page, links: page.links.filter((l) => l.id !== linkEdit) }); setLinkEdit(null); }} />

      <AddPage open={addPage} onClose={() => setAddPage(false)} onAdd={addNewPage} />
      <PageMenu open={pageMenu} page={page} canDelete={pages.length > 1} onClose={() => setPageMenu(false)}
        onRename={(name) => { setPage({ ...page, name: name.trim() || page.name }); setPageMenu(false); }}
        onDelete={() => { commit({ planPages: (ws.planPages ?? []).filter((p) => p.id !== page.id) }); setPageId(null); setPageMenu(false); }} />
      <NorthPicker open={northOpen} ws={ws} onClose={() => setNorthOpen(false)} onPick={(ref, text) => {
        const item: PlanItem = { id: uid(), kind: "north", text, ref, createdAt: now() };
        commit({ planItems: [...items, item], planPages: (ws.planPages ?? []).map((p) => (p.id === page.id ? { ...page, placements: { ...page.placements, [item.id]: freeSpot(page) } } : p)) });
        setNorthOpen(false); setTool("select");
      }} />
    </div>
  );
}

function rectOf(id: string, rects: Map<string, Rect>, drag: { id: string; x: number; y: number } | null): Rect | undefined {
  const r = rects.get(id); if (!r) return undefined;
  return drag?.id === id ? { ...r, x: drag.x, y: drag.y } : r;
}

/** First spot on a page, in a grid, that no card occupies. */
function freeSpot(p: PlanPage): { x: number; y: number } {
  const taken = Object.values(p.placements);
  for (let y = 24; y < PAGE_H - CARD_H; y += CARD_H + 70)
    for (let x = 16; x <= PAGE_W - CARD_W - 16; x += PAGE_W - CARD_W - 32)
      if (!taken.some((t) => Math.abs(t.x - x) < CARD_W && Math.abs(t.y - y) < CARD_H + 20)) return { x, y };
  return { x: 16, y: 24 };
}

function CardShape({ it, r, compact, north, selected }: { it: PlanItem; r: Rect; compact: boolean; north?: { title: string; sub: string; accent: string }; selected: boolean }) {
  const ring = selected ? <rect x={r.x - 3} y={r.y - 3} width={r.w + 6} height={r.h + 6} rx={10} fill="none" stroke="#45bfff" strokeWidth={2.5} /> : null;
  const st = statusOf(it);
  const bell = it.remindAt && !it.done ? <text x={r.x + r.w - 16} y={r.y + 14} fontSize={10}>⏰</text>
    : st === "in_progress" || st === "tbd" ? <text x={r.x + r.w - 14} y={r.y + 14} fontSize={10} fontWeight={800} fill={STATUSES.find((x) => x.id === st)!.color} fontFamily={SANS}>{STATUSES.find((x) => x.id === st)!.glyph}</text> : null;
  if (north) {
    return (<g>{ring}
      <rect x={r.x} y={r.y} width={r.w} height={r.h} rx={7} fill="#182334" />
      <rect x={r.x} y={r.y} width={4} height={r.h} rx={2} fill={north.accent} />
      <text x={r.x + 11} y={r.y + (compact ? 15 : 24)} fontSize={compact ? 11 : 13} fontWeight={700} fill="#eef4fb" fontFamily="Inter, system-ui, sans-serif">{wrapText(north.title, compact ? 24 : 22, 1)[0]}</text>
      <text x={r.x + 11} y={r.y + (compact ? 29 : 43)} fontSize={compact ? 9.5 : 11} fill="#a8b4c2" fontFamily="Inter, system-ui, sans-serif">{wrapText(north.sub, compact ? 30 : 27, 1)[0]}</text>
      {bell}</g>);
  }
  const task = it.kind === "task";
  const bar = <rect x={r.x} y={r.y} width={4} height={r.h} rx={2} fill={prioColor(it.priority)} />;
  const box = task && <rect x={r.x + 9} y={r.y + (compact ? 8 : 10)} width={12} height={12} rx={3} fill="none" stroke="#1b3a5c" strokeWidth={1.5} />;
  const tick = task && it.done && <path d={`M${r.x + 11.5} ${r.y + (compact ? 14 : 16)} l2.5 2.5 l5 -6`} stroke="#1b3a5c" strokeWidth={1.8} fill="none" />;
  const tx = r.x + (task ? 27 : 11);
  if (compact) {
    const label = `${it.time ? it.time + " " : ""}${it.text || "…"}`;
    return (<g opacity={it.done ? 0.55 : 1}>{ring}
      <rect x={r.x} y={r.y} width={r.w} height={r.h} rx={5} fill={task ? "#ffffff" : it.color ?? "#fbe7a6"} stroke="#e4dccb" />
      {bar}{box}{tick}
      <text x={tx} y={r.y + 18.5} fontSize={11.5} fontWeight={600} fill="#1d2a3a" fontFamily={SANS} textDecoration={it.done ? "line-through" : undefined}>{wrapText(label, task ? 22 : 25, 1)[0]}</text>
      {bell}</g>);
  }
  const lines = wrapText(it.text || "…", 21, 2);
  const meta = [it.due ? prettyDate(it.due) : "", it.time ?? "", it.category ?? ""].filter(Boolean).join(" · ");
  return (<g opacity={it.done ? 0.55 : 1}>{ring}
    <rect x={r.x} y={r.y} width={r.w} height={r.h} rx={7} fill={task ? "#ffffff" : it.color ?? "#fbe7a6"} stroke="#e4dccb" />
    {bar}{box}{tick}
    {lines.map((l, i) => (
      <text key={i} x={tx} y={r.y + 20 + i * 16} fontSize={13} fontWeight={600} fill="#1d2a3a" fontFamily={SANS} textDecoration={it.done ? "line-through" : undefined}>{l}</text>))}
    {meta && <text x={r.x + 11} y={r.y + r.h - 8} fontSize={9.5} fill="#7a6d57" fontFamily={SANS}>{meta}</text>}
    {bell}</g>);
}

function CardSheet({ item, isNew, pages, currentPage, north, categories, today, onClose, onSave, onDelete }: {
  item: PlanItem; isNew: boolean; today: string; pages: PlanPage[]; currentPage: PlanPage; north?: { title: string; sub: string }; categories: string[];
  onClose: () => void; onSave: (next: PlanItem, placeOn: string[]) => void; onDelete: () => void;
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
  const boards = pages.filter((p) => p.template !== "week");
  const [placeOn, setPlaceOn] = useState<string[]>(boards.filter((p) => p.placements[item.id]).map((p) => p.id));
  const [msg, setMsg] = useState<string | null>(null);
  const draft: PlanItem = { ...item, text: text.trim() || (north?.title ?? ""), kind, due: due || undefined, remindAt: remindAt || undefined, status, done: status === "done",
    priority, time: time || undefined, durationMin: Number(duration) > 0 ? Math.round(Number(duration)) : undefined,
    category: category.trim() || undefined, notes: notes.trim() || undefined };
  const places = livesOn(draft, pages.map((p) => (p.template === "week" ? p : { ...p, placements: placeOn.includes(p.id) ? { ...p.placements, [item.id]: { x: 0, y: 0 } } : Object.fromEntries(Object.entries(p.placements).filter(([k]) => k !== item.id)) })));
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
  const ics = calendarFile(draft, new Date().toISOString());
  const toCalendar = async () => {
    if (!ics) return;
    const name = `${(draft.text || "plan").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "plan"}.ics`;
    const file = new File([ics], name, { type: "text/calendar" });
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    } catch (e) { if ((e as Error)?.name === "AbortError") return; }
    const url = URL.createObjectURL(file); const a = document.createElement("a");
    a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setMsg("Calendar file created. Open it and tap Add to put it in Calendar with an alert.");
  };

  return (
    <Modal open onClose={close} title={north ? north.title : isNew ? "New note" : "Card"}>
      <form className="grid" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); if (!empty) onSave(draft, placeOn); }}>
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
          <label className="field">Category<input value={category} list="plan-categories" onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Money, Travel, Health" maxLength={30} /></label>
        </div>
        <datalist id="plan-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        {!north && <label className="field">Notes<textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Details, links, addresses" /></label>}
        <fieldset className="plan-prio" aria-label="Status"><legend className="small muted">Status</legend>
          {STATUSES.map((x) => (
            <label key={x.id} className="check"><input type="radio" name="status" checked={status === x.id} onChange={() => setStatus(x.id)} /> {x.label}</label>))}
        </fieldset>
        {boards.length > 0 && <fieldset className="plan-places"><legend className="small muted">Show on</legend>
          {boards.map((p) => (
            <label key={p.id} className="check"><input type="checkbox" checked={placeOn.includes(p.id)}
              onChange={(e) => setPlaceOn((s) => (e.target.checked ? [...s, p.id] : s.filter((x) => x !== p.id)))} /> {p.name}{p.id === currentPage.id ? " (this page)" : ""}</label>))}
        </fieldset>}
        <p className="small muted" data-testid="plan-lives-on">{places.length ? `Lives on: ${places.map((p) => p.label).join(" · ")}` : "Not on any page yet: give it a day or tick a page."}</p>
        <div className="controls">
          <button className="btn primary" type="submit" disabled={empty}>Save</button>
          <button className="btn" type="button" disabled={empty} onClick={() => void toReminders()} data-testid="plan-to-reminders">Add to Reminders</button>
          <button className="btn" type="button" disabled={empty || !ics} onClick={() => void toCalendar()} data-testid="plan-to-calendar"
            title={ics ? undefined : "Give it a day or a reminder time first"}>Add to Calendar with alert</button>
          <button className="btn ghost danger" type="button" onClick={onDelete}>Delete card</button>
        </div>
        {msg && <p className="small muted" role="status">{msg}</p>}
        <details className="small muted"><summary>Adding to Reminders and Calendar</summary>
          <p><strong>Add to Reminders</strong> opens the share sheet: choose Reminders. No setup. If Reminders is not in the row of apps, swipe it left, tap More, and turn Reminders on once.</p>
          <p><strong>Add to Calendar with alert</strong> creates a calendar event at the reminder time (or the day and deadline) with an alert, so your iPhone notifies you even when NORTH is closed.</p>
          <p>Prefer one tap with the reminder time filled in? Make a Shortcut once in the Shortcuts app: new shortcut → “Add New Reminder” using Shortcut Input → name it exactly “NORTH Reminder”. Then use{" "}
            <a href={shortcutURL(draft)} aria-disabled={empty} data-testid="plan-to-shortcut">Run my NORTH Reminder shortcut</a>. Without that shortcut, iOS says it is missing.</p>
        </details>
      </form>
    </Modal>
  );
}

function DayPlanner({ date, today, items, onBack, onDay, onAdd, onToggle, onOpen, onStatus, onReschedule, banner }: {
  date: string; today: string; items: PlanItem[]; onBack: () => void; onDay: (d: string) => void;
  onAdd: (text: string, p: Priority, time: string) => void; onToggle: (id: string) => void; onOpen: (id: string) => void;
  onStatus: (id: string, s: PlanStatus) => void; onReschedule: () => void; banner: ReactNode;
}) {
  const [text, setText] = useState(""), [prio, setPrio] = useState<Priority>("medium"), [time, setTime] = useState("");
  const sum = daySummary(items);
  const long = new Date(date + "T12:00:00").toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  const row = (i: PlanItem) => {
    const st = statusOf(i);
    return (
      <li key={i.id} className={`plan-row${st === "done" ? " done" : ""}`} data-testid="plan-day-row">
        <input type="checkbox" checked={st === "done"} onChange={() => onToggle(i.id)} aria-label={`${i.text} done`} />
        <button type="button" className="plan-row-main" onClick={() => onOpen(i.id)}>
          <span className="plan-row-title"><span className="dot" style={{ background: prioColor(i.priority) }} aria-hidden="true" />{i.text}</span>
          <span className="plan-row-meta small muted">
            {[PRIORITIES.find((p) => p.id === (i.priority ?? "medium"))!.label + " priority", i.time && `by ${i.time}`, i.durationMin && formatMinutes(i.durationMin),
              i.category, i.remindAt && st !== "done" && `⏰ ${i.remindAt.replace("T", " ")}`].filter(Boolean).join(" · ")}
          </span>
          {i.notes && <span className="small muted plan-row-notes">{i.notes}</span>}
        </button>
        <select className={`plan-status s-${st}`} value={st} aria-label={`${i.text} status`} onChange={(e) => onStatus(i.id, e.target.value as PlanStatus)}>
          {STATUSES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
        </select>
      </li>
    );
  };
  const groups = STATUSES.map((x) => ({ ...x, list: items.filter((i) => statusOf(i) === x.id) }))
    .sort((a, b) => ["in_progress", "committed", "tbd", "done"].indexOf(a.id) - ["in_progress", "committed", "tbd", "done"].indexOf(b.id));
  return (
    <section className="plan-day" aria-labelledby="plan-day-h" data-testid="plan-day">
      <div className="controls plan-day-head">
        <button type="button" className="btn" onClick={onBack}>‹ Week</button>
        <button type="button" className="btn" aria-label="Previous day" onClick={() => onDay(addDays(date, -1))}>‹</button>
        <button type="button" className="btn" aria-label="Next day" onClick={() => onDay(addDays(date, 1))}>›</button>
        {date !== today && <button type="button" className="btn ghost" onClick={() => onDay(today)}>Today</button>}
      </div>
      {banner}
      <h2 id="plan-day-h">{long}</h2>
      <p className="muted" data-testid="plan-day-summary-full">{sum.text}</p>
      <form className="card plan-add" aria-label="Add a plan" onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; onAdd(text, prio, time); setText(""); setTime(""); setPrio("medium"); }}>
        <label className="field plan-add-text">New plan<input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a plan and press Add" maxLength={120} enterKeyHint="done" /></label>
        <label className="field">Priority<select value={prio} onChange={(e) => setPrio(e.target.value as Priority)}>{PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
        <label className="field">Deadline<input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        <button className="btn primary" type="submit" disabled={!text.trim()}>Add</button>
      </form>
      {items.length > 0 && (
        <div className="controls plan-move-closed">
          <button type="button" className="btn" onClick={onReschedule}>Move plans to other days…</button>
        </div>
      )}
      {items.length === 0 && <p className="muted">Nothing planned yet. Add plans above; tap a plan for reminders, duration, category and notes.</p>}
      {groups.filter((g) => g.list.length).map((g) => (
        <div key={g.id}>
          <h3 className="small muted plan-group-h" style={{ marginTop: 14 }}><span style={{ color: g.color }} aria-hidden="true">{g.glyph}</span> {g.label} · {g.list.length}</h3>
          <ul className="plan-rows" aria-label={`${g.label} plans`}>{g.list.map(row)}</ul>
        </div>
      ))}
    </section>
  );
}

type Decision = { kind: "move"; date: string } | { kind: "done" } | { kind: "keep" };
/**
 * Choose a day for each plan, one by one or all at once. Used for the daily prompt about
 * unfinished plans from earlier days, and any time from a day or the notebook.
 */
function Reschedule({ open, title, items, today, carry, onClose, onApply }: {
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

function LinkSheet({ link, onClose, onSave, onDelete }: { link?: { label?: string }; onClose: () => void; onSave: (label: string) => void; onDelete: () => void }) {
  const [label, setLabel] = useState("");
  useEffect(() => { setLabel(link?.label ?? ""); }, [link]);
  return (
    <Modal open={!!link} onClose={onClose} title="Connector">
      <form className="grid" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); onSave(label); }}>
        <label className="field">Label (optional)<input data-autofocus value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. uses days, offsets, depends on" maxLength={40} /></label>
        <div className="controls"><button className="btn primary" type="submit">Save</button><button className="btn ghost danger" type="button" onClick={onDelete}>Remove connector</button></div>
      </form>
    </Modal>
  );
}

function AddPage({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (t: PlanTemplate, name: string) => void }) {
  const [name, setName] = useState("");
  const kinds: Array<{ t: PlanTemplate; label: string; about: string }> = [
    { t: "week", label: "Week", about: "Seven day frames; dated cards appear in their day." },
    { t: "board", label: "Board", about: "Dotted canvas for cards, connectors and ink." },
    { t: "matrix", label: "Priority matrix", about: "Urgent and important quadrants." },
    { t: "blank", label: "Lined paper", about: "Write freely." },
  ];
  return (
    <Modal open={open} onClose={onClose} title="Add a page">
      <label className="field">Name (optional)<input data-autofocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Trip plan" maxLength={30} /></label>
      <div className="grid" style={{ gap: 8, marginTop: 12 }}>
        {kinds.map((k) => <button key={k.t} type="button" className="btn" style={{ justifyContent: "flex-start", textAlign: "left" }} onClick={() => { onAdd(k.t, name); setName(""); }}>
          <span><strong>{k.label}</strong><br /><span className="small muted">{k.about}</span></span></button>)}
      </div>
    </Modal>
  );
}

function PageMenu({ open, page, canDelete, onClose, onRename, onDelete }: { open: boolean; page: PlanPage; canDelete: boolean; onClose: () => void; onRename: (n: string) => void; onDelete: () => void }) {
  const [name, setName] = useState(page.name);
  useEffect(() => { if (open) setName(page.name); }, [open, page.name]);
  return (
    <Modal open={open} onClose={onClose} title="Page options">
      <form className="grid" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); onRename(name); }}>
        <label className="field">Page name<input data-autofocus value={name} onChange={(e) => setName(e.target.value)} maxLength={30} /></label>
        <div className="controls"><button className="btn primary" type="submit">Rename</button>
          {canDelete && <button className="btn ghost danger" type="button" onClick={onDelete}>Delete this page</button>}</div>
        <p className="small muted">Deleting a page removes its ink and connectors. Cards stay in the notebook.</p>
      </form>
    </Modal>
  );
}

function NorthPicker({ open, ws, onClose, onPick }: { open: boolean; ws: Workspace; onClose: () => void; onPick: (ref: NorthRef, text: string) => void }) {
  const groups: Array<{ title: string; rows: Array<{ ref: NorthRef; text: string }> }> = [
    { title: "Travel", rows: [{ ref: { type: "schengen", id: "schengen" }, text: "Schengen days" }, ...ws.trips.map((t) => ({ ref: { type: "trip" as const, id: t.id }, text: t.name }))] },
    { title: "Commitments", rows: ws.rules.map((r) => ({ ref: { type: "rule" as const, id: r.id }, text: r.name ?? r.category ?? "Commitment" })) },
    { title: "Accounts", rows: ws.accounts.map((a) => ({ ref: { type: "account" as const, id: a.id }, text: a.name })) },
  ];
  return (
    <Modal open={open} onClose={onClose} title="Add a NORTH card">
      <p className="small muted">The card shows live figures from your workspace and updates when they change.</p>
      {groups.filter((g) => g.rows.length).map((g) => (
        <section key={g.title} style={{ marginTop: 10 }}><h3 className="small muted">{g.title}</h3>
          <div className="grid" style={{ gap: 6 }}>{g.rows.map((r) => <button key={r.ref.type + r.ref.id} type="button" className="btn" style={{ justifyContent: "flex-start" }} onClick={() => onPick(r.ref, r.text)}>{r.text}</button>)}</div>
        </section>))}
    </Modal>
  );
}

/** Render the page SVG to a PNG (2x) for sharing to Mail, Messages or Files. */
async function svgToPng(svg: SVGSVGElement): Promise<Blob> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(PAGE_W)); clone.setAttribute("height", String(PAGE_H));
  clone.removeAttribute("style");
  const src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(clone));
  const img = new Image();
  await new Promise<void>((ok, fail) => { img.onload = () => ok(); img.onerror = () => fail(new Error("render failed")); img.src = src; });
  const c = document.createElement("canvas"); c.width = PAGE_W * 2; c.height = PAGE_H * 2;
  const g = c.getContext("2d")!; g.scale(2, 2); g.drawImage(img, 0, 0);
  return new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error("no image"))), "image/png"));
}
