import { useState } from "react";
import { ALERT_PRESETS, MAX_ALERTS, MAX_ALERT_MIN, UNIT_MIN, alertLabel, alertsCalendar, cleanAlerts, nudges, type AlertTarget, type AlertUnit } from "@north/domain";
import { localStamp } from "@north/domain";

const appUrl = () => (typeof location === "undefined" ? "" : `${location.origin}${location.pathname}`);
const when = (stamp: string) => new Date(`${stamp}:00`).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * Pick how many reminders a deadline gets and when (slice 30): preset chips that toggle, and a
 * custom "N minutes/hours/days/weeks before". Shows exactly when each one will fire.
 */
export function AlertPicker({ value, onChange, target, label = "Remind me", testid }: {
  value: number[]; onChange: (v: number[]) => void; target: AlertTarget | null; label?: string; testid?: string;
}) {
  const [n, setN] = useState(""), [unit, setUnit] = useState<AlertUnit>("days");
  const toggle = (m: number) => onChange(cleanAlerts(value.includes(m) ? value.filter((x) => x !== m) : [...value, m]));
  const custom = Math.round(Number(n) * UNIT_MIN[unit]);
  const customOk = Number(n) > 0 && custom <= MAX_ALERT_MIN && !value.includes(custom) && value.length < MAX_ALERTS;
  const now = localStamp(new Date());
  const list = target ? nudges({ ...target, alerts: cleanAlerts(value) }) : [];
  return (
    <fieldset className="alert-picker" data-testid={testid}>
      <legend className="small muted">{label} · {value.length ? `${value.length} reminder${value.length === 1 ? "" : "s"}` : "none"}</legend>
      <div className="controls">
        {ALERT_PRESETS.map((p) => (
          <button key={p.min} type="button" className={`chip${value.includes(p.min) ? " on" : ""}`} aria-pressed={value.includes(p.min)} onClick={() => toggle(p.min)}>{p.label}</button>))}
        {value.filter((m) => !ALERT_PRESETS.some((p) => p.min === m)).map((m) => (
          <button key={m} type="button" className="chip on" aria-pressed onClick={() => toggle(m)} aria-label={`Remove ${alertLabel(m)}`}>{alertLabel(m)} ×</button>))}
      </div>
      <div className="controls alert-custom">
        <input aria-label="Custom reminder amount" inputMode="numeric" value={n} onChange={(e) => setN(e.target.value.replace(/[^\d]/g, ""))} placeholder="e.g. 10" />
        <select aria-label="Custom reminder unit" value={unit} onChange={(e) => setUnit(e.target.value as AlertUnit)}>
          {(Object.keys(UNIT_MIN) as AlertUnit[]).map((u) => <option key={u} value={u}>{u} before</option>)}
        </select>
        <button type="button" className="btn" disabled={!customOk} onClick={() => { onChange(cleanAlerts([...value, custom])); setN(""); }}>Add reminder</button>
      </div>
      {target ? (
        <ul className="alert-preview small" data-testid={testid ? `${testid}-preview` : undefined}>
          {list.map((x) => (
            <li key={x.key} className={x.at <= now ? "muted past" : ""}>
              <span className="alert-when">{when(x.at)}</span> <span className="nudge-title">{x.title}</span>{x.at <= now ? " · already passed" : ""}
            </li>))}
        </ul>) : <p className="small muted">Give it a day (or a date) to schedule reminders.</p>}
    </fieldset>
  );
}

/** Hand a calendar file to the share sheet (choose Calendar), or download it. Returns a message to show, if any. */
export async function shareCalendar(targets: AlertTarget[], fileName: string): Promise<string | null> {
  const ics = alertsCalendar(targets, localStamp(new Date()), new Date().toISOString(), appUrl());
  if (!ics) return "Nothing left to remind you about: every reminder time has passed.";
  const name = `${fileName.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "north"}.ics`;
  const file = new File([ics], name, { type: "text/calendar" });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return null; }
  } catch (e) { if ((e as Error)?.name === "AbortError") return null; }
  const url = URL.createObjectURL(file); const a = document.createElement("a");
  a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "Calendar file created. Open it and tap Add All: each reminder arrives as its own NORTH alert, even when NORTH is closed.";
}

/** Count of reminders still ahead across targets. */
export function aheadCount(targets: AlertTarget[]): number {
  const now = localStamp(new Date());
  return targets.flatMap(nudges).filter((x) => x.at > now).length;
}

type Perm = NotificationPermission | "unsupported";
const readPerm = (): Perm => (typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported");
const iPhone = () => typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);

/**
 * One clear place to turn notifications on (owner feedback: the button was buried and only
 * appeared in the Home Screen app). Shows the state and the exact next step, and sends a test.
 */
export function NotificationsCard({ compact = false }: { compact?: boolean }) {
  const [perm, setPerm] = useState<Perm>(readPerm);
  const [sent, setSent] = useState(false);
  const standalone = typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
  let state: string, help: React.ReactNode = null, action: React.ReactNode = null;
  if (perm === "granted") {
    state = "On";
    help = "NORTH notifies each reminder while it is open. With NORTH closed, use Add to Calendar on a goal or plan.";
    action = <button type="button" className="btn" onClick={async () => {
      const { notify } = await import("../reminders.ts");
      await notify("⚑ NORTH test · in 1 week", "Decided · $1,540 · Sample City\nLock in the details now and arrive ready.", "north-test", "#/goals"); setSent(true);
    }}>Send a test notification</button>;
  } else if (perm === "default") {
    state = "Off";
    help = "Allow NORTH to notify you about your reminders.";
    action = <button type="button" className="btn primary" onClick={async () => setPerm(await Notification.requestPermission())}>Turn on notifications</button>;
  } else if (perm === "denied") {
    state = "Blocked";
    help = iPhone() ? "You chose Don't Allow earlier. On your iPhone open Settings → Notifications → NORTH → turn on Allow Notifications, then come back." : "Notifications are blocked for this site. Allow them in your browser's site settings, then reload.";
  } else {
    state = "Not available here";
    help = iPhone() && !standalone
      ? <>On iPhone, notifications only work in NORTH opened from its <strong>Home Screen icon</strong>, not in Safari. In Safari tap Share → Add to Home Screen, then open NORTH from that icon and come back here.</>
      : "This browser does not support notifications for web apps (iPhone needs iOS 16.4 or later).";
  }
  return (
    <section className={`card notify-card${compact ? " compact" : ""}`} aria-labelledby="notify-h" data-testid="notify-card">
      <div className="controls" style={{ justifyContent: "space-between" }}>
        <h2 id="notify-h" style={{ margin: 0 }}>Notifications</h2>
        <span className={`badge ${perm === "granted" ? "st-ok" : "st-warning"}`} data-testid="notify-state">{state}</span>
      </div>
      <p className="small" style={{ margin: "6px 0" }}>{help}</p>
      {action}
      {sent && <p className="small muted" role="status">Test sent. If nothing appeared, check iPhone Settings → Notifications → NORTH.</p>}
    </section>
  );
}
