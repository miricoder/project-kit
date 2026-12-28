/**
 * Slice 92 (Task 4): goals and habits with the 1% rule, and the strip that keeps them in Plan mode.
 *
 * Goals (and short-term labels) have a target effort, set by hand or pasted from Claude. Only finished
 * plans count. A day is met at 1% of the target; pace needed is shown beside it. Nothing is sent to
 * Claude: NORTH writes the message, the owner copies it and pastes the reply back.
 */
import { useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import {
  addDays, applyTarget, closeGoal, goalNowMinutes, leftToday, effortReport, effortText, extendGoal, habitWeeks, isEffort, moneyGoals, newEffortGoal, parseTarget, pctText,
  promoteLabel, targetMessage, todayGoals, type EffortReport, type Goal, type PlanItem, type TargetReply,
} from "@north/domain";
import { useStore } from "../store.tsx";
import { Modal } from "./ui.tsx";
import { useLayout } from "../layout.ts";
import { prettyDate } from "../time.ts";

const uid = () => crypto.randomUUID();
const nowISO = () => new Date().toISOString();
type Period = "day" | "week" | "month" | "year";
const PERIODS: Array<{ id: Period; label: string }> = [{ id: "day", label: "Day" }, { id: "week", label: "Week" }, { id: "month", label: "Month" }, { id: "year", label: "Year" }];
const STATUS: Record<EffortReport["status"], { label: string; tone: string }> = {
  "no-target": { label: "No target yet", tone: "muted" }, done: { label: "Done", tone: "pos" }, closed: { label: "Closed", tone: "muted" },
  overdue: { label: "Past the deadline", tone: "neg" }, behind: { label: "Behind", tone: "warn" }, "on-pace": { label: "On pace", tone: "pos" }, ahead: { label: "Ahead", tone: "pos" },
};

/** Save the effort goals back, keeping the money goals as they are. */
export function useEffortSave(ws: Workspace) {
  const { dispatch } = useStore();
  return (goals: Goal[], items?: PlanItem[]) => dispatch({ type: "patch", patch: { goals: [...moneyGoals(ws.goals ?? []), ...goals], ...(items ? { planItems: items } : {}) } });
}

function periodLine(r: EffortReport, p: Period): string {
  if (!r.total) return "Set a target to see your 1%.";
  const line = p === "day" ? r.day : p === "week" ? r.week : p === "month" ? r.month : null;
  if (!line) return `This year ${effortText(r.year.min)} · ${pctText(r.year.pct)} of the goal`;
  const what = p === "day" ? "Today" : p === "week" ? "Last 7 days" : "Last 30 days";
  const share = p === "day" ? "1%" : p === "week" ? "7%" : "30%";
  return `${what} ${effortText(line.min)} of ${effortText(line.target!)} (${share}) · ${line.met ? "met ✓" : "not met yet"}`;
}

export function EffortGoals({ ws, today }: { ws: Workspace; today: string }) {
  const save = useEffortSave(ws);
  const all = (ws.goals ?? []).filter(isEffort);
  const items = ws.planItems ?? [];
  const [period, setPeriod] = useState<Period>("day");
  const [adding, setAdding] = useState<null | "goal" | "label">(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const put = (g: Goal, extra?: PlanItem[]) => save(all.map((x) => (x.id === g.id ? g : x)), extra ? [...items, ...extra] : undefined);
  const goals = all.filter((g) => g.effort!.kind === "goal"), labels = all.filter((g) => g.effort!.kind === "label");
  const habits = habitWeeks(items, today);
  const asked = asking ? all.find((g) => g.id === asking) : undefined;
  const row = (g: Goal) => <EffortRow key={g.id} goal={g} items={items} today={today} period={period}
    onAsk={() => setAsking(g.id)} onSave={(next) => put(next)}
    onPromote={() => { const p = promoteLabel(g, items, nowISO()); save(all.map((x) => (x.id === g.id ? p.goal : x)), p.items); setMsg(`${g.name} is now a goal; its done minutes stay.`); }} />;
  return (
    <section className="card effort" aria-labelledby="effort-h" data-testid="effort-goals">
      <div className="controls" style={{ justifyContent: "space-between" }}>
        <h2 id="effort-h" style={{ margin: 0 }}>1% a day</h2>
        <span className="controls">
          <button type="button" className="btn primary" onClick={() => setAdding("goal")}>Add a goal</button>
          <button type="button" className="btn" onClick={() => setAdding("label")}>Add a label</button>
        </span>
      </div>
      <p className="small muted" style={{ margin: "6px 0 8px" }}>Move every goal at least 1% of its target effort forward each day. Only finished plans count.</p>
      <div className="plan-focus" role="group" aria-label="Show progress for" data-testid="effort-period">
        {PERIODS.map((p) => <button key={p.id} type="button" className="chip chip-btn" aria-pressed={period === p.id} onClick={() => setPeriod(p.id)}>{p.label}</button>)}
      </div>
      {msg && <p className="small" role="status" data-testid="effort-msg">{msg}</p>}
      {goals.length === 0 && labels.length === 0 && <p className="muted" style={{ marginTop: 10 }}>No goals yet. Add one, such as finishing a course in six months, and NORTH shows the 1% to move today.</p>}
      {goals.length > 0 && <ul className="effort-list" aria-label="Goals">{goals.map(row)}</ul>}
      {labels.length > 0 && <><h3 className="small muted effort-sub">Short-term labels</h3><ul className="effort-list" aria-label="Short-term labels">{labels.map(row)}</ul></>}
      {habits.length > 0 && <>
        <h3 className="small muted effort-sub">Habits · 1% better than last week</h3>
        <ul className="list effort-habits" data-testid="effort-habits">{habits.map((h) => (
          <li key={`${h.goalId ?? ""}${h.text}`} data-testid="habit-row"><span className="grow"><strong>{h.text}</strong>{h.goalId ? <span className="small muted"> · {all.find((g) => g.id === h.goalId)?.name ?? ""}</span> : null}<br />
            <span className="small muted">This week {effortText(h.thisWeek)} · last week {effortText(h.lastWeek)} · {h.showUps} show-up{h.showUps === 1 ? "" : "s"}</span></span>
            <span className={`effort-chip ${h.met ? "pos" : "muted"}`}>{h.met ? "1% better ✓" : `aim ${effortText(Math.ceil(h.target))}`}</span></li>))}</ul>
      </>}
      {adding && <AddEffort kind={adding} today={today} onClose={() => setAdding(null)} onAdd={(g) => { save([...all, g]); setAdding(null); setMsg(`${g.name} added.${g.effort!.totalMin ? "" : " Ask Claude or set a target to see your 1%."}`); }} />}
      {asked && <ClaudeTarget goal={asked} items={items} today={today} onClose={() => setAsking(null)}
        onApprove={(r) => { const a = applyTarget(asked, r, today, uid, nowISO()); put(a.goal, a.plans); setAsking(null); setMsg(`Target set: ${effortText(r.totalMin)}${a.plans.length ? `; ${a.plans.length} first plan${a.plans.length === 1 ? "" : "s"} added for today` : ""}.`); }} />}
    </section>
  );
}

export function EffortRow({ goal, items, today, period, onAsk, onSave, onPromote }: {
  goal: Goal; items: PlanItem[]; today: string; period: Period; onAsk: () => void; onSave: (g: Goal) => void; onPromote: () => void;
}) {
  const r = effortReport(goal, items, today);
  const e = goal.effort!;
  const [setting, setSetting] = useState(false);
  const [hours, setHours] = useState(e.totalMin ? String(Math.round((e.totalMin / 60) * 10) / 10) : "");
  const st = STATUS[r.status];
  return (
    <li className="effort-row" data-testid="effort-row" data-name={goal.name}>
      <div className="effort-top">
        <strong className="grow">{goal.name}</strong>
        <span className={`effort-chip ${st.tone}`} data-testid="effort-status">{st.label}</span>
      </div>
      <div className="effort-bar" role="progressbar" aria-label={`${goal.name} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((r.pct ?? 0) * 100)}>
        <span style={{ width: `${Math.round((r.pct ?? 0) * 100)}%` }} />
      </div>
      <p className="small effort-line" data-testid="effort-line">{periodLine(r, period)}</p>
      <p className="small muted effort-line" data-testid="effort-meta">
        {r.total ? `${effortText(r.doneMin)} of ${effortText(r.total)} done (${pctText(r.pct)})` : ""}
        {e.deadline ? `${r.total ? " · " : ""}by ${prettyDate(e.deadline, true)}` : ""}
        {r.pacePct !== null ? ` · pace needed ${pctText(r.pacePct)} a day (${effortText(r.paceMin!)})` : ""}
        {r.streak > 0 ? ` · ${r.streak}-day streak` : ""}
        {r.surplusMin > 0 ? ` · ${pctText(r.todayPct)} today, ${effortText(r.surplusMin)} over` : ""}
      </p>
      {(r.status === "behind" || r.status === "on-pace") && r.pacePct !== null && r.pacePct > 0.01 && <p className="small warn-t" data-testid="effort-behind">{r.status === "behind" ? "Behind: " : ""}{pctText(r.pacePct)} a day ({effortText(r.paceMin!)}) is needed to finish by the deadline, more than the 1% floor. Plan that much, re-plan with Claude, or extend the deadline.</p>}
      {r.status === "overdue" && <div className="controls" data-testid="effort-overdue">
        <span className="small neg">The deadline has passed.</span>
        <button type="button" className="btn" onClick={() => onSave(extendGoal(goal, addDays(today, 7), nowISO()))}>Extend a week</button>
        <button type="button" className="btn" onClick={onAsk}>Re-plan</button>
        <button type="button" className="btn ghost" onClick={() => onSave(closeGoal(goal, today, nowISO()))}>Close</button>
      </div>}
      {(e.milestones ?? []).length > 0 && <ul className="effort-steps" aria-label={`${goal.name} milestones`}>{e.milestones!.map((m, k) => (
        <li key={k}><label className="check"><input type="checkbox" checked={!!m.done} onChange={(ev) => onSave({ ...goal, effort: { ...e, milestones: e.milestones!.map((x, j) => (j === k ? { ...x, done: ev.target.checked } : x)) }, updatedAt: nowISO() })} />
          <span className="small">{m.text} · {effortText(m.minutes)} · {prettyDate(m.date, true)}</span></label></li>))}</ul>}
      {setting ? (
        <form className="controls" onSubmit={(ev) => { ev.preventDefault(); const h = Number(hours); if (h > 0) { onSave({ ...goal, effort: { ...e, totalMin: Math.round(h * 60), source: "owner" }, updatedAt: nowISO() }); setSetting(false); } }}>
          <label className="field effort-hours">Target effort (hours)<input inputMode="decimal" value={hours} onChange={(ev) => setHours(ev.target.value.replace(/[^\d.]/g, ""))} data-autofocus /></label>
          <button type="submit" className="btn primary" disabled={!(Number(hours) > 0)}>Save target</button>
          <button type="button" className="btn ghost" onClick={() => setSetting(false)}>Cancel</button>
        </form>
      ) : r.status !== "closed" && r.status !== "done" && (
        <div className="controls effort-acts">
          <button type="button" className="btn" onClick={onAsk}>{r.total ? "Re-plan with Claude" : "Ask Claude for a target"}</button>
          <button type="button" className="btn ghost" onClick={() => setSetting(true)}>{r.total ? "Change target" : "Set it myself"}</button>
          {e.kind === "label" && <button type="button" className="btn ghost" onClick={onPromote}>Make it a goal</button>}
        </div>)}
    </li>
  );
}

export function AddEffort({ kind, today, onClose, onAdd }: { kind: "goal" | "label"; today: string; onClose: () => void; onAdd: (g: Goal) => void }) {
  const [name, setName] = useState(""), [deadline, setDeadline] = useState(""), [hours, setHours] = useState(""), [weekly, setWeekly] = useState("");
  const ok = name.trim().length > 0 && (!deadline || deadline >= today);
  return (
    <Modal open onClose={onClose} title={kind === "goal" ? "Add a goal" : "Add a short-term label"}>
      <form className="grid" style={{ gap: 12 }} data-testid="effort-add" onSubmit={(ev) => { ev.preventDefault(); if (!ok) return;
        onAdd(newEffortGoal(uid(), name, kind, today, nowISO(), { ...(deadline ? { deadline } : {}), ...(Number(hours) > 0 ? { totalMin: Math.round(Number(hours) * 60) } : {}), ...(Number(weekly) > 0 ? { weeklyMin: Math.round(Number(weekly) * 60) } : {}) })); }}>
        <label className="field">{kind === "goal" ? "Goal" : "Label (plans with this label count)"}<input data-autofocus value={name} maxLength={120} onChange={(ev) => setName(ev.target.value)} placeholder={kind === "goal" ? "e.g. Finish an online course" : "e.g. Errands"} /></label>
        <div className="grid g3" style={{ gap: 10 }}>
          <label className="field">Finish by (optional)<input type="date" value={deadline} min={today} onChange={(ev) => setDeadline(ev.target.value)} /></label>
          <label className="field">Target hours (optional)<input inputMode="decimal" value={hours} onChange={(ev) => setHours(ev.target.value.replace(/[^\d.]/g, ""))} placeholder="Claude can suggest" /></label>
          <label className="field">Hours I can give a week<input inputMode="decimal" value={weekly} onChange={(ev) => setWeekly(ev.target.value.replace(/[^\d.]/g, ""))} placeholder="optional" /></label>
        </div>
        <p className="small muted">No target yet? After adding, tap Ask Claude for a target: NORTH writes the message for you to copy.</p>
        <div className="controls"><button type="submit" className="btn primary" disabled={!ok}>Add</button><button type="button" className="btn ghost" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

export function ClaudeTarget({ goal, items, today, onClose, onApprove }: { goal: Goal; items: PlanItem[]; today: string; onClose: () => void; onApprove: (r: TargetReply) => void }) {
  const message = targetMessage(goal, items, today);
  const [copied, setCopied] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [read, setRead] = useState<TargetReply | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal open onClose={onClose} title={`Target for ${goal.name}`}>
      <div className="grid" style={{ gap: 12 }} data-testid="claude-target">
        <p className="small muted">1. Copy this message into Claude. It holds the goal's name, dates and hours only. Nothing is sent from NORTH.</p>
        <textarea readOnly rows={8} value={message} aria-label="Message for Claude" data-testid="target-message" className="claude-msg" />
        <div className="controls">
          <button type="button" className="btn primary" onClick={async () => { try { await navigator.clipboard.writeText(message); setCopied("Copied. Paste it into Claude."); } catch { setCopied("Copy did not work here: select the text above and copy it."); } }}>Copy message</button>
          {copied && <span className="small muted" role="status">{copied}</span>}
        </div>
        <label className="field">2. Paste Claude's reply<textarea rows={6} value={reply} onChange={(ev) => { setReply(ev.target.value); setRead(null); setError(null); }} aria-label="Claude's reply" data-testid="target-reply" /></label>
        <div className="controls"><button type="button" className="btn" disabled={!reply.trim()} onClick={() => { const r = parseTarget(reply); if (r.ok) { setRead(r.reply); setError(null); } else { setRead(null); setError(r.error); } }}>Read the reply</button></div>
        {error && <p role="alert" className="error small" data-testid="target-error">Not used: {error} Nothing was changed.</p>}
        {read && <div className="card effort-preview" data-testid="target-preview">
          <p style={{ margin: 0 }}><strong>Target {effortText(read.totalMin)}</strong>{read.weeklyMin ? ` · ${effortText(read.weeklyMin)} a week` : ""} · 1% is {effortText(read.totalMin / 100)} a day</p>
          {read.milestones.length > 0 && <ul className="small">{read.milestones.map((m, k) => <li key={k}>{prettyDate(m.date, true)} · {m.text} · {effortText(m.minutes)}</li>)}</ul>}
          {read.firstPlans.length > 0 && <p className="small" style={{ margin: "4px 0" }}>First plans for today: {read.firstPlans.map((p) => `${p.text} (${p.minutes} min)`).join(", ")}</p>}
          {read.notes && <p className="small muted" style={{ margin: 0 }}>{read.notes}</p>}
          <div className="controls" style={{ marginTop: 8 }}>
            <button type="button" className="btn primary" onClick={() => onApprove(read)}>Approve</button>
            <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          </div>
        </div>}
      </div>
    </Modal>
  );
}

/** Plan mode's strip: today's goals and labels, the rest folded; one tap adds a linked plan for today. */
/**
 * Slice 124 (owner-approved design 2026-12-28): each chip has "▶ Do it now" (what is left of today's 1%, started at once in
 * the window that is running, else in a new window of that many minutes) and "Plan it" (the next free slot).
 */
export function GoalStrip({ ws, today, live, onNow, onPlan }: { ws: Workspace; today: string; live: boolean; onNow: (goal: Goal, min: number) => void; onPlan: (goal: Goal, min: number) => void }) {
  const [more, setMore] = useState(false);
  // Slice 107: in Release 1 the goals (the 1% rule) are added and edited here, from Today, not from a Goals tab.
  const r1 = useLayout() === "r1";
  const [manage, setManage] = useState(false);
  const goals = (ws.goals ?? []).filter(isEffort);
  const sheet = r1 && <Modal open={manage} onClose={() => setManage(false)} title="Goals · 1% a day" className="sheet-dlg"><div data-testid="goals-sheet"><EffortGoals ws={ws} today={today} /></div></Modal>;
  const manageBtn = r1 && <button type="button" className="btn ghost goal-manage" data-testid="goal-manage" onClick={() => setManage(true)}>{goals.length ? "Manage goals" : "+ Add a goal"}</button>;
  if (!goals.length) return r1 ? <section className="goal-strip goal-strip-empty" aria-label="Goals today" data-testid="goal-strip"><span className="small muted goal-strip-h">Goals today · 1%</span>
    <span className="small muted">No goals yet. A goal grows 1% a day: a little each day adds up.</span>{manageBtn}{sheet}</section> : null;
  const { due, rest } = todayGoals(goals, ws.planItems ?? [], today);
  if (!due.length && !rest.length) return r1 ? <section className="goal-strip goal-strip-empty" aria-label="Goals today" data-testid="goal-strip"><span className="small muted goal-strip-h">Goals today · 1%</span>{manageBtn}{sheet}</section> : null;
  const shown = more ? [...due, ...rest] : due;
  const chip = ({ goal, report: r }: { goal: Goal; report: EffortReport }) => (
    <li key={goal.id} className={`goal-chip ${STATUS[r.status].tone}`} data-testid="goal-chip" data-name={goal.name}>
      <span className="goal-chip-text"><strong>{goal.name}</strong>
        <span className="small">{r.total ? `today ${effortText(r.day.min)}/${effortText(r.floor!)}${r.day.met ? " ✓" : ` · ${effortText(leftToday(r) ?? 0)} to go`}` : "no target yet"}{r.pacePct !== null && r.pacePct > 0.01 ? ` · pace ${pctText(r.pacePct)}` : ""}</span></span>
      <span className="goal-chip-acts">
        <button type="button" className="btn primary goal-chip-now" data-testid="goal-now" aria-label={`Do it now: ${effortText(goalNowMinutes(r))} for ${goal.name}`} onClick={() => onNow(goal, goalNowMinutes(r))}>{live ? "▶ Do it now" : `▶ Start a ${goalNowMinutes(r)} min window`}</button>
        <button type="button" className="btn goal-chip-plan" data-testid="goal-plan" aria-label={`Plan it: ${effortText(goalNowMinutes(r))} for ${goal.name}`} onClick={() => onPlan(goal, goalNowMinutes(r))}>Plan it</button>
      </span>
    </li>);
  return (
    <section className="goal-strip" aria-label="Goals today" data-testid="goal-strip">
      <span className="small muted goal-strip-h">Goals today · 1%</span>
      <ul className="goal-chips">
        {shown.map(chip)}
        {!more && rest.length > 0 && <li><button type="button" className="chip chip-btn" data-testid="goal-more" onClick={() => setMore(true)}>+{rest.length} more</button></li>}
        {more && rest.length > 0 && <li><button type="button" className="chip chip-btn" onClick={() => setMore(false)}>Less</button></li>}
        {!due.length && !more && <li className="small muted">Today's 1% is met for every goal.</li>}
      </ul>
      {manageBtn}{sheet}
    </section>
  );
}
