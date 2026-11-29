import { useEffect, useState } from "react";
import type { Workspace as WS } from "@north/test-fixtures";
import { FIELD_TYPES, WIDGETS, tripCosts, type CustomModule, type FieldType, type Widget } from "@north/domain";
import { useStore } from "../store.tsx";
import { usd } from "../fmt.ts";
import { prettyDate } from "../time.ts";
import { Modal } from "../components/ui.tsx";
import { ImportCenter } from "../components/ImportCenter.tsx";
import { AiAnswer } from "../components/AiAnswer.tsx";
import { Gateway, UnavailableProvider, type AskResult } from "@north/ai";
import { createArchive, readArchive, restoreWorkspace } from "@north/storage";
import { ENGINE_VERSION } from "@north/domain";
import { story } from "../derive.ts";
import { todayISO } from "../time.ts";

const amountOf = (postings: Array<{ amountMinor: number }>) => postings.reduce((s, p) => s + p.amountMinor, 0) || postings[0]?.amountMinor || 0;

export function Workspace({ ws, focusId, onQuickAdd }: { ws: WS; focusId: string | null; onQuickAdd: () => void }) {
  const { dispatch } = useStore();
  const [newModule, setNewModule] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  useEffect(() => { if (focusId) document.getElementById(`rec-${focusId}`)?.scrollIntoView({ block: "center" }); }, [focusId]);
  const txns = [...ws.transactions].filter((t) => t.type !== "opening-balance").sort((a, b) => (a.date < b.date ? 1 : -1));

  return (
    <div className="grid" data-testid="view-workspace">
      <section className="card" aria-label="Workspace summary">
        <div className="controls" style={{ justifyContent: "space-between" }}>
          <div>
            <span className="kicker">Workspace</span>
            <p data-testid="primary-total-workspace" style={{ fontSize: 20, fontWeight: 700 }}>
              {txns.length} transactions · {ws.rules.length} commitments · {ws.trips.length} trips · {ws.modules.length} modules
            </p>
            {ws.demo && <p className="small muted">Synthetic demo workspace — every name and amount is invented.</p>}
          </div>
          <div className="controls">
            <button className="btn primary" type="button" onClick={onQuickAdd}>Add transaction</button>
            <button className="btn" type="button" onClick={() => setNewModule(true)}>New module</button>
          </div>
        </div>
      </section>

      <div className="grid g2">
        <section className="card" aria-labelledby="exp-h">
          <h2 id="exp-h">Expense manager</h2>
          <ul className="list">
            {txns.slice(0, 12).map((t) => (
              <li key={t.id} id={`rec-${t.id}`} className={focusId === t.id ? "highlight" : undefined}>
                <span className="grow"><strong>{t.payee ?? t.type}</strong><br /><span className="small muted">{prettyDate(t.date, true)} · {t.type}{t.category ? ` · ${t.category}` : ""}</span></span>
                <span className={`num ${t.type === "income" ? "pos" : ""}`}>{usd(Math.abs(amountOf(t.postings)))}</span>
                <button type="button" className="btn ghost danger" aria-label={`Delete ${t.payee ?? t.type} on ${prettyDate(t.date)}`} onClick={() => setConfirmDelete(t.id)}>Delete</button>
              </li>))}
            {!txns.length && <li className="muted">No transactions yet. Use Add transaction.</li>}
          </ul>
        </section>

        <section className="card" aria-labelledby="com-h">
          <h2 id="com-h">Recurring commitments &amp; income</h2>
          <ul className="list">
            {ws.rules.map((r) => (
              <li key={r.id} id={`rec-${r.id}`} className={focusId === r.id ? "highlight" : undefined}>
                <span className="grow"><strong>{r.name ?? r.id}</strong><br />
                  <span className="small muted">{r.schedule.type === "monthly" ? `monthly, day ${r.schedule.day}` : r.schedule.type === "every-n-days" ? `every ${r.schedule.interval} days` : r.schedule.type === "once" ? `once, ${prettyDate(r.schedule.date, true)}` : "daily"} · <span className={`badge ${r.certainty === "committed" ? "committed" : "estimate"}`}>{r.certainty}</span></span></span>
                <span className={`num ${r.kind === "income" ? "pos" : ""}`}>{r.kind === "income" ? "+" : ""}{usd(r.amountMinor)}</span>
                <button type="button" className="btn" aria-pressed={r.status === "paused"} onClick={() => dispatch({ type: "toggle-rule", id: r.id })}>{r.status === "paused" ? "Resume" : "Pause"}<span className="sr-only"> {r.name}</span></button>
              </li>))}
            {!ws.rules.length && <li className="muted">No commitments yet.</li>}
          </ul>
        </section>
      </div>

      <section className="card" aria-labelledby="trip-h">
        <h2 id="trip-h">Trips</h2>
        <div className="grid g3">
          {ws.trips.map((t) => {
            const total = tripCosts(t).reduce((s, c) => s + c.amountMinor, 0);
            return (
              <article key={t.id} id={`rec-${t.id}`} className={`metric${focusId === t.id ? " highlight" : ""}`}>
                <small>{t.status}{t.optional ? " · optional" : ""}</small>
                <strong>{t.name}</strong>
                <span className="num">{usd(total)} · {t.party} traveler{t.party > 1 ? "s" : ""}</span>
                {t.stays.map((s) => (
                  <label key={s.id} className="field">Check-out in {s.city} ({prettyDate(s.checkIn)} in)
                    <input type="date" value={s.checkOut} min={s.checkIn} onChange={(e) => e.target.value && dispatch({ type: "set-stay-checkout", tripId: t.id, stayId: s.id, checkOut: e.target.value })} />
                  </label>))}
                <label className="check"><input type="checkbox" checked={t.optional} onChange={() => dispatch({ type: "toggle-trip-optional", id: t.id })} /> Optional (excluded by “Skip optional trips”)</label>
              </article>);
          })}
          {!ws.trips.length && <p className="muted">No trips yet.</p>}
        </div>
      </section>

      <section aria-labelledby="mod-h" className="grid">
        <h2 id="mod-h" style={{ fontSize: 17 }}>Custom modules</h2>
        {ws.modules.length === 0 && <p className="muted">No custom modules yet. Modules are typed fields and widgets — never scripts.</p>}
        <div className="grid g2">{ws.modules.map((m) => <ModuleCard key={m.id} m={m} highlight={focusId === m.id} />)}</div>
      </section>

      <div className="grid g3">
        <Assistant ws={ws} />
        <ImportCenter ws={ws} />
        <section className="card" aria-labelledby="priv-h"><h2 id="priv-h">Data &amp; privacy</h2>
          <p className="muted">Everything is encrypted on this device. Sync is off.</p>
          <BackupRestore ws={ws} />
          <WipeLocal />
        </section>
      </div>

      <Modal open={confirmDelete !== null} onClose={() => setConfirmDelete(null)} title="Delete this transaction?">
        <p>This removes it from the ledger and every forecast. It cannot be undone.</p>
        <div className="controls">
          <button className="btn danger" type="button" onClick={() => { if (confirmDelete) dispatch({ type: "delete-transaction", id: confirmDelete }); setConfirmDelete(null); }}>Delete</button>
          <button className="btn" type="button" onClick={() => setConfirmDelete(null)}>Cancel</button>
        </div>
      </Modal>
      <NewModule open={newModule} onClose={() => setNewModule(false)} />
    </div>
  );
}

