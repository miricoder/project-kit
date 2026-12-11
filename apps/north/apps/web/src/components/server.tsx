import { useState } from "react";
import { useStore } from "../store.tsx";
import { usd } from "../fmt.ts";
import { prettyTime } from "../time.ts";
import { Modal } from "./ui.tsx";
import type { Receipt } from "../sync.ts";

/** Sign in to the owner's private server, link this device, sync, and erase everything. */
export function ServerCard() {
  const { server, signInServer, serverHasData, linkThisDevice, syncNow, eraseAll, online } = useStore();
  const link = server.link;
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [choose, setChoose] = useState(false);
  const [erase, setErase] = useState(false);
  return (
    <section className="card" aria-labelledby="srv-h" data-syncs={server.count}>
      <h2 id="srv-h">Private server</h2>
      {!link ? (<>
        <p className="small muted">Optional. Connect to NORTH on your own computer (through Tailscale) to sync devices and use the local AI. Everything keeps working without it.</p>
        <form className="form-grid" style={{ marginTop: 8 }} aria-label="Sign in to the private server" onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setError(await signInServer(token)); setBusy(false); setToken("");
        }}>
          <label className="field">Enrollment token<input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} /></label>
          {error && <p role="alert" className="error">{error}</p>}
          <button className="btn primary" type="submit" disabled={busy || token.length < 16}>Sign in</button>
        </form>
      </>) : !link.linked ? (<>
        <p>Connected to <strong>{location.host}</strong>. This device is not linked yet, so nothing has been uploaded.</p>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="btn primary" type="button" disabled={busy} style={{ marginTop: 8 }} onClick={async () => {
          setBusy(true); setError(null);
          try { if (await serverHasData()) setChoose(true); else setError(await linkThisDevice("merge")); }
          catch { setError("The server could not be reached."); }
          setBusy(false);
        }}>Link this device</button>
        <Modal open={choose} onClose={() => setChoose(false)} title="Link this device">
          <p>The server already has a NORTH workspace (from another device).</p>
          <div className="grid" style={{ gap: 8 }}>
            <button className="btn primary" type="button" onClick={async () => { setChoose(false); setError(await linkThisDevice("server")); }}>Use the server's copy (recommended for a new device)</button>
            <button className="btn" type="button" onClick={async () => { setChoose(false); setError(await linkThisDevice("merge")); }}>Merge with this device's data</button>
          </div>
          <p className="small muted">“Use the server's copy” replaces what is on this device. “Merge” uploads this device's records; anything changed on both sides asks you which to keep.</p>
        </Modal>
      </>) : (<>
        <p><strong>Sync on</strong> · this device is linked to {location.host}.</p>
        <p className="small muted">{server.syncing ? "Syncing…" : link.lastSync ? `Last synced ${prettyTime(link.lastSync)}` : "Not synced yet"}{!online ? " · offline, changes wait on this device" : ""}</p>
        {server.error && <p role="alert" className="error">{server.error}</p>}
        <div className="controls" style={{ marginTop: 8 }}>
          <button className="btn" type="button" disabled={server.syncing} onClick={() => void syncNow()}>Sync now</button>
          <button className="btn ghost danger" type="button" onClick={() => setErase(true)}>Erase everything (server and devices)</button>
        </div>
        <EraseDialog open={erase} onClose={() => setErase(false)} erase={eraseAll} />
      </>)}
    </section>
  );
}

function EraseDialog({ open, onClose, erase }: { open: boolean; onClose: () => void; erase: (token: string) => Promise<string | null> }) {
  const [token, setToken] = useState(""), [typed, setTyped] = useState(""), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title="Erase everything">
      <p>This erases your NORTH workspace on the server, signs out every device and stops old devices from bringing data back. Each linked device clears itself when it next connects. You get a receipt.</p>
      <p className="small muted">Backups and exports you saved yourself are not reachable by NORTH. Consider downloading an encrypted backup first.</p>
      <label className="field">Enrollment token<input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} /></label>
      <label className="field">Type DELETE NORTH to confirm<input value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="btn danger" type="button" disabled={busy || typed !== "DELETE NORTH" || token.length < 16}
        onClick={async () => { setBusy(true); const err = await erase(token); setBusy(false); if (err) setError(err); else onClose(); }}>Erase everything</button>
    </Modal>
  );
}

export function ReceiptDialog({ receipt, onClose }: { receipt: Receipt | null; onClose: () => void }) {
  return (
    <Modal open={receipt !== null} onClose={onClose} title="Deletion receipt">
      {receipt && (<>
        <p>Status: <strong>{receipt.status.replace(/_/g, " ")}</strong> · {new Date(receipt.timestamp).toLocaleString()}</p>
        <p className="small muted">Operation {receipt.operationId}</p>
        <h3 style={{ fontSize: 15 }}>Verified counts on the server</h3>
        <ul className="list small">{Object.entries(receipt.verifiedCounts).map(([k, v]) => <li key={k}><span>{k}</span><span className="num">{v}</span></li>)}</ul>
        <p className="small">{receipt.keyRevocation}</p>
        {receipt.devices.pending.length > 0 && <p className="small">Devices that clear themselves when they next connect: {receipt.devices.pending.length}</p>}
        <p className="small">Server backups may hold data for {receipt.backups.retentionDays} more day(s), until {new Date(receipt.backups.expiresAt).toLocaleDateString()}.</p>
        <ul className="small muted">{receipt.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
        <button className="btn" type="button" onClick={() => {
          const url = URL.createObjectURL(new Blob([JSON.stringify(receipt, null, 2)], { type: "application/json" }));
          const a = document.createElement("a"); a.href = url; a.download = `north-deletion-receipt-${receipt.operationId}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        }}>Download receipt</button>
      </>)}
    </Modal>
  );
}

const show = (v: unknown) => {
  const o = v as { amountMinor?: number; postings?: Array<{ amountMinor: number }> } | null;
  if (!o) return "deleted";
  if (typeof o.amountMinor === "number") return usd(o.amountMinor);
  if (o.postings?.[0]) return usd(Math.abs(o.postings[0].amountMinor));
  return "changed";
};

/** Changes made on two devices to the same item: the owner chooses; nothing is overwritten silently. */
export function ConflictsCard() {
  const { server, resolve } = useStore();
  const list = server.link?.conflicts ?? [];
  if (!list.length) return null;
  return (
    <section className="card callout danger" aria-labelledby="cf-h">
      <h2 id="cf-h">Sync conflicts</h2>
      <p className="small muted">These were changed on this device and on another one. Choose which version to keep.</p>
      <ul className="list">
        {list.map((c) => (
          <li key={c.recordId}>
            <span className="grow"><strong>{c.label}</strong><br /><span className="small">This device: {show(c.mine)} · Server: {show(c.theirs)}</span></span>
            <span className="controls" style={{ gap: 6 }}>
              <button className="btn" type="button" onClick={() => void resolve(c.recordId, "mine")}>Keep this device's<span className="sr-only"> {c.label}</span></button>
              <button className="btn" type="button" onClick={() => void resolve(c.recordId, "theirs")}>Keep the server's<span className="sr-only"> {c.label}</span></button>
            </span>
          </li>))}
      </ul>
    </section>
  );
}
