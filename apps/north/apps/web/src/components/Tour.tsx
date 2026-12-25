import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useStore } from "../store.tsx";
import { Modal } from "./ui.tsx";
import { allDemos, type TourDemo, type TourGo } from "../tour/steps.ts";
import { sampleDay } from "../tour/sample.ts";
import { todayISO } from "../time.ts";

/**
 * Slice 109: "Show me around". The list of demos, and the player that lights up one part of the screen per step on
 * the sample day (store.tour: memory only). Exit puts your own data and the page you were on back.
 */
const KEY = "north.tour";
interface Saved { seen: string[]; at?: { demo: string; step: number } }
const load = (): Saved => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? "{}"); return { seen: Array.isArray(v.seen) ? v.seen : [], at: v.at }; } catch { return { seen: [] }; } };
const save = (s: Saved) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* per-device convenience */ } };
const AUTO_MS = 7000;
const DEMO_LIST = allDemos();

export function TourList({ open, onClose, onPlay }: { open: boolean; onClose: () => void; onPlay: (demo: string, step?: number) => void }) {
  const saved = load();
  const demos = DEMO_LIST;
  const resume = saved.at && demos.find((d) => d.id === saved.at!.demo);
  return (
    <Modal open={open} onClose={onClose} title="Show me around" className="sheet-dlg">
      <div data-testid="tour-list" className="tour-list">
        <p className="small muted" style={{ margin: 0 }}>Short demos on a sample day. Your own data stays as it is: nothing you do in a demo is saved.</p>
        {resume && <button type="button" className="btn primary" data-testid="tour-resume" onClick={() => onPlay(resume.id, saved.at!.step)}>Resume “{resume.title}” · step {saved.at!.step + 1} of {resume.steps.length}</button>}
        <ul className="tour-demos">{demos.map((d, i) => (
          <li key={d.id}><button type="button" className="tour-demo" data-testid="tour-demo" data-id={d.id} onClick={() => onPlay(d.id)}>
            <span className="tour-demo-n" aria-hidden="true">{saved.seen.includes(d.id) ? "✓" : i + 1}</span>
            <span className="tour-demo-t"><b>{d.title}</b><span className="small muted">{d.blurb} · {d.steps.length} step{d.steps.length === 1 ? "" : "s"}{saved.seen.includes(d.id) ? " · seen" : ""}</span></span>
          </button></li>))}</ul>
      </div>
    </Modal>
  );
}

/** Finds the first visible element of a step's selectors. */
function findTarget(sel: string[]): HTMLElement | null {
  for (const s of sel) for (const el of document.querySelectorAll<HTMLElement>(s)) { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0) return el; }
  return null;
}

