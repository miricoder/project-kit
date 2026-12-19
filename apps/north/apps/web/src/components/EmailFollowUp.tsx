/**
 * Slice 86 (designs Em3A + Em3C): after a window changes NORTH asks once, "Email yourself a copy?",
 * with Now, Later and ×; Later sets a time and what to send. Settings → Scheduled emails holds the
 * routines (every day, or one weekday) and lists what is coming up. NORTH's server sends each one at
 * its time from a copy this device prepares and refreshes whenever plans change; the restore file is
 * locked here with the owner's password, so the server never unlocks it.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ENGINE_VERSION, EMAIL_WHATS, WEEKDAY_NAMES, addMinutes, askDue, askNote, askStart, cancelSlot, emailBody, emailFileDoc, emailFileName,
  emailSelection, emailSubject, latestLater, laterChoices, localStamp, routineLabel, routineWhatLabel, slotPick, slotWhatLabel, tidyEmailPlan,
  upcomingEmails, waitingEmails, whenLabel, windowMarks, type AskState, type EmailJob, type EmailPlan, type EmailRoutine, type EmailSlot, type EmailWhat,
} from "@north/domain";
import { createArchive } from "@north/storage";
import type { Workspace } from "@north/test-fixtures";
import { cloudCall } from "../cloud.ts";
import { useStore } from "../store.tsx";
import { scrollToWhenReady } from "../scrollTo.ts";
import type { Route } from "../route.ts";
import { Modal } from "./ui.tsx";
import { EmailSheet, b64, useEmailStatus, type EmailStatus } from "./EmailWindows.tsx";

const nowStamp = () => localStamp(new Date());
const rid = () => Math.random().toString(36).slice(2, 10);
const dayOf = (ws: Workspace, windowId?: string) => { const w = ws.windows?.find((x) => x.id === windowId); return w ? w.date ?? w.start.slice(0, 10) : undefined; };

/** Which window the owner has open in Plan → Windows; leaving it is when NORTH asks. */
let focused: string | null = null;
const leaveListeners = new Set<(id: string) => void>();
export function noteWindowFocus(id: string | null): void {
  const was = focused;
  focused = id;
  if (was && was !== id) for (const f of leaveListeners) f(was);
}

function usePlanPatch(ws: Workspace) {
  const { dispatch } = useStore();
  return (next: EmailPlan, extra: { emailPass?: string } = {}) => {
    if (ws.cloud) dispatch({ type: "patch", patch: { cloud: { ...ws.cloud, ...extra, emailPlan: next } } });
  };
}

// ------------------------------------------------------------------ prepare scheduled emails for the server

let lastUploaded = "";
const files = new Map<string, string>();
const hashOf = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + s.length; };

/** Keeps NORTH's server holding one ready email for each one coming up in the next 6 days, built from the latest plans. */
function useScheduledEmails(ws: Workspace) {
  const patch = usePlanPatch(ws);
  const cloud = ws.cloud, plan = cloud?.emailPlan, windows = ws.windows, items = ws.planItems, currency = ws.currency;
  useEffect(() => {
    if (!cloud?.key) return;
    const has = !!(plan?.jobs?.length || plan?.routines?.length);
    if (!has && !plan?.uploaded) return;
    const pass = cloud.emailPass ?? "";
    let stop = false;
    const t = setTimeout(async () => {
      const built = (has && pass.length >= 10 ? upcomingEmails(plan, nowStamp()) : []).flatMap((s) => {
        const sel = emailSelection(windows ?? [], items ?? [], { ...slotPick(s), includeCosts: false });
        if (!sel.windows.length) return [];
        const subject = emailSubject(sel), text = emailBody(sel), doc = emailFileDoc(sel, currency);
        return [{ s, at: new Date(s.at).getTime(), subject, text, doc, sig: hashOf(JSON.stringify([subject, text, doc])) }];
      });
      const sig = JSON.stringify([built.map((b) => [b.s.key, b.at, b.sig]), hashOf(pass)]);
      if (sig === lastUploaded) return;
      const list = [];
      for (const b of built) {
        const ck = `${b.sig}|${hashOf(pass)}`;
        let f = files.get(ck);
        if (!f) { f = b64(await createArchive(b.doc as never, pass, { engineVersion: ENGINE_VERSION })); if (files.size > 60) files.clear(); files.set(ck, f); }
        if (stop) return;
        list.push({ key: b.s.key, at: b.at, subject: b.subject, text: b.text, file: { name: emailFileName(b.s.day), base64: f } });
      }
      const r = await cloudCall(cloud.key, "email/schedule", { items: list });
      if (stop || !r.ok) return;
      lastUploaded = sig;
      if (has !== !!plan?.uploaded) patch({ ...plan, uploaded: has });
    }, 2500);
    return () => { stop = true; clearTimeout(t); };
  }, [cloud?.key, cloud?.emailPass, plan, windows, items, currency]); // eslint-disable-line react-hooks/exhaustive-deps
}

