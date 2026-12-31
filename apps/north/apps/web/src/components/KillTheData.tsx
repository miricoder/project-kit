/**
 * Slice 154 (FEAT-DS-001 PBI-3, PBI-4): Kill The Data, and wiping one source from the data graph.
 * Mandatory order: 1 generate the Markdown, CSV and HTML files, 2 lock each with the owner's password
 * (AES-256), 3 deliver them (download or email) and confirm, 4 only then wipe. The full wipe also needs
 * KILL typed, the NORTH passphrase and "I understand". The password is never stored.
 */
import { useEffect, useRef, useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import { generatePassword, lockFile, packData, packName, passwordStrength, zipFiles } from "@north/storage";
import { toCSV, toHTML, toMarkdown } from "@north/domain";
import { useStore } from "../store.tsx";
import { cloudCall } from "../cloud.ts";
import { useEmailStatus } from "./EmailWindows.tsx";
import { Modal } from "./ui.tsx";
import { audit, clearAudit } from "./DataGraph.tsx";

type Kind = "md" | "csv" | "html";
const KINDS: Array<{ k: Kind; label: string; sub: string; icon: string; ext: string; mime: string }> = [
  { k: "md", label: "Markdown report", sub: "Full .md export", icon: "MD", ext: "md", mime: "text/markdown" },
  { k: "csv", label: "CSV report", sub: "Full .csv export", icon: "CSV", ext: "csv", mime: "text/csv" },
  { k: "html", label: "HTML report", sub: "Full .html export", icon: "🌐", ext: "html", mime: "text/html" },
];
export interface Pack { name: string; files: Record<Kind, string>; zip: Uint8Array }

const b64 = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
function save(content: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** Steps 1 and 2: the three files, each locked with the password, and the zip of all three. */
export async function makePack(ws: Workspace, password: string, now = new Date()): Promise<Pack> {
  const name = packName(now), at = now.toISOString(), data = packData(ws as unknown as Record<string, unknown>), title = ws.name ?? "My workspace";
  const content: Record<Kind, string> = { md: toMarkdown(data, at, title), csv: toCSV(data), html: toHTML(data, at, title) };
  const files = {} as Record<Kind, string>;
  for (const d of KINDS) files[d.k] = await lockFile({ name: `${name}.${d.ext}`, mime: d.mime, content: content[d.k] }, ws as unknown as Record<string, unknown>, password, at);
  const zip = zipFiles(KINDS.map((d) => ({ name: `${name}.${d.ext}.html`, content: files[d.k] })), now);
  return { name, files, zip };
}

/** Password, the three downloads, the zip and Email to me. Reports each delivery to the parent. */
function ExportBox({ ws, onPack, onDelivered, mini = false }: { ws: Workspace; onPack: (p: Pack | null) => void; onDelivered: (how: string) => void; mini?: boolean }) {
  const key = ws.cloud?.key;
  const { st } = useEmailStatus(key);
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const pack = useRef<{ pw: string; p: Pack } | null>(null);
  const strength = passwordStrength(pw);
  useEffect(() => () => { pack.current = null; }, []);
  useEffect(() => { if (pack.current && pack.current.pw !== pw) { pack.current = null; onPack(null); } }, [pw]); // eslint-disable-line react-hooks/exhaustive-deps
  const get = async (): Promise<Pack | null> => {
    if (!strength.ok) return null;
    if (pack.current?.pw === pw) return pack.current.p;
    setBusy(true);
    try { const p = await makePack(ws, pw); pack.current = { pw, p }; onPack(p); audit(mini ? "Made a mini export" : "Made the export files", "all"); return p; }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); return null; }
    finally { setBusy(false); }
  };
  const dl = async (k: Kind | "zip") => {
    const p = await get(); if (!p) return;
    if (k === "zip") save(p.zip as BlobPart, `${p.name}.zip`, "application/zip");
    else save(p.files[k], `${p.name}.${KINDS.find((d) => d.k === k)!.ext}.html`, "text/html");
    audit(`Downloaded ${k === "zip" ? "all files (zip)" : `the ${k.toUpperCase()} file`}`, "all");
    onDelivered("download");
  };
  const email = async () => {
    const p = await get(); if (!p || !key) return;
    setBusy(true); setMsg(null);
    const r = await cloudCall<{ to?: string }>(key, "email/send", {
      subject: "Your NORTH data package",
      text: `Your NORTH data, exported ${new Date().toLocaleString()}.\n\nThe attached zip holds three locked files (Markdown, CSV and HTML). Open one in a browser and type the password you chose. To restore, open NORTH → Settings → Data storage → Import data package.`,
      file: { name: `${p.name}.zip`, base64: b64(p.zip) },
    });
    setBusy(false);
    audit("Emailed the export to me", "all", r.ok, r.ok ? undefined : r.data.error);
    if (r.ok) { setMsg({ ok: true, text: `Sent to ${r.data.to}. Check it arrived before you wipe.` }); onDelivered("email"); }
    else setMsg({ ok: false, text: r.data.error ?? "It was not sent. Download the files instead." });
  };
  const canEmail = !!key && !!st?.address;
  return (
    <div className="kd-export" data-testid={mini ? "mini-export" : "kd-export"}>
      {!mini && KINDS.map((d) => (
        <div key={d.k} className="kd-file">
          <span className="kd-fi" aria-hidden="true">{d.icon}</span>
          <span><b>{d.label}</b><span className="small muted">{d.sub}</span></span>
          <button type="button" className="btn kd-dl" data-testid={`kd-dl-${d.k}`} disabled={!strength.ok || busy} onClick={() => void dl(d.k)}>↓ Download {d.k === "md" ? "Markdown" : d.k.toUpperCase()}</button>
        </div>))}
      <div className="kd-protect">
        <span className="kd-fi lock" aria-hidden="true">🔒</span>
        <div>
          <label className="field"><span><b>Protect your exports</b> <span className="small muted">— the files are encrypted with AES-256</span></span>
            <span className="kd-pw">
              <input type={show ? "text" : "password"} value={pw} onChange={(e) => { setPw(e.target.value); setShown(null); }} autoComplete="new-password" data-testid="kd-password" aria-describedby="kd-meter" placeholder="Enter a password (recommended)" />
              <button type="button" className="btn ghost" aria-label={show ? "Hide password" : "Show password"} aria-pressed={show} onClick={() => setShow((s) => !s)}>{show ? "🙈" : "👁"}</button>
            </span>
          </label>
          <div className={`kd-meter s${strength.score}`} id="kd-meter" data-testid="kd-strength"><i /><i /><i /><i /><span>{strength.label}</span></div>
          <button type="button" className="btn ghost small" data-testid="kd-generate" onClick={() => { const g = generatePassword(); setPw(g); setShown(g); setShow(true); }}>Make a strong password for me</button>
          {shown && <p className="small kd-shown" data-testid="kd-shown">Write this down now; NORTH won't show it again: <code>{shown}</code></p>}
        </div>
      </div>
      <div className="controls kd-deliver">
        <button type="button" className="btn" data-testid="kd-zip" disabled={!strength.ok || busy} onClick={() => void dl("zip")}>↓ {mini ? "Download the mini export (zip)" : "Download all (zip)"}</button>
        <button type="button" className="btn" data-testid="kd-email" disabled={!strength.ok || busy || !canEmail} onClick={() => void email()} title={canEmail ? undefined : "Confirm your email in Settings → Email first"}>✉ Email to me</button>
        {!mini && <button type="button" className="btn" disabled aria-describedby="kd-drive-note">Share to Google Drive</button>}
      </div>
      {!mini && <p className="small muted" id="kd-drive-note">{canEmail ? "" : "Email to me needs your email confirmed in Settings → Email. "}Google Drive is not connected to NORTH.</p>}
      {busy && <p className="small muted" role="status">Locking the files…</p>}
      {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "pos small" : "error"} data-testid="kd-msg">{msg.text}</p>}
    </div>
  );
}

