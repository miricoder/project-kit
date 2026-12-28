/**
 * Slice 121 (PBI 35, owner-approved design 2026-12-27): the Goals tab.
 *
 * Every goal as a card: a ring for how far it is, its target, its status by the 1% rule, the last time it
 * was worked on (done plans linked to it, from Today and Plan) and the last 14 days. Goals with no plan in a
 * window yet are listed apart; finished and closed goals are under Done. Adding and editing reuse the 1%
 * rule's sheets (slice 92), so nothing about how goals are stored changes.
 */
import { useState } from "react";
import { pageScroller } from "../shell.ts";
import { useStore } from "../store.tsx";
import type { Workspace } from "@north/test-fixtures";
import {
  addDays, applyTarget, dailyGoal, dayText, dayWord, defaultRoutine, goalNowMinutes, localStamp, planGoalNext, undoGoalPlan, effortText, goalList, goalPace, goalsWeek, isEffort, type GoalCard, type GoalGroup,
} from "@north/domain";
import { AddEffort, ClaudeTarget, useEffortSave } from "../components/OnePercent.tsx";
import { GoalPage, goalTargetText } from "./GoalPage.tsx";

const uid = () => crypto.randomUUID();
const nowISO = () => new Date().toISOString();
const STATUS: Record<string, { label: string; tone: string }> = {
  "no-target": { label: "No target yet", tone: "muted" }, done: { label: "Done", tone: "pos" }, closed: { label: "Closed", tone: "muted" },
  overdue: { label: "Past the deadline", tone: "neg" }, behind: { label: "Behind", tone: "warn" }, "on-pace": { label: "On pace", tone: "pos" }, ahead: { label: "Ahead", tone: "pos" },
};

function Ring({ pct }: { pct: number }) {
  const r = 22, c = 2 * Math.PI * r, p = Math.max(0, Math.min(1, pct));
  return (
    <svg className="gring" data-testid="goal-ring" viewBox="0 0 52 52" width="52" height="52" aria-hidden="true">
      <circle cx="26" cy="26" r={r} className="gring-bg" />
      <circle cx="26" cy="26" r={r} className="gring-fg" strokeDasharray={`${c * p} ${c}`} transform="rotate(-90 26 26)" />
      <text x="26" y="30" textAnchor="middle">{p > 0 && p < 0.1 ? (Math.round(p * 1000) / 10).toString() : Math.round(p * 100)}%</text>
    </svg>
  );
}

/** "120 h by Sun 27 Jun 2027", "120 h", "By Sat 1 May 2027 · no target yet". */
export const targetLine = goalTargetText;
/** "Today 11:09–11:40 in 230 · +31 min". */
export function lastLine(c: GoalCard, today: string): string | null {
  const s = c.sessions[0];
  if (!s) return null;
  return `${dayWord(s.day, today)}${s.from ? ` ${s.from}–${s.to}` : ""}${s.windowTitle ? ` in ${s.windowTitle}` : ""} · +${effortText(s.min)}`;
}