// ------------------------------------------------------------------ the ask bar, the waiting bar and their sheets

export function EmailFollowUp({ ws, today, go }: { ws: Workspace; today: string; go: (r: Route) => void }) {
  useScheduledEmails(ws);
  const patch = usePlanPatch(ws);
  const plan = ws.cloud?.emailPlan ?? {};
  const asking = !!ws.cloud?.key && plan.ask !== false;
  const [ask, setAsk] = useState<string | null>(null);
  const [later, setLater] = useState<string | null>(null);
  const [now, setNow] = useState<{ windowId?: string; today: string; range?: "today" | "week" } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [waiting, setWaiting] = useState<Array<EmailSlot & { error?: string }>>([]);

  // Ask once per burst of changes to a window: when the owner leaves it, or after 2 quiet minutes.
  const marks = useMemo(() => windowMarks(ws.windows ?? [], ws.planItems ?? []), [ws.windows, ws.planItems]);
  const st = useRef<AskState | null>(null);
  useEffect(() => { st.current = st.current ? askNote(st.current, marks, Date.now()) : askStart(marks); }, [marks]);
  const check = (left: string | null) => {
    if (!st.current) return;
    const r = askDue(st.current, Date.now(), left);
    st.current = r.state;
    if (r.ask && asking) { setAsk(r.ask); setDone(null); }
  };
  const checkRef = useRef(check);
  checkRef.current = check;
  useEffect(() => {
    const f = (id: string) => checkRef.current(id);
    leaveListeners.add(f);
    const t = setInterval(() => checkRef.current(null), 10_000);
    return () => { leaveListeners.delete(f); clearInterval(t); };
  }, []);
  // The bar goes away by itself.
  useEffect(() => { if (!ask) return; const t = setTimeout(() => setAsk(null), 45_000); return () => clearTimeout(t); }, [ask]);
  useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(null), 8_000); return () => clearTimeout(t); }, [done]);
  const askWin = ask ? ws.windows?.find((w) => w.id === ask) : undefined;

  // Emails whose time passed without being sent (NORTH was not open to prepare them, or sending failed).
  const key = ws.cloud?.key, planSig = JSON.stringify([plan.jobs, plan.routines, plan.seen]);
  useEffect(() => {
    if (!key || !(plan.jobs?.length || plan.routines?.length)) { setWaiting([]); return; }
    let stop = false;
    const look = async () => {
      const r = await cloudCall<EmailStatus>(key, "email/status", {});
      if (stop || !r.ok) return;
      const log = r.data.log ?? [], sent = new Set(log.filter((x) => x.ok).map((x) => x.key));
      const errors = new Map(log.filter((x) => !x.ok).map((x) => [x.key, x.error]));
      const at = nowStamp(), tidy = tidyEmailPlan(plan, at, sent);
      if (JSON.stringify(tidy) !== JSON.stringify({ ...plan, jobs: plan.jobs ?? [], routines: plan.routines ?? [], seen: plan.seen ?? [] })) patch(tidy);
      setWaiting(waitingEmails(plan, at, sent).map((s) => ({ ...s, error: errors.get(s.key) })));
    };
    void look();
    const t = setInterval(() => void look(), 5 * 60_000);
    return () => { stop = true; clearInterval(t); };
  }, [key, planSig]); // eslint-disable-line react-hooks/exhaustive-deps
  const seeAll = () => patch({ ...plan, seen: [...(plan.seen ?? []), ...waiting.map((s) => s.key)] });
  const setup = () => { setLater(null); setNow(null); go("settings"); scrollToWhenReady("email-h"); };

  const first = waiting[0];
  return (
    <>
      {first && !ask && (
        <div className="email-bar" role="status" data-testid="email-waiting">
          <span>✉️ <b>{waiting.length === 1 ? "1 scheduled email is waiting" : `${waiting.length} scheduled emails are waiting`}</b>
            <small className="muted"> · {whenLabel(first.at, nowStamp())}, {slotWhatLabel(first, ws.windows, first.windowId)}{first.error ? ` · ${first.error}` : " · NORTH was not open to prepare it"}</small></span>
          <button type="button" className="btn primary" data-testid="email-waiting-send" onClick={() => { setNow(first.what === "window" ? { windowId: first.windowId, today } : { today: first.day, range: first.what === "day" ? "today" : "week" }); seeAll(); }}>Send now</button>
          <button type="button" className="btn ghost" data-testid="email-waiting-dismiss" onClick={seeAll}>Dismiss</button>
        </div>
      )}
      {ask && askWin && (
        <div className="email-bar" role="status" data-testid="email-ask">
          <span>✉️ <b>{askWin.title || "Window"}</b> updated. Email yourself a copy?</span>
          <button type="button" className="btn primary" data-testid="email-ask-now" onClick={() => { setNow({ windowId: ask, today }); setAsk(null); }}>Now</button>
          <button type="button" className="btn" data-testid="email-ask-later" onClick={() => { setLater(ask); setAsk(null); }}>Later</button>
          <button type="button" className="btn ghost icon" aria-label="Not now" data-testid="email-ask-close" onClick={() => setAsk(null)}>×</button>
        </div>
      )}
      {done && <p className="email-bar done" role="status" data-testid="email-ask-done">{done}</p>}
      {later && <LaterSheet ws={ws} windowId={later} fromAsk onClose={() => setLater(null)} onSetup={setup} onDone={(m) => { setLater(null); setDone(m); }}
        onNoAsk={() => { patch({ ...plan, ask: false }); setLater(null); setDone("NORTH won't ask after changes. Turn it back on in Settings → Scheduled emails."); }} />}
      {now && <EmailSheet ws={ws} today={now.today} windowId={now.windowId} range={now.range} onClose={() => setNow(null)} onSetup={setup} />}
    </>
  );
}

