/**
 * Slice 82 (replaces slice 78's tip boxes): a hint is a small ⓘ marker beside what it explains, with an
 * optional short question as its label. Tap it and the hint opens in a bubble over the page that
 * follows the marker as you scroll; tap the marker again, anywhere else, or press Escape and it closes. Nothing takes room until you ask.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export function Tip({ id, label, children }: { id: string; label?: string; children: ReactNode }) {
  const [pos, setPos] = useState<{ top: number; left: number; width: number; above: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null), pop = useRef<HTMLDivElement>(null);
  const popId = useId();
  const place = () => {
    const b = btn.current; if (!b) return;
    const r = b.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight;
    const width = Math.min(320, vw - 16);
    const left = Math.max(8, Math.min(r.left + r.width / 2 - width / 2, vw - width - 8));
    const above = r.bottom + 180 > vh && r.top > 200;
    setPos({ top: above ? r.top - 6 : r.bottom + 6, left, width, above });
  };
  const open = place;
  useEffect(() => {
    if (!pos) return;
    const close = () => setPos(null);
    const away = (e: PointerEvent) => { if (!pop.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); btn.current?.focus(); } };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", key, true);
    // The bubble follows its marker when the page scrolls or turns, instead of closing under your finger.
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => { document.removeEventListener("pointerdown", away, true); document.removeEventListener("keydown", key, true); window.removeEventListener("scroll", place, true); window.removeEventListener("resize", place); };
  }, [pos !== null]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span className={`qh${label ? " with-label" : ""}`} data-testid="tip" data-tip={id}>
      <button ref={btn} type="button" className="qh-btn" data-testid="tip-open" aria-expanded={!!pos} aria-controls={pos ? popId : undefined}
        aria-label={label ? `${label} (hint)` : "What is this? (hint)"} onClick={() => (pos ? setPos(null) : open())}>
        <span className="qh-i" aria-hidden="true">i</span>{label && <span className="qh-label">{label}</span>}
      </button>
      {pos && <div ref={pop} id={popId} role="note" className={`qh-pop${pos.above ? " above" : ""}`} data-testid="tip-pop"
        style={{ top: pos.top, left: pos.left, width: pos.width }}>{children}</div>}
    </span>
  );
}
