/**
 * Slice 84: email my windows to myself (design Em1A). One sheet: pick the range, see exactly what is sent,
 * and NORTH's server sends it to the address you confirmed. The restore file is locked here, on the device,
 * with a password you choose, so the server and the email service only ever see a locked file.
 */
import { useEffect, useMemo, useState } from "react";
import { EMAIL_RANGES, ENGINE_VERSION, emailBody, emailFileDoc, emailFileName, emailSelection, emailSubject, emailSummary, validEmail, type EmailRange } from "@north/domain";
import { createArchive } from "@north/storage";
import type { Workspace } from "@north/test-fixtures";
import { cloudCall } from "../cloud.ts";
import { useStore } from "../store.tsx";
import { Modal } from "./ui.tsx";

export interface EmailStatus { configured: boolean; address: string | null; pending: string | null; sentToday?: number; dayMax?: number; canSchedule?: boolean; scheduled?: Array<{ key: string; at: number }>; log?: Array<{ key: string; at: number; ok: boolean; error?: string; sentAt: number }> }

export function useEmailStatus(key: string | undefined) {
  const [st, setSt] = useState<EmailStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const refresh = async () => {
    if (!key) return;
    const r = await cloudCall<EmailStatus>(key, "email/status", {});
    if (r.ok) { setSt(r.data); setErr(null); } else setErr(r.data.error ?? "NORTH's server could not be reached.");
  };
  useEffect(() => { void refresh(); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { st, err, refresh, setSt };
}

export const b64 = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };

/** Workspace → Email: the one address NORTH emails, confirmed by a link. */
export function EmailCard({ ws }: { ws: Workspace }) {
  const key = ws.cloud?.key;
  const { st, err, refresh, setSt } = useEmailStatus(key);
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [code, setCode] = useState("");
  const pending = st?.pending ?? null;
  // Slice 87: coming back to NORTH after tapping the link in the email shows the address confirmed.
  useEffect(() => {
    if (!pending) return;
    const back = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => { document.removeEventListener("visibilitychange", back); window.removeEventListener("focus", back); };
  }, [pending]); // eslint-disable-line react-hooks/exhaustive-deps
  const verify = async () => {
    setBusy(true); setMsg(null);
    const r = await cloudCall<{ address?: string }>(key!, "email/verify", { code });
    setBusy(false);
    if (r.ok) { setCode(""); await refresh(); setMsg({ ok: true, text: `Confirmed: NORTH emails your windows to ${r.data.address ?? pending}.` }); }
    else { if (r.status === 410 || r.status === 429) await refresh(); setMsg({ ok: false, text: r.data.error ?? "That did not work." }); }
  };
  const start = async (to: string) => {
    setBusy(true); setMsg(null);
    const r = await cloudCall<{ pending?: string }>(key!, "email/start", { address: to.trim() });
    setBusy(false);
    if (r.ok) { setSt((s) => (s ? { ...s, pending: to.trim() } : s)); setAddress(""); setMsg({ ok: true, text: `Link sent to ${to.trim()}. Open it on any device, then tap Check.` }); }
    else setMsg({ ok: false, text: r.data.error ?? "That did not work." });
  };
  return (
    <section className="card email-card" aria-labelledby="email-h" data-testid="email-card">
      <h2 id="email-h">Email</h2>
      {!key ? <p className="small muted" data-testid="email-needs-server">Connect NORTH&apos;s server first (Notifications &amp; Claude, above). NORTH sends your windows from there.</p>
        : err ? <p className="error" role="alert">{err}</p>
        : !st ? <p className="small muted">Checking…</p>
        : !st.configured ? <p className="small muted" data-testid="email-not-configured">Email is not set up on NORTH&apos;s server yet. Add <code>RESEND_API_KEY</code> in Vercel → north → Settings → Environment Variables.</p>
        : st.address ? (
          <div className="email-row" data-testid="email-confirmed">
            <p><span className="pos">✓</span> NORTH emails your windows to <b data-testid="email-address">{st.address}</b>.</p>
            <p className="small muted">Send from Plan → Windows → Email windows. At most {st.dayMax ?? 10} emails a day{typeof st.sentToday === "number" ? ` · ${st.sentToday} sent today` : ""}.</p>
            <button type="button" className="btn ghost" data-testid="email-remove" onClick={async () => { await cloudCall(key, "email/remove", {}); await refresh(); setMsg({ ok: true, text: "Address removed from NORTH's server." }); }}>Remove address</button>
          </div>
        ) : (
          <>
          {st.pending && (
            <form className="email-row email-code" data-testid="email-code-form" onSubmit={(e) => { e.preventDefault(); if (code.replace(/\D/g, "").length === 6) void verify(); }}>
              <p className="small" data-testid="email-pending">Waiting for you to tap the link sent to <b>{st.pending}</b>. <button type="button" className="btn ghost" data-testid="email-check" onClick={() => void refresh()}>Check</button></p>
              <label className="field">Link does nothing? Type the 6-digit code from the email
                <input inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} placeholder="123456" onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ""))} data-testid="email-code" /></label>
              <button type="submit" className="btn primary" disabled={busy || code.replace(/\D/g, "").length !== 6} data-testid="email-code-go">Confirm</button>
              <p className="small muted" data-testid="email-spam-hint">Can&apos;t find the email? Look in Spam and mark it Not spam. Gmail turns links off there, so the button does nothing.</p>
            </form>
          )}
          <form className="email-row" onSubmit={(e) => { e.preventDefault(); if (validEmail(address)) void start(address); }}>
            <label className="field">Your email address
              <input type="email" inputMode="email" autoComplete="email" value={address} placeholder="you@example.com" onChange={(e) => setAddress(e.target.value)} data-testid="email-input" /></label>
            <button type="submit" className="btn primary" disabled={busy || !validEmail(address)} data-testid="email-start">{busy ? "Sending…" : st.pending ? "Send a new link" : "Send confirmation link"}</button>
            <p className="small muted">NORTH only ever emails an address you confirm. Your windows go to you, nobody else.</p>
          </form>
          </>
        )}
      {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "pos small" : "error"} data-testid="email-msg">{msg.text}</p>}
    </section>
  );
}

