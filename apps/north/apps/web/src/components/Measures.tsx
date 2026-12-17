/**
 * Slice 79: Velocity and Time as currency side by side, each with what it counts, the question it answers and
 * its number right now. Shown on a window's Velocity tab and on Timeline, open by default; the heading folds it
 * (remembered on this device).
 */
import { useState } from "react";

const KEY = "north.measures.folded";
const folded = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };

export function Measures({ here, velocity, currency, velocityScope, currencyScope }: {
  here: "velocity" | "currency"; velocity: string; currency: string; velocityScope: string; currencyScope: string;
}) {
  const [open, setOpen] = useState(() => !folded());
  const toggle = () => { const next = !open; setOpen(next); try { localStorage.setItem(KEY, next ? "0" : "1"); } catch { /* this visit only */ } };
  return (
    <section className="measures" data-testid="measures" aria-label="Velocity and time as currency">
      <button type="button" className="measures-head" data-testid="measures-toggle" aria-expanded={open} onClick={toggle}>
        <span>💡 Velocity vs time as currency</span><span aria-hidden="true">{open ? "▴" : "▾"}</span>
      </button>
      {open && <div className="measures-grid">
        <div className={`measure${here === "velocity" ? " here" : ""}`} data-testid="measure-velocity">
          <b>⚡ Velocity</b>
          <span className="small muted">{velocityScope}</span>
          <span className="small">Tasks (each counts 1) and money: plan against done, day by day.</span>
          <span className="small muted">Am I on track for this trip or event?</span>
          <strong className="measure-now" data-testid="measure-velocity-now">{velocity}</strong>
        </div>
        <div className={`measure${here === "currency" ? " here" : ""}`} data-testid="measure-currency">
          <b>⏱ Time as currency</b>
          <span className="small muted">{currencyScope}</span>
          <span className="small">Planned minutes: finish a 2-hour plan and you earn 2 hours.</span>
          <span className="small muted">Am I using my time well?</span>
          <strong className="measure-now" data-testid="measure-currency-now">{currency}</strong>
        </div>
      </div>}
    </section>
  );
}