function download(bytes: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type })); const a = document.createElement("a");
  a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function BackupRestore({ ws }: { ws: WS }) {
  const { dispatch } = useStore();
  const [pass, setPass] = useState("");
  const [mode, setMode] = useState<"merge" | "replace" | "">("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const backup = async () => download((await createArchive(ws as never, pass, { engineVersion: ENGINE_VERSION })) as BlobPart, `north-backup-${todayISO()}.north`, "application/octet-stream");
  return (
    <div className="grid" style={{ gap: 8, margin: "10px 0" }}>
      <label className="field">Backup passphrase<input type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} /></label>
      <button className="btn" type="button" disabled={pass.length < 10} onClick={() => backup().then(() => setMsg({ ok: true, text: "Encrypted backup saved to this device." }), (e: Error) => setMsg({ ok: false, text: e.message }))}>Download encrypted backup</button>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}><legend className="small muted">Restore mode</legend>
        <label className="check"><input type="radio" name="mode" checked={mode === "merge"} onChange={() => setMode("merge")} /> Merge (keep current records)</label>
        <label className="check"><input type="radio" name="mode" checked={mode === "replace"} onChange={() => setMode("replace")} /> Replace current workspace</label>
      </fieldset>
      <label className="field">Restore from a .north file
        <input type="file" accept=".north" disabled={!mode || pass.length < 10} onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = "";
          if (!f || !mode) return;
          const r = await readArchive(new Uint8Array(await f.arrayBuffer()), pass);
          if (!r.ok) { setMsg({ ok: false, text: r.reason }); return; }
          try {
            const next = await restoreWorkspace(ws as never, r, { mode, backup });
            dispatch({ type: "replace-workspace", ws: next as unknown as WS });
            setMsg({ ok: true, text: `Restored ${Object.entries(r.manifest.counts).map(([k, v]) => `${v} ${k}`).join(", ")} (${mode}). A pre-restore backup was downloaded first.` });
          } catch (err) { setMsg({ ok: false, text: (err as Error).message }); }
        }} /></label>
      {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "pos small" : "error"}>{msg.text}</p>}
    </div>
  );
}