/** The Email windows sheet: range, preview, costs, the locked restore file and Send. */
export function EmailSheet({ ws, today, windowId, range: startRange, onClose, onSetup }: { ws: Workspace; today: string; windowId?: string; range?: EmailRange; onClose: () => void; onSetup: () => void }) {
  const { dispatch } = useStore();
  const key = ws.cloud?.key;
  const { st } = useEmailStatus(key);
  const [range, setRange] = useState<EmailRange>(windowId ? "window" : startRange ?? "past7");
  const [costs, setCosts] = useState(false);
  const [attach, setAttach] = useState(true);
  const [pass, setPass] = useState(ws.cloud?.emailPass ?? "");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const sel = useMemo(() => emailSelection(ws.windows ?? [], ws.planItems ?? [], { range, today, windowId, includeCosts: costs }), [ws.windows, ws.planItems, range, today, windowId, costs]);
  const subject = emailSubject(sel), body = emailBody(sel), fileName = emailFileName(today);
  const empty = sel.windows.length === 0;
  const passOk = !attach || pass.length >= 10;
  const ranges = EMAIL_RANGES.filter((r) => r.id !== "window" || windowId);

  const file = async () => createArchive(emailFileDoc(sel, ws.currency) as never, pass, { engineVersion: ENGINE_VERSION });
  const keepPass = () => { if (ws.cloud && attach && (remember ? ws.cloud.emailPass !== pass : ws.cloud.emailPass)) dispatch({ type: "patch", patch: { cloud: { ...ws.cloud, emailPass: remember ? pass : undefined } } }); };
  const send = async () => {
    setBusy(true); setMsg(null);
    try {
      const f = attach ? { name: fileName, base64: b64(await file()) } : undefined;
      const r = await cloudCall<{ to?: string }>(key!, "email/send", { subject, text: body, ...(f ? { file: f } : {}) });
      if (r.ok) { keepPass(); setMsg({ ok: true, text: `Sent to ${r.data.to}. It arrives within a minute.` }); }
      else setMsg({ ok: false, text: r.data.error ?? "It was not sent." });
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    setBusy(false);
  };
  /** Fallback: the phone's share sheet (Mail, Gmail…) with the file, or a download and a mail draft. */
  const mailApp = async () => {
    setMsg(null);
    try {
      const files = attach ? [new File([await file() as BlobPart], fileName, { type: "application/octet-stream" })] : [];
      if (navigator.canShare?.({ files, title: subject, text: body })) { await navigator.share({ files, title: subject, text: body }); keepPass(); return; }
      if (files[0]) { const url = URL.createObjectURL(files[0]); const a = document.createElement("a"); a.href = url; a.download = fileName; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60_000); }
      location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.slice(0, 1800))}`;
      keepPass();
      if (files[0]) setMsg({ ok: true, text: `${fileName} was downloaded. Attach it to the email before you send it.` });
    } catch (e) { if ((e as Error)?.name !== "AbortError") setMsg({ ok: false, text: (e as Error).message }); }
  };

  const preview = body.split("\n");
  return (
    <Modal open onClose={onClose} title={windowId ? "Email this window" : "Email your windows"} className="email-sheet-dialog">
      <div className="email-sheet" data-testid="email-sheet">
        <div className={`seg email-ranges${windowId ? "" : " no-window"}`} role="group" aria-label="Which windows">
          {ranges.map((r) => <button key={r.id} type="button" aria-pressed={range === r.id} data-testid={`email-range-${r.id}`} onClick={() => setRange(r.id)}>{r.label}</button>)}
        </div>
        <p className="small muted" data-testid="email-summary">{empty ? "No windows in this range" : emailSummary(sel)}</p>
        {!empty && <div className="email-preview" data-testid="email-preview">
          <span className="small muted">To: {st?.address ?? "your confirmed address"}</span>
          <b data-testid="email-subject">{subject}</b>
          <pre data-testid="email-body">{preview.slice(0, 14).join("\n")}{preview.length > 14 ? `\n… ${preview.length - 14} more lines` : ""}</pre>
          {attach && <span className="email-file small">📎 {fileName} · restore file, locked</span>}
        </div>}
        <label className="check"><input type="checkbox" checked={costs} onChange={(e) => setCosts(e.target.checked)} data-testid="email-costs" /> Include plan costs</label>
        <label className="check"><input type="checkbox" checked={attach} onChange={(e) => setAttach(e.target.checked)} data-testid="email-attach" /> Attach a restore file</label>
        {attach && <>
          <label className="field">Password for the restore file (10+ characters)
            <input type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} data-testid="email-pass" /></label>
          <label className="check small"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember it on this device</label>
          <p className="small muted">You need it to restore. NORTH&apos;s server and the email service never see it.</p>
        </>}
        {st && st.configured && st.address
          ? <button type="button" className="btn primary email-send" disabled={busy || empty || !passOk} data-testid="email-send" onClick={() => void send()}>{busy ? "Sending…" : `Send to ${st.address}`}</button>
          : <button type="button" className="btn primary email-send" data-testid="email-setup" onClick={onSetup}>{key ? "Set up email" : "Connect NORTH's server"}</button>}
        <button type="button" className="btn ghost" disabled={empty || !passOk} data-testid="email-mailapp" onClick={() => void mailApp()}>Send with my Mail app</button>
        {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "pos small" : "error"} data-testid="email-result">{msg.text}</p>}
      </div>
    </Modal>
  );
}
