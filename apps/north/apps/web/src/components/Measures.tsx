/**
 * Slice 79: Velocity and Time as currency, each with its number right now. Shown on a window's Velocity tab and on
 * Timeline.
 * Slice 89 (owner bug): it was a 💡 box of help text, open by default, squeezed into two narrow columns on a phone.
 * Now each measure is one compact row (name, ⓘ, what it covers, its number); what it counts and the question it
 * answers open from the ⓘ marker like every other hint (slice 82). Rows stack on a phone, side by side when wide.
 */
import { Tip } from "./Tip.tsx";

export function Measures({ here, velocity, currency, velocityScope, currencyScope }: {
  here: "velocity" | "currency"; velocity: string; currency: string; velocityScope: string; currencyScope: string;
}) {
  return (
    <section className="measures" data-testid="measures" aria-label="Velocity and time as currency">
      <div className={`measure${here === "velocity" ? " here" : ""}`} data-testid="measure-velocity">
        <div className="measure-top">
          <b>⚡ Velocity</b>
          <Tip id="measure-velocity"><b>Velocity</b> counts tasks (each counts 1) and money: what you planned against what is done, day by day. It answers: am I on track for this trip or event? Open a trip or event window for its Velocity tab.</Tip>
          <span className="small muted measure-scope">{velocityScope}</span>
        </div>
        <strong className="measure-now" data-testid="measure-velocity-now">{velocity}</strong>
      </div>
      <div className={`measure${here === "currency" ? " here" : ""}`} data-testid="measure-currency">
        <div className="measure-top">
          <b>⏱ Time as currency</b>
          <Tip id="measure-currency"><b>Time as currency</b> counts planned minutes: finish a 2-hour plan and you earn 2 hours. It answers: am I using my time well? Timeline shows it for all windows.</Tip>
          <span className="small muted measure-scope">{currencyScope}</span>
        </div>
        <strong className="measure-now" data-testid="measure-currency-now">{currency}</strong>
      </div>
    </section>
  );
}