function Card({ c, today, onOpen }: { c: GoalCard; today: string; onOpen: () => void }) {
  const r = c.report, st = STATUS[r.status]!, last = lastLine(c, today), daily = dailyGoal(c.goal.effort), p = goalPace(c, today);
  const max = Math.max(1, ...c.days14);
  return (
    <li className="gcard" data-testid="goal-card" data-name={c.goal.name}>
      <button type="button" className="gcard-btn" onClick={onOpen} aria-label={`Open ${c.goal.name}`}>
        <Ring pct={r.pct ?? 0} />
        <span className="gcard-main">
          <span className="gcard-top"><strong>{c.goal.name}</strong><span className={`effort-chip ${st.tone}`} data-testid="goal-status">{st.label}</span></span>
          <span className="small muted" data-testid="goal-target">{targetLine(c)}</span>
          {r.total ? <span className="small" data-testid="goal-progress">{daily && p.daysMet !== null ? `${p.daysMet} of ${p.spanDays} days` : `${effortText(r.doneMin)} of ${effortText(r.total)}`}{r.streak > 1 ? ` · ${r.streak}-day streak` : ""}</span> : null}
          {last && <span className="small muted" data-testid="goal-last">{last}</span>}
          {r.streak > 0 && r.pauses[0] && r.pauses[0] >= addDays(today, -13) ? <span className="small muted" data-testid="goal-pause">{dayText(r.pauses[0], today)} was your pause day</span> : null}
          {r.floor && r.day.min > 0 ? <span className="small gcard-today" data-testid="goal-today">{Math.round((r.day.min / r.floor) * 100)}% of {daily ? "today’s minutes" : "today’s 1%"}</span> : null}
          <span className="gbars" aria-label="Last 14 days" data-testid="goal-bars">{c.days14.map((m, k) => (
            <span key={k} className={`gbar${m > 0 ? " on" : ""}${r.floor && m >= r.floor - 1e-9 ? " met" : ""}${r.streak > 0 && r.pauses.includes(addDays(today, k - 13)) ? " pause" : ""}`} data-min={m} style={{ height: `${m > 0 ? Math.max(18, Math.round((m / max) * 100)) : 8}%` }} />))}</span>
        </span>
      </button>
    </li>
  );
}

function NoWindow({ c, onOpen, onPlan }: { c: GoalCard; onOpen: () => void; onPlan: () => void }) {
  const acts = c.actions.all ? `${c.actions.all} action item${c.actions.all === 1 ? "" : "s"} · ` : "";
  return (
    <li className="gnowin" data-testid="goal-nowindow" data-name={c.goal.name}>
      <button type="button" className="gnowin-name" onClick={onOpen}><strong>{c.goal.name}</strong><span className="small muted">{acts}{targetLine(c)}</span></button>
      {c.report.total ? <button type="button" className="btn" onClick={onPlan}>Plan it</button> : <button type="button" className="btn" onClick={onOpen}>Set target</button>}
    </li>
  );
}

