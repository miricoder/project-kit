import { useEffect, useState } from "react";
import { dueReminders, upcomingReminders, localStamp, withStatus, carryOver, snooze, addDays, followUpLine } from "@north/domain";
import type { Workspace } from "@north/test-fixtures";
import { useStore } from "../store.tsx";
import { notificationsSupported } from "../reminders.ts";

/** Today's view of Plan reminders: what is due now and what comes up in the next 24 hours. */
export function PlanReminders({ ws, today, openPlan }: { ws: Workspace; today: string; openPlan: () => void }) {
  const { dispatch } = useStore();
  const [stamp, setStamp] = useState(() => localStamp(new Date()));
  useEffect(() => { const t = setInterval(() => setStamp(localStamp(new Date())), 20_000); return () => clearInterval(t); }, []);
  const [perm, setPerm] = useState(() => (notificationsSupported() ? Notification.permission : "unsupported"));
  const items = ws.planItems ?? [];
  const due = dueReminders(items, stamp);
  const soon = upcomingReminders(items, new Date().toISOString(), 24);
  const markDone = (id: string) => dispatch({ type: "patch", patch: { planItems: items.map((i) => (i.id === id ? withStatus(i, "done", localStamp(new Date())) : i)) } });
  const when = (s: string) => s.replace("T", " ");
  // Snooze (slice 42): an hour from now, or tomorrow at 09:00.
  const later = (id: string, until: string) => dispatch({ type: "patch", patch: { planItems: snooze(items, id, until) } });
  const inHour = () => localStamp(new Date(Date.now() + 3_600_000));
  const carry = carryOver(items, today);

  return (
    <section className="card" aria-labelledby="plan-rem-h" data-testid="plan-reminders">
      <div className="controls" style={{ justifyContent: "space-between" }}>
        <h2 id="plan-rem-h">Plan reminders</h2>
        <div className="controls">
          {perm === "default" && <button className="btn" type="button" onClick={async () => setPerm(await Notification.requestPermission())}>Turn on notifications</button>}
          <button className="btn" type="button" onClick={openPlan}>Open Plan</button>
        </div>
      </div>
      {carry.length > 0 && <p data-testid="plan-carry-today"><strong>{carry.length} unfinished plan{carry.length === 1 ? "" : "s"}</strong> from earlier days need a new day.{" "}
        <button className="btn primary" type="button" onClick={openPlan}>Decide in Plan</button></p>}
      {due.length === 0 && soon.length === 0 && <p className="muted">No reminders due. Give any card in Plan a “Remind me at” time.</p>}
      <ul className="plan-rem">
        {due.map((i) => (
          <li key={i.id} data-testid="plan-reminder-due"><span className="badge committed">Due {when(i.remindAt!)}</span> <strong>{i.text}</strong>
            {followUpLine(i) && <span className="small muted"> · {followUpLine(i)}</span>}
            <span className="controls">
              <button className="btn" type="button" onClick={() => markDone(i.id)} aria-label={`Mark ${i.text} done`}>Done</button>
              <button className="btn ghost" type="button" onClick={() => later(i.id, inHour())} aria-label={`Snooze ${i.text} for an hour`}>1 h</button>
              <button className="btn ghost" type="button" onClick={() => later(i.id, `${addDays(today, 1)}T09:00`)} aria-label={`Snooze ${i.text} until tomorrow 09:00`}>Tomorrow</button>
            </span></li>))}
        {soon.map((i) => (
          <li key={i.id}><span className="badge estimate">{when(i.remindAt!)}</span> {i.text}</li>))}
      </ul>
      {perm !== "granted" && due.length + soon.length > 0 && <p className="small muted">Reminders show here. To get them as notifications, turn them on in Goals or Workspace → Notifications.</p>}
    </section>
  );
}
