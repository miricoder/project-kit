/**
 * Slice 128 (PBI 40.5, owner-approved 2026-12-28): "Still there?" on Today, 1 month, 1 week and 2 days before a
 * Schengen stay ends. Leaving as planned answers the reminder; Staying longer offers +2 days, +1 week, +1 month or a
 * date, checks the new last day against the 90/180 rule, and moves the stay's end so every count follows it.
 */
import { LONGER_CHOICES, checkLonger, extendStay, replyAfterMove, replyId, stayAsk, type Presence, type StayReply } from "@north/domain";
import type { Workspace } from "@north/test-fixtures";
import { useState } from "react";
import { useStore } from "../store.tsx";
import { prettyDate } from "../time.ts";
import { stayPlace } from "./SchengenCard.tsx";

type Done = { text: string; undo: Partial<Workspace> };

export function StayAsk({ ws, presence, today }: { ws: Workspace; presence: readonly Presence[]; today: string }) {
  const { dispatch } = useStore();
  const [longer, setLonger] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const replies = ws.stayReplies ?? [];
  const ask = stayAsk(presence, today, replies);
  if (done) {
    return (
      <div className="stay-done" role="status" data-testid="stay-done">
        <span>{done.text}</span>
        <button type="button" className="btn ghost" onClick={() => { dispatch({ type: "patch", patch: done.undo }); setDone(null); }}>Undo</button>
      </div>
    );
  }
  if (!ask) return null;
  const src = presence.find((p) => p.zone === "schengen" && p.from <= ask.until && p.to === ask.until)?.source;
  const place = stayPlace(ws, src, ask.until);
  const when = ask.daysLeft === 0 ? "today" : ask.daysLeft === 1 ? "tomorrow" : `in ${ask.daysLeft} days`;
  const check = pick && pick > ask.until ? checkLonger(presence, ask.since, pick) : null;
  const now = () => new Date().toISOString();

  const leaving = () => {
    const reply: StayReply = { id: replyId(ask.until, ask.mark), end: ask.until, mark: ask.mark, answer: "leaving", at: now() };
    dispatch({ type: "patch", patch: { stayReplies: [...replies, reply] } });
    setDone({ text: `Leaving as planned on ${prettyDate(ask.until)}.`, undo: { stayReplies: replies } });
  };
  const stayTo = (end: string) => {
    const before = { trips: ws.trips, windows: ws.windows ?? [], presence: ws.presence, stayReplies: replies };
    const r = extendStay({ trips: ws.trips, windows: ws.windows ?? [], presence: ws.presence }, ask.since, ask.until, end);
    const reply = replyAfterMove(today, end, now());
    dispatch({ type: "patch", patch: { trips: r.trips, windows: r.windows, presence: r.presence, stayReplies: reply ? [...replies.filter((x) => x.id !== reply.id), reply] : replies } });
    setDone({ text: `Your last day in is now ${prettyDate(end)}.`, undo: before });
    setLonger(false); setPick(null);
  };

  return (
    <section className="card stay-ask" aria-labelledby="stay-ask-h" data-testid="stay-ask">
      <h3 id="stay-ask-h">Still there?</h3>
      <p className="small" data-testid="stay-when">Your Schengen stay{place ? ` in ${place}` : ""} ends {prettyDate(ask.until)} · {when}.</p>
      {!longer && (
        <div className="row stay-btns">
          <button type="button" className="btn" onClick={leaving}>Leaving as planned</button>
          <button type="button" className="btn primary" onClick={() => setLonger(true)}>Staying longer</button>
        </div>
      )}
      {longer && (
        <div className="stay-longer">
          <div className="row stay-choices" role="group" aria-label="Stay until">
            {LONGER_CHOICES.map((c) => {
              const to = c.to(ask.until);
              return <button key={c.id} type="button" className={pick === to ? "chip on" : "chip"} aria-pressed={pick === to} onClick={() => setPick(to)}>{c.label}</button>;
            })}
            <label className="stay-date">Pick a date
              <input type="date" min={ask.until} value={pick ?? ""} onChange={(e) => setPick(e.target.value || null)} />
            </label>
          </div>
          {check && (
            <p className={check.ok ? "stay-check ok" : "stay-check over"} data-testid="stay-check">
              {check.ok
                ? `✓ Allowed · Day ${check.dayOn} of 90 on ${prettyDate(pick!)}`
                : `Over 90 from ${prettyDate(check.overOn!)} · the last day you can stay is ${check.latestExit ? prettyDate(check.latestExit) : prettyDate(ask.until)}.`}
            </p>
          )}
          <div className="row stay-btns">
            <button type="button" className="btn ghost" onClick={() => { setLonger(false); setPick(null); }}>Cancel</button>
            {check?.ok && <button type="button" className="btn primary" onClick={() => stayTo(pick!)}>Stay to {prettyDate(pick!)}</button>}
            {check && !check.ok && check.latestExit && check.latestExit > ask.until && (
              <button type="button" className="btn primary" onClick={() => stayTo(check.latestExit!)}>Stay to {prettyDate(check.latestExit)}</button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
