/**
 * Slice 125 (PBI 6, owner-approved design A, 2026-12-28): the glance row at the top of Today. One row of 4 tiles:
 * Time left · Money left · 1% today · Next. Time left and Money left open Today at a glance; 1% today opens each
 * goal with ▶ Do it now and Plan it; Next goes to that window.
 */
import { useLayoutEffect, useRef } from "react";
import { fmtDur, fmtMin, type Glance } from "@north/domain";
import { usd } from "../fmt.ts";

const money = (minor: number) => usd(minor).replace(/\.00$/, "");
/** Slice 137: the tile is small, so from $100 up it shows whole dollars, never claiming more is left than there is (over rounds up, left rounds down). */
const tileMoney = (minor: number, up: boolean) => minor < 10000 ? money(minor) : money((up ? Math.ceil(minor / 100) : Math.floor(minor / 100)) * 100);

/**
 * Slice 137 (owner bug 2026-12-29: "$39.65 over" did not fit): the amount steps its size down until it fits the tile,
 * at any phone width, and comes back up when there is room.
 */
function useFit<T extends HTMLElement>(text: string) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = "";
      let size = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > el.clientWidth + 0.5 && size > 11) { size -= 1; el.style.fontSize = `${size}px`; }
    };
    fit();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(fit) : null;
    ro?.observe(el.parentElement ?? el);
    return () => ro?.disconnect();
  }, [text]);
  return ref;
}

function Ring({ pct, met }: { pct: number; met: boolean }) {
  const r = 12, c = 2 * Math.PI * r;
  return (
    <svg className="glance-ring" width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
      <circle cx="15" cy="15" r={r} fill="none" className="glance-ring-bg" strokeWidth="5" />
      {pct > 0 && <circle cx="15" cy="15" r={r} fill="none" className={met ? "glance-ring-fill met" : "glance-ring-fill"} strokeWidth="5" strokeLinecap="round"
        strokeDasharray={`${(c * pct).toFixed(1)} ${c.toFixed(1)}`} transform="rotate(-90 15 15)" />}
    </svg>
  );
}

/** Slice 131: on the day a card payment is planned, the Next tile shows it (amber) until it is paid. */
export function GlanceRow({ g, onDetails, onOne, onNext, pay, onPay }: { g: Glance; onDetails: () => void; onOne: () => void; onNext: (windowId: string | null) => void;
  pay?: { amountMinor: number; card: string }; onPay?: () => void }) {
  const t = g.time;
  const timeSmall = t.planned === 0 ? "nothing planned" : t.left === 0 ? `all ${fmtMin(t.planned)} done` : `of ${fmtMin(t.planned)} planned`;
  const m = g.money;
  // Slice 137: over the limit the tile is titled "Over limit" and shows only the amount, in red, so it fits.
  const moneyBig = m.state === "none" ? "—" : m.state === "over" ? tileMoney(m.over, true) : tileMoney(m.left, false);
  const moneySmall = m.state === "none" ? "Set a limit" : `of ${money(m.limit)} limit`;
  const moneyRef = useFit<HTMLElement>(moneyBig);
  const tone = m.state === "over" ? "over" : m.state === "warn" || m.state === "close" ? "warn" : m.state === "none" ? "" : "ok";
  const o = g.one;
  const allMet = !!o && o.met === o.goals;
  const n = g.next;
  const nextBig = "free" in n ? "Free" : n.start;
  const nextSmall = "free" in n ? (n.until ? `until ${n.until}` : "rest of today") : n.title;
  return (
    <div className="glance-row" role="group" aria-label="Today at a glance" data-testid="glance-row">
      <button type="button" className="glance-tile" data-testid="glance-time" onClick={onDetails}
        aria-label={`Planned time left: ${fmtMin(t.left)} ${timeSmall}. Open Today at a glance`}>
        <span className="glance-label">Plans left</span><b className="glance-big glance-time-big" data-testid="glance-time-big">{fmtDur(t.left)}</b>
        <span className="glance-small" data-testid="glance-time-small">{timeSmall}</span>
      </button>
      <button type="button" className={`glance-tile money-${tone}`} data-testid="glance-money" onClick={onDetails}
        aria-label={m.state === "over" ? `Over the daily limit by ${money(m.over)} of ${money(m.limit)}. Open Today at a glance` : `Money left: ${moneyBig === "—" ? "no daily limit" : moneyBig} ${moneySmall}. Open Today at a glance`}>
        <span className="glance-label">{m.state === "over" ? "Over limit" : "Money left"}</span><b ref={moneyRef} className="glance-big" data-testid="glance-money-big">{moneyBig}</b>
        <span className="glance-small" data-testid="glance-money-small">{moneySmall}</span>
      </button>
      <button type="button" className="glance-tile" data-testid="glance-one" onClick={onOne}
        aria-label={o ? `1% today: ${o.met} of ${o.goals} goals met${allMet ? "" : `, ${fmtMin(o.toGo)} to go`}. Open your goals` : "1% today: no goals yet. Add a goal"}>
        <span className="glance-label">1% today</span>
        {o ? <><span className="glance-ring-row"><Ring pct={o.pct} met={allMet} /><b className="glance-big glance-one-big" data-testid="glance-one-big">{o.met}/{o.goals}</b></span>
          <span className={`glance-small${allMet ? " met" : ""}`} data-testid="glance-one-small">{allMet ? "met ✓" : `${fmtMin(o.toGo)} to go`}</span></>
          : <><b className="glance-big" data-testid="glance-one-big">—</b><span className="glance-small" data-testid="glance-one-small">Add a goal</span></>}
      </button>
      {pay ? <button type="button" className="glance-tile pay" data-testid="glance-next" onClick={onPay}
        aria-label={`Next: card payment ${money(pay.amountMinor)} to ${pay.card}`}>
        <span className="glance-label">Next · pay</span><b className="glance-big" data-testid="glance-next-big">{money(pay.amountMinor)}</b>
        <span className="glance-small glance-next-small" data-testid="glance-next-small">→ {pay.card}</span>
      </button> : <button type="button" className="glance-tile" data-testid="glance-next" onClick={() => onNext("free" in n ? null : n.windowId)}
        aria-label={"free" in n ? `Next: free ${nextSmall}` : `Next: ${n.title} at ${n.start}`}>
        <span className="glance-label">Next</span><b className="glance-big" data-testid="glance-next-big">{nextBig}</b>
        <span className="glance-small glance-next-small" data-testid="glance-next-small">{nextSmall}</span>
      </button>}
    </div>
  );
}
