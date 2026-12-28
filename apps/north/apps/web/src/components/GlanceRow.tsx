/**
 * Slice 125 (PBI 6, owner-approved design A, 2026-12-28): the glance row at the top of Today. One row of 4 tiles:
 * Time left · Money left · 1% today · Next. Time left and Money left open Today at a glance; 1% today opens each
 * goal with ▶ Do it now and Plan it; Next goes to that window.
 */
import { fmtMin, type Glance } from "@north/domain";
import { usd } from "../fmt.ts";

const money = (minor: number) => usd(minor).replace(/\.00$/, "");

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
  const moneyBig = m.state === "none" ? "—" : m.state === "over" ? `${money(m.over)} over` : money(m.left);
  const moneySmall = m.state === "none" ? "Set a limit" : `of ${money(m.limit)} limit`;
  const tone = m.state === "over" ? "over" : m.state === "warn" || m.state === "close" ? "warn" : m.state === "none" ? "" : "ok";
  const o = g.one;
  const allMet = !!o && o.met === o.goals;
  const n = g.next;
  const nextBig = "free" in n ? "Free" : n.start;
  const nextSmall = "free" in n ? (n.until ? `until ${n.until}` : "rest of today") : n.title;
  return (
    <div className="glance-row" role="group" aria-label="Today at a glance" data-testid="glance-row">
      <button type="button" className="glance-tile" data-testid="glance-time" onClick={onDetails}
        aria-label={`Time left: ${fmtMin(t.left)} ${timeSmall}. Open Today at a glance`}>
        <span className="glance-label">Time left</span><b className="glance-big glance-time-big" data-testid="glance-time-big">{fmtMin(t.left)}</b>
        <span className="glance-small" data-testid="glance-time-small">{timeSmall}</span>
      </button>
      <button type="button" className={`glance-tile money-${tone}`} data-testid="glance-money" onClick={onDetails}
        aria-label={`Money left: ${moneyBig === "—" ? "no daily limit" : moneyBig} ${moneySmall}. Open Today at a glance`}>
        <span className="glance-label">Money left</span><b className="glance-big" data-testid="glance-money-big">{moneyBig}</b>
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