function WipeLocal() {
  const { wipeLocal } = useStore();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  return (<>
    <button className="btn danger" type="button" onClick={() => setOpen(true)}>Clear this device</button>
    <Modal open={open} onClose={() => setOpen(false)} title="Clear all NORTH data on this device">
      <p>This deletes the local workspace on this device. Exports you saved elsewhere are not affected.</p>
      <label className="field">Type DELETE to confirm<input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" /></label>
      <button className="btn danger" type="button" disabled={typed !== "DELETE"} onClick={() => { void wipeLocal(); setOpen(false); }}>Clear device</button>
    </Modal>
  </>);
}

interface FieldDraft { label: string; type: FieldType; options: string }

function NewModule({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { createModule } = useStore();
  const [name, setName] = useState("");
  const [fields, setFields] = useState<FieldDraft[]>([{ label: "", type: "text", options: "" }]);
  const [widgets, setWidgets] = useState<Widget[]>(["table"]);
  const [pinned, setPinned] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const reset = () => { setName(""); setFields([{ label: "", type: "text", options: "" }]); setWidgets(["table"]); setPinned(false); setErrors([]); };
  return (
    <Modal open={open} onClose={() => { reset(); onClose(); }} title="New module">
      <form aria-label="New module" className="grid" style={{ gap: 12 }} onSubmit={(e) => {
        e.preventDefault();
        const errs = createModule({ name, fields: fields.map((f) => ({ label: f.label, type: f.type, ...(f.type === "select" ? { options: f.options.split(",").map((o) => o.trim()).filter(Boolean) } : {}) })), widgets, pinned });
        if (errs) setErrors(errs); else { reset(); onClose(); }
      }}>
        <label className="field">Module name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></label>
        {fields.map((f, i) => (
          <div key={i} className="form-grid">
            <label className="field">{`Field ${i + 1} label`}<input value={f.label} onChange={(e) => setFields(fields.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} maxLength={40} /></label>
            <label className="field">{`Field ${i + 1} type`}<select value={f.type} onChange={(e) => setFields(fields.map((x, j) => j === i ? { ...x, type: e.target.value as FieldType } : x))}>{FIELD_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
            {f.type === "select" && <label className="field">{`Field ${i + 1} options (comma-separated)`}<input value={f.options} onChange={(e) => setFields(fields.map((x, j) => j === i ? { ...x, options: e.target.value } : x))} /></label>}
          </div>))}
        <button className="btn" type="button" onClick={() => setFields([...fields, { label: "", type: "text", options: "" }])} disabled={fields.length >= 20}>Add field</button>
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}><legend className="small muted">Widgets</legend>
          {WIDGETS.map((w) => <label key={w} className="check" style={{ marginRight: 16 }}><input type="checkbox" aria-label={`${w[0]!.toUpperCase()}${w.slice(1)} widget`} checked={widgets.includes(w)} onChange={(e) => setWidgets(e.target.checked ? [...widgets, w] : widgets.filter((x) => x !== w))} /> {w}</label>)}
        </fieldset>
        <label className="check"><input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} /> Pin to navigation</label>
        {errors.length > 0 && <div role="alert" className="error"><ul>{errors.map((e) => <li key={e}>{e}</li>)}</ul></div>}
        <button className="btn primary" type="submit">Create module</button>
      </form>
    </Modal>
  );
}

function ModuleCard({ m, highlight }: { m: CustomModule; highlight: boolean }) {
  const { addModuleRecord, dispatch } = useStore();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<string[]>([]);
  const numeric = m.fields.filter((f) => f.type === "number" || f.type === "money");
  return (
    <article className={`card${highlight ? " highlight" : ""}`} data-testid="custom-module-card" id={`rec-${m.id}`} aria-labelledby={`m-${m.id}`}>
      <div className="controls" style={{ justifyContent: "space-between" }}>
        <h3 id={`m-${m.id}`}>{m.name}</h3>
        <button type="button" className="btn ghost danger" onClick={() => dispatch({ type: "delete-module", id: m.id })}>Remove<span className="sr-only"> module {m.name}</span></button>
      </div>
      {m.widgets.includes("metric") && numeric.length > 0 && (
        <div className="grid g2" style={{ margin: "10px 0" }}>{numeric.map((f) => {
          const total = m.records.reduce((s, r) => s + (typeof r[f.key] === "number" ? (r[f.key] as number) : 0), 0);
          return <div className="metric" key={f.key}><small>Total {f.label}</small><b>{f.type === "money" ? usd(total) : total.toLocaleString("en-US")}</b></div>;
        })}</div>)}
      {m.widgets.includes("table") || m.widgets.includes("checklist") || m.widgets.includes("timeline") ? (
        <div className="tablewrap" style={{ margin: "10px 0" }}><table><thead><tr>{m.fields.map((f) => <th key={f.key} scope="col">{f.label}</th>)}</tr></thead>
          <tbody>{m.records.map((r, i) => <tr key={i}>{m.fields.map((f) => <td key={f.key}>{f.type === "money" && typeof r[f.key] === "number" ? usd(r[f.key] as number) : String(r[f.key] ?? "")}</td>)}</tr>)}
            {!m.records.length && <tr><td colSpan={m.fields.length} className="muted">No entries yet.</td></tr>}</tbody></table></div>) : null}
      <form aria-label={`Add entry to ${m.name}`} className="form-grid" onSubmit={(e) => {
        e.preventDefault();
        const errs = addModuleRecord(m, draft);
        if (errs) setErrors(errs); else { setDraft({}); setErrors([]); }
      }}>
        {m.fields.map((f) => (
          <label key={f.key} className="field">{f.label}
            {f.type === "select" ? <select value={draft[f.key] ?? ""} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}><option value="">—</option>{f.options?.map((o) => <option key={o}>{o}</option>)}</select>
              : f.type === "checkbox" ? <input type="checkbox" checked={draft[f.key] === "true"} onChange={(e) => setDraft({ ...draft, [f.key]: String(e.target.checked) })} />
              : <input type={f.type === "date" ? "date" : "text"} inputMode={f.type === "number" || f.type === "money" ? "decimal" : undefined} value={draft[f.key] ?? ""} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />}
          </label>))}
        {errors.length > 0 && <p role="alert" className="error">{errors.join("; ")}</p>}
        <button className="btn" type="submit">Add entry</button>
      </form>
    </article>
  );
}