export function TourPlayer({ run, go, onExit, onAll }: {
  run: { demo: string; step: number } | null; go: (g: TourGo) => void; onExit: () => void; onAll: () => void;
}) {
  const demos = DEMO_LIST;
  const [demoId, setDemoId] = useState(run?.demo ?? "");
  const [i, setI] = useState(run?.step ?? 0);
  const [playing, setPlaying] = useState(false);
  const [list, setList] = useState(false);
  const [rect, setRect] = useState<{ x: number; y: number; w: number; h: number; top: boolean } | null>(null);
  const [found, setFound] = useState<boolean | null>(null);
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => { if (run) { setDemoId(run.demo); setI(run.step); setList(false); setPlaying(false); } }, [run]);
  const demo: TourDemo | undefined = demos.find((d) => d.id === demoId);
  const step = demo?.steps[Math.min(i, (demo?.steps.length ?? 1) - 1)];
  const last = !!demo && i >= demo.steps.length - 1;
  const next = demo ? demos[demos.indexOf(demo) + 1] : undefined;

  // Remember where you are, and mark a demo seen once its last step shows.
  useEffect(() => {
    if (!demo || !run) return;
    const s = load();
    save({ seen: last && !s.seen.includes(demo.id) ? [...s.seen, demo.id] : s.seen, at: last ? undefined : { demo: demo.id, step: i } });
  }, [demo, i, last, run]);

  // Go to the step's page, then light up its part once it is on screen.
  useLayoutEffect(() => {
    if (!step || !run) return;
    setFound(null); setRect(null);
    go(step.go);
    let tries = 0, el: HTMLElement | null = null, raf = 0, stop = false;
    const seek = () => {
      if (stop) return;
      el = findTarget(step.target);
      if (!el && tries++ < 40) { setTimeout(seek, 100); return; }
      setFound(!!el);
      if (!el) return;
      const prev = el.style.scrollMarginTop; el.style.scrollMarginTop = "96px";
      el.scrollIntoView({ block: "start", behavior: "instant" as ScrollBehavior }); el.style.scrollMarginTop = prev;
      let k = "";
      const track = () => {
        if (stop || !el) return;
        // The card sits opposite the lit part; a part taller than the room left is lit up to the card's edge.
        const pad = 6, b = el.getBoundingClientRect(), top = b.top + b.height / 2 > innerHeight * 0.55;
        const c = card.current?.getBoundingClientRect();
        let y1 = b.top - pad, y2 = b.bottom + pad;
        if (c && c.left < b.right && c.right > b.left) { if (top) y1 = Math.max(y1, c.bottom + 8); else y2 = Math.min(y2, c.top - 8); }
        const x = { x: b.left - pad, y: y1, w: b.width + pad * 2, h: Math.max(24, y2 - y1), top };
        const key = `${Math.round(x.x)},${Math.round(x.y)},${Math.round(x.w)},${Math.round(x.h)},${top}`;
        if (key !== k) { k = key; setRect(x); }
        raf = requestAnimationFrame(track);
      };
      track();
    };
    const t = setTimeout(seek, 60);
    return () => { stop = true; clearTimeout(t); cancelAnimationFrame(raf); };
  }, [step, run, go]);

  const move = useCallback((d: number) => {
    if (!demo) return;
    const n = i + d;
    if (n < 0) return;
    if (n >= demo.steps.length) { setPlaying(false); return; }
    setI(n); setList(false);
  }, [demo, i]);
  useEffect(() => {
    if (!playing || !run) return;
    if (last) { setPlaying(false); return; }
    const t = setTimeout(() => move(1), AUTO_MS);
    return () => clearTimeout(t);
  }, [playing, i, last, move, run]);
  useEffect(() => {
    if (!run) return;
    const k = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;   // a sheet on top (All demos) has the keys
      if (e.key === "ArrowRight") { e.preventDefault(); move(1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); move(-1); }
      else if (e.key === " " && (e.target as HTMLElement)?.tagName !== "BUTTON") { e.preventDefault(); setPlaying((p) => !p); }
      else if (e.key === "Escape") { e.preventDefault(); onExit(); }
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [run, move, onExit]);

  if (!run || !demo || !step) return null;
  const r = rect;
  return (
    <div className="tour" data-testid="tour">
      <div className="tour-band" data-testid="tour-band" role="status">Walkthrough · sample day · your own data is safe</div>
      {r ? <>
        <div className="tour-block" style={{ left: 0, top: 0, right: 0, height: Math.max(0, r.y) }} />
        <div className="tour-block" style={{ left: 0, top: r.y + r.h, right: 0, bottom: 0 }} />
        <div className="tour-block" style={{ left: 0, top: r.y, width: Math.max(0, r.x), height: r.h }} />
        <div className="tour-block" style={{ left: r.x + r.w, top: r.y, right: 0, height: r.h }} />
        <div className="tour-hole" data-testid="tour-hole" style={{ left: r.x, top: r.y, width: r.w, height: r.h }} />
      </> : <div className="tour-block" style={{ inset: 0 }} />}
      <div className={`tour-card${r?.top ? " top" : ""}`} ref={card} data-testid="tour-card" data-step={step.id} data-found={found === null ? "" : found ? "yes" : "no"} role="dialog" aria-label={`${demo.title}: ${step.title}`}>
        <div className="tour-head">
          <span className="small muted" data-testid="tour-progress">{demo.title} · step {i + 1} of {demo.steps.length}</span>
          <button type="button" className="btn ghost tour-x" data-testid="tour-exit" aria-label="Exit the walkthrough" onClick={onExit}>✕</button>
        </div>
        <h3 data-testid="tour-title">{step.title}</h3>
        <p data-testid="tour-body">{step.body}</p>
        {found === false && <p className="small muted" data-testid="tour-missing">This part isn't on the screen right now.</p>}
        {list && <ol className="tour-steps" data-testid="tour-step-list">{demo.steps.map((s, n) => (
          <li key={s.id}><button type="button" className={n === i ? "on" : ""} aria-current={n === i ? "step" : undefined} onClick={() => { setI(n); setList(false); }}>{n + 1}. {s.title}</button></li>))}</ol>}
        <div className="tour-ctl">
          <button type="button" className="btn" data-testid="tour-back" aria-label="Back" disabled={i === 0} onClick={() => move(-1)}>‹</button>
          <button type="button" className="btn" data-testid="tour-play" aria-label={playing ? "Pause" : "Play"} onClick={() => setPlaying((p) => !p)}>{playing ? "❚❚" : "▶"}</button>
          {last
            ? (next ? <button type="button" className="btn primary" data-testid="tour-next-demo" onClick={() => { setDemoId(next.id); setI(0); setList(false); }}>Next: {next.title}</button>
              : <button type="button" className="btn primary" data-testid="tour-done" onClick={onExit}>Done</button>)
            : <button type="button" className="btn primary" data-testid="tour-next" aria-label="Next" onClick={() => move(1)}>›</button>}
          <button type="button" className="btn ghost" data-testid="tour-steps" aria-expanded={list} onClick={() => setList((v) => !v)}>Steps</button>
          <button type="button" className="btn ghost" data-testid="tour-all" onClick={onAll}>Demos</button>
        </div>
      </div>
    </div>
  );
}

/** Starts the sample day and remembers the page to come back to. */
export function useTour() {
  const { tour } = useStore();
  const back = useRef<{ hash: string; mode: string | null } | null>(null);
  const begin = useCallback(() => {
    if (!tour.active) {
      let mode: string | null = null; try { mode = localStorage.getItem("north.plan.mode"); } catch { /* none */ }
      back.current = { hash: location.hash, mode };
      tour.start(sampleDay(todayISO()));
    }
  }, [tour]);
  const end = useCallback(() => {
    tour.stop();
    const b = back.current; back.current = null;
    if (b) {
      try { if (b.mode) localStorage.setItem("north.plan.mode", b.mode); } catch { /* none */ }
      if (b.mode) dispatchEvent(new CustomEvent("north-plan-mode", { detail: b.mode }));
      location.hash = b.hash || "#/plan";
    }
  }, [tour]);
  return { active: tour.active, begin, end };
}

/** Settings: the same way in as ⋯ and More. */
export function TourCard({ onOpen }: { onOpen: () => void }) {
  return (
    <section className="card tour-card-set" data-testid="tour-settings" aria-labelledby="tour-set-h">
      <h2 id="tour-set-h" style={{ margin: 0 }}>Show me around</h2>
      <p className="small muted" style={{ margin: "4px 0 10px" }}>Short demos of every part of NORTH on a sample day, kept up to date with each change. Your own data is never shown or changed.</p>
      <button type="button" className="btn primary" data-testid="tour-settings-open" onClick={onOpen}>Show me around</button>
    </section>
  );
}