/** Email it later: In 1 hour, Tonight 21:00, Tomorrow 07:00 or a time you pick; and what to send. */
export function LaterSheet({ ws, windowId, job, fromAsk, onClose, onSetup, onDone, onNoAsk }: {
  ws: Workspace; windowId?: string; job?: EmailJob; fromAsk?: boolean; onClose: () => void; onSetup: () => void; onDone: (msg: string) => void; onNoAsk?: () => void;
}) {
  const patch = usePlanPatch(ws);
  const { st } = useEmailStatus(ws.cloud?.key);
  const now = nowStamp(), choices = laterChoices(now);
  const win = windowId ?? job?.windowId;
  const [at, setAt] = useState<string | null>(job?.at ?? null);
  const [picking, setPicking] = useState(!!job);
  const [what, setWhat] = useState<EmailWhat>(job?.what ?? (win ? "window" : "day"));
  const [pass, setPass] = useState("");
  const savedPass = ws.cloud?.emailPass ?? "";
  const whats = EMAIL_WHATS.filter((x) => x.id !== "window" || win);
  const okTime = !!at && at > now && at <= latestLater(now);
  const okPass = savedPass.length >= 10 || pass.length >= 10;
  const ready = st?.configured && st.address && st.canSchedule !== false;
  const go = () => {
    if (!at || !okTime || !okPass) return;
    const plan = ws.cloud?.emailPlan ?? {};
    const day = what === "week" ? at.slice(0, 10) : dayOf(ws, win) ?? at.slice(0, 10);
    const next: EmailJob = { id: job?.id ?? rid(), at, what, ...(what !== "week" && win ? { windowId: win } : {}), day, createdAt: job?.createdAt ?? now };
    if (what === "day") delete next.windowId;
    const jobs = [...(plan.jobs ?? []).filter((j) => j.id !== next.id), next];
    patch({ ...plan, jobs }, savedPass.length >= 10 ? {} : { emailPass: pass });
    onDone(`Scheduled for ${whenLabel(at, now)}. Settings → Scheduled emails lists it.`);
  };
  return (
    <Modal open onClose={onClose} title={job ? "Change this email" : "Email it later"} className="later-dialog">
      <div className="later-sheet" data-testid="later-sheet">
        <div className="later-times" role="group" aria-label="When">
          {choices.map((c) => (
            <button key={c.id} type="button" aria-pressed={!picking && at === c.at} data-testid={`later-${c.id}`} onClick={() => { setPicking(false); setAt(c.at); }}>
              <span>{c.label}</span><b className="num">{c.at.slice(11, 16)}</b></button>))}
          <button type="button" aria-pressed={picking} data-testid="later-pick" onClick={() => { setPicking(true); if (!at) setAt(addMinutes(now, 120)); }}><span>Pick a time…</span></button>
        </div>
        {picking && <label className="field">Send at
          <input type="datetime-local" value={at ?? ""} min={addMinutes(now, 5)} max={latestLater(now)} onChange={(e) => setAt(e.target.value.slice(0, 16) || null)} data-testid="later-time" /></label>}
        {picking && at && !okTime && <p className="error small" role="alert">Pick a time in the next 6 days.</p>}
        <span className="small muted">What to send</span>
        <div className="seg" role="group" aria-label="What to send">
          {whats.map((x) => <button key={x.id} type="button" aria-pressed={what === x.id} data-testid={`later-what-${x.id}`} onClick={() => setWhat(x.id)}>{x.label}</button>)}
        </div>
        {savedPass.length < 10 && <>
          <label className="field">Password for the restore file (10+ characters)
            <input type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} data-testid="later-pass" /></label>
          <p className="small muted">NORTH keeps it on this device to lock the file when it prepares the email. The server never sees it.</p>
        </>}
        <p className="small muted">The email holds your plans as of the last time NORTH was open before then.</p>
        {!st ? <p className="small muted">Checking email…</p>
          : ready ? <button type="button" className="btn primary" disabled={!okTime || !okPass} data-testid="later-go" onClick={go}>{at && okTime ? `Schedule for ${whenLabel(at, now)}` : "Pick a time"}</button>
          : <button type="button" className="btn primary" data-testid="later-setup" onClick={onSetup}>{st.canSchedule === false ? "Scheduling needs QStash on NORTH's server" : "Set up email"}</button>}
        {fromAsk && onNoAsk && <button type="button" className="btn ghost" data-testid="later-noask" onClick={onNoAsk}>Don&apos;t ask after changes again</button>}
      </div>
    </Modal>
  );
}

