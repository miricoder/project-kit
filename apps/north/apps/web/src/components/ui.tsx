import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { usd, usd0 } from "../fmt.ts";
import { prettyDate } from "../time.ts";
import type { TimelineItem } from "../derive.ts";

const S = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
export const Icon = {
  settings: () => <svg {...S}><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1" /></svg>,
  devices: () => <svg {...S}><rect x="2" y="5" width="13" height="10" rx="1.5" /><path d="M5 19h7" /><rect x="17" y="8" width="5" height="11" rx="1.2" /></svg>,
  today: () => <svg {...S}><path d="M12 3 19 21 12 17 5 21Z" /></svg>,
  forecast: () => <svg {...S}><path d="M3 19h18M5 15l4-4 4 3 6-7" /></svg>,
  goals: () => <svg {...S}><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></svg>,
  workspace: () => <svg {...S}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>,
  plan: () => <svg {...S}><path d="M4 20h4L19 9l-4-4L4 16Z" /><path d="m13.5 6.5 4 4" /></svg>,
  plus: () => <svg {...S}><path d="M12 5v14M5 12h14" /></svg>,
  search: () => <svg {...S}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4-4" /></svg>,
  sun: () => <svg {...S}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>,
  moon: () => <svg {...S}><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" /></svg>,
  info: () => <svg {...S}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>,
  calendar: () => <svg {...S}><rect x="3" y="5" width="18" height="16" rx="2.5" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>,
  close: () => <svg {...S}><path d="M6 6l12 12M18 6 6 18" /></svg>,
};

export function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden="true">
      <rect width="512" height="512" rx="112" fill="#0D1420" />
      <path d="M256 72 352 408 256 352 160 408Z" fill="none" stroke="#87D4FF" strokeWidth="28" strokeLinejoin="round" />
      <path d="M256 72 256 352" stroke="#45BFFF" strokeWidth="28" strokeLinecap="round" />
    </svg>
  );
}

/** Accessible modal built on <dialog> (focus trap and Escape come from the platform). */
export function Modal({ open, onClose, title, children, className, label }: { open: boolean; onClose: () => void; title: string; children: ReactNode; className?: string; label?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) { d.showModal(); d.querySelector<HTMLElement>("[data-autofocus]")?.focus(); }
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby={label ? undefined : id} aria-label={label} className={className}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {open && (
        <div className="dlg">
          <header><h2 id={id} style={{ fontSize: 18 }}>{title}</h2>
            <button type="button" className="btn icon ghost" aria-label="Close" onClick={onClose}><Icon.close /></button></header>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function Metric({ id, label, value, valueTestId, tone, note, badge, why }: {
  id: string; label: string; value: string; valueTestId?: string; tone?: "pos" | "neg" | "warn-t"; note?: ReactNode;
  badge?: "actual" | "estimate" | "committed" | "optional"; why?: { formula: string; sources: string[] };
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="metric" data-testid={id}>
      <div className="row">
        <small>{label}</small>
        {why && <button type="button" className="why" aria-label={`How is this calculated? ${label}`} onClick={() => setOpen(true)}><Icon.info /></button>}
      </div>
      <b className={tone} data-testid={valueTestId}>{value}</b>
      {(note || badge) && <span className="small muted">{badge && <span className={`badge ${badge}`}>{badge}</span>} {note}</span>}
      {why && (
        <Modal open={open} onClose={() => setOpen(false)} title={label}>
          <p>{why.formula}</p>
          <p className="small muted">Sources: {why.sources.join(" · ") || "none yet"}</p>
        </Modal>
      )}
    </div>
  );
}

export function RunwayChart({ points, reserve, label }: { points: Array<{ date: string; checking: number }>; reserve: number; label: string }) {
  if (points.length < 2) return <p className="muted">Not enough data for a runway yet.</p>;
  const W = 640, H = 220, P = 36;
  const vals = points.map((p) => p.checking).concat([reserve, 0]);
  const min = Math.min(...vals), max = Math.max(...vals);
  const x = (i: number) => P + (i / (points.length - 1)) * (W - P * 2);
  const y = (v: number) => H - P - ((v - min) / (max - min || 1)) * (H - P * 2);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.checking).toFixed(1)}`).join(" ");
  const area = `${d} L${x(points.length - 1)},${H - P} L${x(0)},${H - P} Z`;
  const low = points.reduce((a, p) => (p.checking < a.checking ? p : a), points[0]!);
  return (
    <figure style={{ margin: 0 }}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}. Lowest checking ${usd0(low.checking)} on ${prettyDate(low.date)}; reserve ${usd0(reserve)}.`}>
        <defs><linearGradient id="rg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#45BFFF" stopOpacity="0.35" /><stop offset="1" stopColor="#45BFFF" stopOpacity="0" /></linearGradient></defs>
        <line className="axis" x1={P} x2={W - P} y1={H - P} y2={H - P} />
        {reserve > 0 && <><line x1={P} x2={W - P} y1={y(reserve)} y2={y(reserve)} stroke="#E4A93A" strokeDasharray="6 6" strokeWidth="1.5" />
          <text className="label" x={W - P} y={y(reserve) - 6} textAnchor="end">reserve {usd0(reserve)}</text></>}
        {min < 0 && <line x1={P} x2={W - P} y1={y(0)} y2={y(0)} stroke="#D85C5C" strokeWidth="1" />}
        <path d={area} fill="url(#rg)" />
        <path d={d} fill="none" stroke="#45BFFF" strokeWidth="2.5" />
        <circle cx={x(points.indexOf(low))} cy={y(low.checking)} r="5" fill="#87D4FF" />
        <text className="label" x={P} y={H - 12}>{prettyDate(points[0]!.date)}</text>
        <text className="label" x={W - P} y={H - 12} textAnchor="end">{prettyDate(points.at(-1)!.date)}</text>
      </svg>
      <figcaption className="small muted">Projected checking balance. Dashed line: reserve. Dot: lowest point ({usd0(low.checking)}, {prettyDate(low.date)}).</figcaption>
    </figure>
  );
}

export function ScenarioBars({ items }: { items: Array<{ id: string; name: string; net: number; breach: string | null }> }) {
  const max = Math.max(1, ...items.map((i) => Math.abs(i.net)));
  return (
    <div className="bars" role="list">
      {items.map((i) => (
        <div className="bar" role="listitem" key={i.id}>
          <span>{i.name}</span>
          <span className="track" aria-hidden="true"><span className={`fill${i.net < 0 ? " neg" : ""}`} style={{ width: `${(Math.abs(i.net) / max) * 100}%`, display: "block" }} /></span>
          <span className={`num ${i.net < 0 ? "neg" : "pos"}`}>{usd0(i.net, true)}{i.breach ? <span className="small warn-t"> · risk {prettyDate(i.breach)}</span> : null}</span>
        </div>
      ))}
    </div>
  );
}

export function Timeline({ items, empty }: { items: TimelineItem[]; empty: string }) {
  if (!items.length) return <p className="muted">{empty}</p>;
  return (
    <ol className="timeline">
      {items.map((i, n) => (
        <li key={n} className={i.kind}>
          <div className="when">{prettyDate(i.date, true)}</div>
          <div className="what"><strong>{i.title}</strong>{i.amountMinor !== undefined && <span className="num">{usd(i.amountMinor)}</span>}</div>
          <div className="small muted">{i.detail} · <span className={`badge ${i.status === "optional" ? "optional" : i.status === "committed" ? "committed" : "estimate"}`}>{i.status}</span></div>
        </li>
      ))}
    </ol>
  );
}