/** The browser has no model: answers come from the deterministic engine until a local Ollama is reachable via the API. */
function Assistant({ ws }: { ws: WS }) {
  const [q, setQ] = useState("");
  const [answer, setAnswer] = useState<AskResult | null>(null);
  const ask = async () => {
    const s = story(ws, todayISO());
    const g = new Gateway({ local: new UnavailableProvider(), secrets: [], sideEffects: { wipe: () => undefined, exportAll: () => undefined, egress: () => undefined, mutate: () => undefined } });
    setAnswer(await g.ask(q || "Explain my forecast", {
      revision: 0, today: todayISO(), untrusted: [],
      rules: ws.rules.map((r) => ({ id: r.id, name: r.name ?? r.id, amountMinor: r.amountMinor })),
      transactions: ws.transactions.slice(-50).map((t) => ({ id: t.id, payee: t.payee ?? "", amountMinor: t.postings[0]?.amountMinor ?? 0, category: t.category ?? "" })),
      forecast: { netMinor: s.projectedNet, reserveBreach: s.reserveBreach?.date ?? null, livingPerDayMinor: ws.livingPerDayMinor },
    }));
  };
  return (
    <section className="card" aria-labelledby="ai-h"><h2 id="ai-h">AI assistant</h2>
      <p className="muted small">Local AI (Ollama · Qwen) runs on your private server. Proposals always show a diff and need your approval; it can never wipe, export or send data.</p>
      <form className="grid" style={{ gap: 8, marginTop: 8 }} onSubmit={(e) => { e.preventDefault(); void ask(); }}>
        <label className="field">Ask NORTH<input value={q} maxLength={4000} onChange={(e) => setQ(e.target.value)} placeholder="Explain my forecast" /></label>
        <button className="btn" type="submit">Ask</button>
      </form>
      {answer && <div style={{ marginTop: 10 }}><AiAnswer text={answer.text} source={answer.source} status={answer.status} /></div>}
    </section>
  );
}