const STEPS = [
  { t: "Generate exports", s: "Creating Markdown, CSV and HTML reports" },
  { t: "Password protect", s: "Encrypting the files with your password" },
  { t: "Deliver to you", s: "Download and/or email" },
  { t: "Wipe all sources", s: "Permanent deletion on this device and your server" },
];

/** Deletes what is on NORTH's server for this owner. "sync" removes only the synced copy. */
export async function eraseServer(key: string, scope: "all" | "sync"): Promise<string | null> {
  const r = await cloudCall<{ ok?: boolean }>(key, "data/erase", { scope });
  if (!r.ok) return r.data.error ?? "NORTH's server could not be reached.";
  if (scope === "all") await cloudCall(key, "email/remove", {});
  return null;
}
function clearLocalKeys() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith("north.") && k !== "north.theme") localStorage.removeItem(k); sessionStorage.clear(); } catch { /* nothing kept */ }
}

export function KillTheData({ ws }: { ws: Workspace }) {
  const { wipeLocal, checkPassphrase, online } = useStore();
  const [open, setOpen] = useState(false);
  const [pack, setPack] = useState<Pack | null>(null);
  const [delivered, setDelivered] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [typed, setTyped] = useState("");
  const [pass, setPass] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [ack, setAck] = useState(false);
  const [phase, setPhase] = useState<"idle" | "wiping">("idle");
  const [err, setErr] = useState<string | null>(null);
  const linked = !!(ws.cloud?.key && ws.cloud.syncId);
  const reset = () => { setOpen(false); setPack(null); setDelivered([]); setSaved(false); setTyped(""); setPass(""); setAck(false); setErr(null); setPhase("idle"); };
  const done = [!!pack, !!pack, delivered.length > 0 && saved, false];
  const ready = done[2] && typed === "KILL" && pass.length > 0 && ack && phase === "idle";
  const start = async () => {
    setErr(null);
    if (!(await checkPassphrase(pass))) { setErr("That is not your NORTH passphrase."); audit("Kill The Data: wrong passphrase", "all", false); return; }
    setPhase("wiping");
    if (ws.cloud?.key) {
      if (!online) { setPhase("idle"); setErr("This device is offline, so your server copy can't be wiped. Connect and try again, or disconnect the server first."); return; }
      const e = await eraseServer(ws.cloud.key, "all");
      if (e) { setPhase("idle"); setErr(`Your server copy was not wiped: ${e} Nothing was deleted. Try again.`); audit("Kill The Data: server wipe failed", "server", false, e); return; }
    }
    setPass(""); setPack(null);
    clearLocalKeys();
    clearAudit();
    audit("Wiped all data", "all");
    await wipeLocal();
  };
  return (<>
    <button type="button" className="btn danger kd-open" data-testid="kill-open" onClick={() => setOpen(true)}>
      <span aria-hidden="true">🗑</span> <span><b>Kill the data</b><span className="small">Export everything, then delete it everywhere</span></span></button>
    <Modal open={open} onClose={() => { if (phase === "idle") reset(); }} title="Kill The Data" className="kd-dialog">
      <p className="kd-tag">Export everything. Protect it. Then wipe it all. <b>Permanently.</b></p>
      <div className="kd-grid" data-testid="kill-dialog">
        <div>
          <p className="kd-warn"><b>THIS ACTION IS PERMANENT</b></p>
          <p className="small">Before NORTH deletes your data, it exports full reports in Markdown, CSV and HTML: everything on this device{linked ? " and your server" : ""}. After you have them, the data is <b className="neg">securely and permanently wiped</b> with no recovery possible.</p>
          <ExportBox ws={ws} onPack={setPack} onDelivered={(how) => setDelivered((d) => d.includes(how) ? d : [...d, how])} />
        </div>
        <div>
          <h3 className="kd-h">Process overview</h3>
          <ol className="kd-steps" data-testid="kd-steps">
            {STEPS.map((s, k) => (
              <li key={s.t} className={done[k] ? "ok" : k === 3 ? "last" : ""} data-testid={`kd-step-${k + 1}`}>
                <span className="kd-n" aria-hidden="true">{done[k] ? "✓" : k + 1}</span>
                <span><b>{s.t}</b><span className="small muted">{s.s}</span></span>
                <span className="sr-only">{done[k] ? "done" : "not done"}</span>
              </li>))}
          </ol>
          {delivered.length > 0 && (
            <label className="check kd-saved"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} data-testid="kd-saved" />
              <span>I have the files{delivered.includes("email") ? " (the email arrived)" : ""} and I know the password.</span></label>)}
          <h3 className="kd-h">Confirm deletion</h3>
          <label className="field">Type KILL<input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" data-testid="kd-type" disabled={!done[2]} /></label>
          <label className="field">Your NORTH passphrase
            <span className="kd-pw"><input type={showPass ? "text" : "password"} value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" data-testid="kd-pass" disabled={!done[2]} placeholder="The one that unlocks NORTH" />
              <button type="button" className="btn ghost" aria-label={showPass ? "Hide passphrase" : "Show passphrase"} aria-pressed={showPass} onClick={() => setShowPass((s) => !s)}>{showPass ? "🙈" : "👁"}</button></span></label>
          <label className="check"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} data-testid="kd-ack" disabled={!done[2]} />
            <span>I understand this will <b className="neg">permanently delete all my data</b> with no recovery possible.</span></label>
          {!done[2] && <p className="small muted" data-testid="kd-locked">Wiping unlocks after step 3: download or email the files, then tick “I have the files”.</p>}
          {err && <p className="error" role="alert" data-testid="kd-err">{err}</p>}
          <div className="controls kd-final">
            <button type="button" className="btn" onClick={reset} disabled={phase !== "idle"}>Cancel</button>
            <button type="button" className="btn danger" data-testid="kd-start" disabled={!ready} onClick={() => void start()}>{phase === "wiping" ? "Wiping…" : "🛡 Start export & wipe"}</button>
          </div>
        </div>
      </div>
      <p className="small muted kd-foot">🛡 Your data is encrypted on this device and in transit. The export password is never saved.</p>
    </Modal>
  </>);
}