export function GoalsTab({ ws, today, onToday }: { ws: Workspace; today: string; onToday?: () => void }) {
  const save = useEffortSave(ws);
  const all = (ws.goals ?? []).filter(isEffort);
  const items = ws.planItems ?? [], windows = ws.windows ?? [];
  const cards = goalList(all, items, windows, today);
  const week = goalsWeek(cards, items, today);
  const [only, setOnly] = useState<GoalGroup | null>(null);
  const [adding, setAdding] = useState(false);
  const [open, setOpenId] = useState<string | null>(null);
  const setOpen = (id: string | null) => { setOpenId(id); requestAnimationFrame(() => pageScroller().scrollTo?.({ top: 0 })); };
  const [asking, setAsking] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const put = (g: (typeof all)[number], extra?: typeof items) => save(all.map((x) => (x.id === g.id ? g : x)), extra ? [...items, ...extra] : undefined);
  // Slice 124: Plan it puts the goal's minutes in the next free slot, as on Today, with an undo.
  const { dispatch } = useStore();
  const [undo, setUndo] = useState<{ planId: string; windowId: string | null; name: string } | null>(null);
  const planIt = (g: (typeof all)[number], min: number) => {
    const r = planGoalNext(g, windows, items, ws.routines?.[0] ?? defaultRoutine(), localStamp(new Date()), min, uid, nowISO());
    if (!r) { setUndo(null); setMsg(`No free slot of ${effortText(min)} is left today or tomorrow. Add a window in Today.`); return; }
    dispatch({ type: "patch", patch: { windows: r.windows, planItems: r.items } });
    setUndo({ planId: r.planId, windowId: r.slot.windowId ? null : r.windowId, name: g.name }); setMsg(r.message);
  };
  const by = (g: GoalGroup) => cards.filter((c) => c.group === g);
  const active = by("active"), nowin = by("nowindow"), done = by("done");
  const show = (g: GoalGroup) => only === null ? g !== "done" : only === g;
  const opened = open ? cards.find((c) => c.goal.id === open) : undefined, asked = asking ? all.find((g) => g.id === asking) : undefined;
  const chip = (g: GoalGroup, label: string, n: number) => (
    <button type="button" className="chip chip-btn" aria-pressed={only === g} data-testid={`goals-filter-${g}`} onClick={() => setOnly(only === g ? null : g)}>{label} <b>{n}</b></button>);
  return (
    <div className={`goalstab-wrap${opened ? " has-open" : ""}`} data-testid="view-mygoals">
    <div className="grid goalstab">
      <div className="goalstab-head">
        <span className="small muted">Whatever you do in Today counts here.</span>
        <button type="button" className="btn primary" data-testid="goal-add" onClick={() => setAdding(true)}>+ Goal</button>
      </div>
      {cards.length > 0 && <div className="gtiles" data-testid="goals-week">
        <div className="gtile"><b data-testid="goals-week-min">{effortText(week.weekMin)}</b><span className="small muted">worked toward goals this week</span></div>
        <div className="gtile"><b data-testid="goals-days-met">{week.withTarget ? `${week.daysMet} of 7` : "—"}</b><span className="small muted">days you met your 1%</span></div>
        <div className="gtile"><b data-testid="goals-on-pace">{week.withTarget ? `${week.onPace} of ${week.withTarget}` : "—"}</b><span className="small muted">goals on pace</span></div>
      </div>}
      {msg && <p className="small" role="status" data-testid="goals-msg">{msg}{undo && items.some((i) => i.id === undo.planId) && <> <button type="button" className="btn ghost" data-testid="goals-undo" onClick={() => {
        { const u = undoGoalPlan(windows, items, undo.planId, undo.windowId); dispatch({ type: "patch", patch: { windows: u.windows, planItems: u.items } }); } setMsg(`${undo.name} is not planned: your day is back as it was.`); setUndo(null); }}>Undo</button></>}</p>}
      {cards.length === 0 ? <p className="muted" data-testid="goals-empty">No goals yet. Add one, such as finishing a course by June. Whatever you do for it in Today and Plan counts here.</p> : <>
        <div className="plan-focus" role="group" aria-label="Show">{chip("active", "Active", active.length)}{chip("nowindow", "No window yet", nowin.length)}{chip("done", "Done", done.length)}</div>
        {show("active") && active.length > 0 && <ul className="glist" aria-label="Active goals">{active.map((c) => <Card key={c.goal.id} c={c} today={today} onOpen={() => setOpen(c.goal.id)} />)}</ul>}
        {show("nowindow") && nowin.length > 0 && <section aria-labelledby="gnw-h" data-testid="goals-nowindow">
          <h3 id="gnw-h" className="gsub">No window yet <span className="small muted">they come up when you plan a window</span></h3>
          <ul className="glist">{nowin.map((c) => <NoWindow key={c.goal.id} c={c} onOpen={() => setOpen(c.goal.id)} onPlan={() => planIt(c.goal, goalNowMinutes(c.report))} />)}</ul>
        </section>}
        {show("done") && done.length > 0 && <section aria-labelledby="gdone-h" data-testid="goals-done">
          <h3 id="gdone-h" className="gsub">Done</h3>
          <ul className="glist">{done.map((c) => <Card key={c.goal.id} c={c} today={today} onOpen={() => setOpen(c.goal.id)} />)}</ul>
        </section>}
        {only !== null && by(only).length === 0 && <p className="small muted">None here.</p>}
      </>}
      {adding && <AddEffort kind="goal" today={today} onClose={() => setAdding(false)} onAdd={(g) => { save([...all, g]); setAdding(false); setMsg(`${g.name} added.${g.effort!.totalMin ? "" : " Set a target to see your 1%."}`); }} />}
      {asked && <ClaudeTarget goal={asked} items={items} today={today} onClose={() => setAsking(null)}
        onApprove={(r) => { const a = applyTarget(asked, r, today, uid, nowISO()); put(a.goal, a.plans); setAsking(null); setMsg(`Target set: ${effortText(r.totalMin)}.`); }} />}
    </div>
    {opened && <GoalPage key={opened.goal.id} c={opened} items={items} today={today} onBack={() => setOpen(null)} onSave={(g) => put(g)} onAsk={() => setAsking(opened.goal.id)} />}
    </div>
  );
}