/** Settings → Scheduled emails: the ask switch, routines, and what is coming up. */
export function EmailSchedules({ ws, go }: { ws: Workspace; go: (r: "settings") => void }) {
  const patch = usePlanPatch(ws);
  const { st } = useEmailStatus(ws.cloud?.key);
  const plan = ws.cloud?.emailPlan ?? {};
  const [adding, setAdding] = useState(false);
  const [every, setEvery] = useState<"day" | number>("day");
  const [time, setTime] = useState("07:00");
  const [what, setWhat] = useState<EmailRoutine["what"]>("day");
  const [pass, setPass] = useState("");
  const [change, setChange] = useState<EmailJob | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  // Slice 90: Settings always shows the section, saying what it needs first.
  if (!ws.cloud?.key || !st?.address) return (
    <section className="card email-sched" aria-labelledby="email-sched-h" data-testid="email-schedules">
      <h2 id="email-sched-h">Scheduled emails</h2>
      <p className="small muted" data-testid="email-sched-needs">{!ws.cloud?.key ? "Sign in with the NORTH key (Sync and devices), then confirm your email address, to schedule emails." : "Confirm your email address above to schedule emails."}</p>
    </section>
  );
  const now = nowStamp(), coming = upcomingEmails(plan, now);
  const ready = new Set((st.scheduled ?? []).map((x) => x.key));
  const savedPass = ws.cloud.emailPass ?? "";
  const addRoutine = () => {
    const r: EmailRoutine = { id: rid(), every, time, what, createdAt: now };
    patch({ ...plan, routines: [...(plan.routines ?? []), r] });
    setAdding(false); setMsg(`${routineLabel(r)} added.`);
  };
  return (
    <section className="card email-sched" aria-labelledby="email-sched-h" data-testid="email-schedules">
      <h2 id="email-sched-h">Scheduled emails</h2>
      <label className="check"><input type="checkbox" checked={plan.ask !== false} onChange={(e) => patch({ ...plan, ask: e.target.checked })} data-testid="email-ask-toggle" /> Ask after I change a window</label>
      {savedPass.length < 10 ? (
        <form className="email-row" onSubmit={(e) => { e.preventDefault(); if (pass.length >= 10) { patch(plan, { emailPass: pass }); setPass(""); setMsg("Password saved on this device."); } }}>
          <label className="field">Password for scheduled restore files (10+ characters)
            <input type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} data-testid="email-sched-pass" /></label>
          <button type="submit" className="btn" disabled={pass.length < 10} data-testid="email-sched-pass-save">Save password</button>
          <p className="small muted">Scheduled emails need it to lock their restore file. It stays on this device.</p>
        </form>
      ) : <p className="small muted">Restore files are locked with the password saved on this device.</p>}
      {st.canSchedule === false && <p className="error small" role="alert" data-testid="email-sched-off">Scheduled emails need QStash on NORTH&apos;s server.</p>}

      <h3>Routines</h3>
      <ul className="email-list">
        {(plan.routines ?? []).map((r) => (
          <li key={r.id} data-testid="email-routine"><span><b>{routineLabel(r)}</b> · {routineWhatLabel(r.what)}</span>
            <button type="button" className="btn ghost" data-testid="email-routine-remove" onClick={() => patch({ ...plan, routines: (plan.routines ?? []).filter((x) => x.id !== r.id) })}>Remove</button></li>))}
      </ul>
      {adding ? (
        <div className="email-routine-form" data-testid="routine-form">
          <label className="field">How often
            <select value={String(every)} onChange={(e) => setEvery(e.target.value === "day" ? "day" : Number(e.target.value))} data-testid="routine-every">
              <option value="day">Every day</option>
              {WEEKDAY_NAMES.map((n, i) => <option key={n} value={i}>Every {n}</option>)}
            </select></label>
          <label className="field">At
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} data-testid="routine-time" /></label>
          <div className="seg" role="group" aria-label="What to send">
            <button type="button" aria-pressed={what === "day"} data-testid="routine-what-day" onClick={() => setWhat("day")}>That day</button>
            <button type="button" aria-pressed={what === "week"} data-testid="routine-what-week" onClick={() => setWhat("week")}>Next 7 days</button>
          </div>
          <div className="row-actions">
            <button type="button" className="btn primary" disabled={!/^\d\d:\d\d$/.test(time)} data-testid="routine-save" onClick={addRoutine}>Add routine</button>
            <button type="button" className="btn ghost" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </div>
      ) : <button type="button" className="btn" data-testid="email-routine-add" onClick={() => setAdding(true)}>+ Add a routine</button>}

      <h3>Coming up</h3>
      {coming.length === 0 ? <p className="small muted" data-testid="email-upcoming-none">Nothing scheduled in the next 6 days.</p> : (
        <ul className="email-list">
          {coming.slice(0, 8).map((s) => {
            const job = s.source === "job" ? plan.jobs?.find((j) => j.id === s.id) : undefined;
            const empty = emailSelection(ws.windows ?? [], ws.planItems ?? [], slotPick(s)).windows.length === 0;
            return (
              <li key={s.key} data-testid="email-upcoming-row" data-ready={ready.has(s.key) ? "yes" : "no"}>
                <span><b className="num">{whenLabel(s.at, now)}</b> · {slotWhatLabel(s, ws.windows, s.windowId)}
                  {empty ? <small className="muted"> · no windows yet, so nothing is sent</small> : ready.has(s.key) ? <small className="pos"> · ready</small> : null}</span>
                <span className="row-actions">
                  {job && <button type="button" className="btn ghost" data-testid="email-upcoming-change" onClick={() => setChange(job)}>Change</button>}
                  <button type="button" className="btn ghost" data-testid="email-upcoming-cancel" onClick={() => { patch(cancelSlot(plan, s)); setMsg(`${whenLabel(s.at, now)} cancelled.`); }}>Cancel</button>
                </span>
              </li>);
          })}
        </ul>)}
      <p className="small muted">NORTH&apos;s server sends each one at its time, even with NORTH closed. It holds your plans as of the last time NORTH was open.</p>
      {msg && <p role="status" className="pos small" data-testid="email-sched-msg">{msg}</p>}
      {change && <LaterSheet ws={ws} job={change} onClose={() => setChange(null)} onSetup={() => { setChange(null); go("settings"); scrollToWhenReady("email-h"); }} onDone={(m) => { setChange(null); setMsg(m); }} />}
    </section>
  );
}