/** From a node in the data graph: wipe only this device or only the server copy, after a mini export. */
export function WipeSource({ ws, which, onClose }: { ws: Workspace; which: "device" | "server" | null; onClose: (msg?: string) => void }) {
  const { wipeLocal, dispatch } = useStore();
  const [delivered, setDelivered] = useState(false);
  const [saved, setSaved] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setDelivered(false); setSaved(false); setTyped(""); setErr(null); }, [which]);
  const go = async () => {
    setBusy(true); setErr(null);
    if (which === "server") {
      const e = await eraseServer(ws.cloud!.key, "sync");
      setBusy(false);
      audit("Wiped the server copy only", "server", !e, e ?? undefined);
      if (e) { setErr(e); return; }
      const { syncId: _gone, ...rest } = ws.cloud!;
      dispatch({ type: "patch", patch: { cloud: rest } });
      onClose("Your server copy was wiped and this device stopped syncing. This device still has all its data.");
      return;
    }
    audit("Wiped this device only", "device");
    await wipeLocal();
  };
  return (
    <Modal open={!!which} onClose={() => { if (!busy) onClose(); }} title={which === "server" ? "Wipe the server copy only?" : "Wipe this device only?"}>
      <p className="small">{which === "server"
        ? "The encrypted copy on your server is deleted and this device stops syncing. The data on this device stays."
        : "Everything NORTH keeps on this device is deleted, with the passphrase. Your server copy, if you have one, stays: link this device again to get it back."}</p>
      <p className="small"><b>First, a mini export:</b> choose a password and download the files.</p>
      <ExportBox ws={ws} mini onPack={() => undefined} onDelivered={() => setDelivered(true)} />
      {delivered && <label className="check"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} data-testid="ws-saved" /><span>I have the file and its password.</span></label>}
      <label className="field">Type WIPE to confirm<input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" data-testid="ws-type" disabled={!delivered || !saved} /></label>
      {err && <p className="error" role="alert">{err}</p>}
      <div className="controls">
        <button type="button" className="btn danger" data-testid="ws-go" disabled={!delivered || !saved || typed !== "WIPE" || busy} onClick={() => void go()}>{which === "server" ? "Wipe the server copy" : "Wipe this device"}</button>
        <button type="button" className="btn" onClick={() => onClose()} disabled={busy}>Cancel</button>
      </div>
    </Modal>
  );
}
