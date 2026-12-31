import { Tip } from "../components/Tip.tsx";
import { useEffect, useState } from "react";
import { emptyWorkspace, type Workspace as WS } from "@north/test-fixtures";
import { FIELD_TYPES, WIDGETS, tripCosts, type CustomModule, type FieldType, type Widget } from "@north/domain";
import { useStore } from "../store.tsx";
import { usd } from "../fmt.ts";
import { prettyDate } from "../time.ts";
import { Icon, Modal } from "../components/ui.tsx";
import { ImportCenter } from "../components/ImportCenter.tsx";
import { ReconcileCard } from "../components/Reconcile.tsx";
import { AccountsEditor, CommitmentsEditor } from "../components/editors.tsx";
import { openMoney, takeMoney, type MoneyTab } from "../moneyNav.ts";
import { api } from "../sync.ts";
import { fnv64 } from "@north/domain";
import { AiAnswer } from "../components/AiAnswer.tsx";
import { Gateway, UnavailableProvider, type AskResult, type Command as AiCommand } from "@north/ai";
import { createArchive, readArchive, restoreWorkspace } from "@north/storage";
import { ENGINE_VERSION } from "@north/domain";
import { noteBackup } from "../components/DataGraph.tsx";
import { story } from "../derive.ts";
import { answerLocally } from "../answer.ts";
import { todayISO } from "../time.ts";
import { isEmptyWorkspace, scrollToWhenReady } from "../scrollTo.ts";

const amountOf = (postings: Array<{ amountMinor: number }>) => postings.reduce((s, p) => s + p.amountMinor, 0) || postings[0]?.amountMinor || 0;

const TABS: Array<{ id: MoneyTab; label: string }> = [
  { id: "transactions", label: "Transactions" }, { id: "commitments", label: "Commitments" }, { id: "accounts", label: "Accounts" }, { id: "import", label: "Import" },
];

/**
 * Compass's Money section (slice 93, Task 1): the money records that lived in Workspace, in four tabs —
 * transactions, recurring commitments and income, accounts and balances, import and export. Adding income
 * or an expense is one tap from the top. Trips and Schengen stays moved to Plan → Trips.
 */
export function MoneyHub({ ws, focusId, onQuickAdd }: { ws: WS; focusId: string | null; onQuickAdd: () => void }) {
  const { dispatch } = useStore();
  const empty = isEmptyWorkspace(ws);
  const [tab, setTab] = useState<MoneyTab>(empty ? "import" : "transactions");
  const [all, setAll] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const txns = [...ws.transactions].filter((t) => t.type !== "opening-balance").sort((a, b) => (a.date < b.date ? 1 : -1));
  // A link from elsewhere (Get started, Review trip costs, search) picks the tab and the heading to show.
  useEffect(() => {
    const take = () => { const p = takeMoney(); if (!p) return; setTab(p.tab); scrollToWhenReady(p.anchor ?? "money-h"); };
    take();
    addEventListener("north-money", take);
    return () => removeEventListener("north-money", take);
  }, []);
  useEffect(() => {
    if (!focusId) return;
    const i = txns.findIndex((t) => t.id === focusId);
    if (i >= 0) { setTab("transactions"); if (i >= 12) setAll(true); }
    else if (ws.rules.some((r) => r.id === focusId)) setTab("commitments");
    else return;
    scrollToWhenReady(`rec-${focusId}`);
  }, [focusId]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = all ? txns : txns.slice(0, 12);
  const income = txns.filter((t) => t.type === "income").length;
  return (
    <section className="card money-hub" aria-labelledby="money-h" data-testid="money-hub">
      <div className="money-hub-top">
        <div>
          <h2 id="money-h" style={{ margin: 0 }}>Money</h2>
          <p className="small muted" data-testid="money-summary" style={{ margin: "2px 0 0" }}>{txns.length} transactions · {ws.rules.length} commitments · {ws.accounts.length} accounts</p>
          {ws.lastImport?.reviewed && <p className="small muted">Last import: {ws.lastImport.file} on {new Date(ws.lastImport.at).toLocaleString()} · reviewed</p>}
        </div>
        <button className="btn primary" type="button" onClick={onQuickAdd} data-testid="money-add"><Icon.plus />Add income or expense</button>
      </div>
      {ws.demo && <p className="small muted" style={{ margin: "6px 0 0" }}>Synthetic demo workspace — every name and amount is invented.</p>}
      <div className="money-tabs" role="tablist" aria-label="Money records">
        {TABS.map((t, i) => <button key={t.id} type="button" role="tab" id={`money-tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`money-panel-${t.id}`} tabIndex={tab === t.id ? 0 : -1}
          onClick={() => setTab(t.id)}
          onKeyDown={(e) => {   // one Tab stop; arrows, Home and End move between tabs (WAI-ARIA tabs pattern)
            const k = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : null;
            if (k === null) return;
            e.preventDefault();
            const next = TABS[(k + TABS.length) % TABS.length]!;
            setTab(next.id);
            document.getElementById(`money-tab-${next.id}`)?.focus();
          }}>{t.label}</button>)}
      </div>
      <div role="tabpanel" id={`money-panel-${tab}`} aria-labelledby={`money-tab-${tab}`} className="money-panel">
        {tab === "transactions" && <>
          <section aria-labelledby="exp-h">
            <h3 id="exp-h" className="money-sub">Transactions <span className="small muted">· {income} income</span></h3>
            <ul className="list">
              {shown.map((t) => (
                <li key={t.id} id={`rec-${t.id}`} className={focusId === t.id ? "highlight" : undefined}>
                  <span className="grow"><strong>{t.payee ?? t.type}</strong><br /><span className="small muted">{prettyDate(t.date, true)} · {t.type}{t.category ? ` · ${t.category}` : ""}</span></span>
                  <span className={`num ${t.type === "income" ? "pos" : ""}`}>{usd(Math.abs(amountOf(t.postings)))}</span>
                  <button type="button" className="btn ghost danger" aria-label={`Delete ${t.payee ?? t.type} on ${prettyDate(t.date)}`} onClick={() => setConfirmDelete(t.id)}>Delete</button>
                </li>))}
              {!txns.length && <li className="muted">No transactions yet. Tap Add income or expense, or import a file.</li>}
            </ul>
            {txns.length > 12 && <button type="button" className="btn ghost" onClick={() => setAll((x) => !x)}>{all ? "Show the latest 12" : `Show all ${txns.length}`}</button>}
          </section>
          <ReconcileCard ws={ws} />
        </>}
        {tab === "commitments" && <CommitmentsEditor ws={ws} focusId={focusId} />}
        {tab === "accounts" && <AccountsEditor key={ws.accounts.map((a) => a.id).join() + ws.transactions.filter((t) => t.type === "opening-balance").map((t) => t.id + t.postings[0]?.amountMinor).join()} ws={ws} />}
        {tab === "import" && <><ImportSummary ws={ws} onDone={() => setTab("transactions")} /><ImportCenter ws={ws} /></>}
      </div>
      <Modal open={confirmDelete !== null} onClose={() => setConfirmDelete(null)} title="Delete this transaction?">
        <p>This removes it from the ledger and every forecast. It cannot be undone.</p>
        <div className="controls">
          <button className="btn danger" type="button" onClick={() => { if (confirmDelete) dispatch({ type: "delete-transaction", id: confirmDelete }); setConfirmDelete(null); }}>Delete</button>
          <button className="btn" type="button" onClick={() => setConfirmDelete(null)}>Cancel</button>
        </div>
      </Modal>
    </section>
  );
}

/** Ask NORTH and custom modules, under Money on Compass (they lived on Workspace). */
export function MoneyExtras({ ws, focusId }: { ws: WS; focusId: string | null }) {
  const [newModule, setNewModule] = useState(false);
  const focusMod = !!focusId && ws.modules.some((m) => m.id === focusId);
  useEffect(() => { if (focusMod) scrollToWhenReady(`rec-${focusId}`); }, [focusId, focusMod]);
  return (<>
    <Assistant ws={ws} />
    <details className="card money-modules" open={focusMod || ws.modules.length > 0 || undefined} data-testid="money-modules">
      <summary><span id="mod-h" className="money-sub">Custom modules</span> <span className="small muted">· {ws.modules.length}</span></summary>
      {ws.modules.length === 0 && <p className="muted">No custom modules yet. Modules are typed fields and widgets — never scripts.</p>}
      <div className="grid g2">{ws.modules.map((m) => <ModuleCard key={m.id} m={m} highlight={focusId === m.id} />)}</div>
      <button className="btn" type="button" style={{ marginTop: 10 }} onClick={() => setNewModule(true)}>New module</button>
      <NewModule open={newModule} onClose={() => setNewModule(false)} />
    </details>
  </>);
}

function download(bytes: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type })); const a = document.createElement("a");
  a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function BackupRestore({ ws }: { ws: WS }) {
  const { dispatch } = useStore();
  const [pass, setPass] = useState("");
  const [mode, setMode] = useState<"merge" | "replace" | "">("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const backup = async () => download((await createArchive(ws as never, pass, { engineVersion: ENGINE_VERSION })) as BlobPart, `north-backup-${todayISO()}.north`, "application/octet-stream");
  return (
    <div className="grid" id="backup-box" style={{ gap: 8, margin: "10px 0" }}>
      <label className="field">Backup passphrase<input type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} /></label>
      <button className="btn" type="button" disabled={pass.length < 10} onClick={() => backup().then(() => { noteBackup(); setMsg({ ok: true, text: "Encrypted backup saved to this device." }); }, (e: Error) => setMsg({ ok: false, text: e.message }))}>Download encrypted backup</button>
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
          // Slice 85: an emailed windows file holds only windows and plans; restoring it here could replace the whole workspace.
          if ((r.data as { kind?: unknown }).kind === "north-windows") { setMsg({ ok: false, text: "This is an emailed windows file. Use Restore windows from an email above: it only adds windows and plans." }); return; }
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

/**
 * Clearing data (owner bug report 2026-12-07: clearing the device also erased every plan).
 * Plans are daily data, separate from imported finances, so the safe choice comes first:
 * reset the finance workspace and keep the plans. Erasing everything says exactly what is lost
 * and asks for a backup (or a deliberate "I don't need them") before it runs.
 */
export function WipeLocal({ ws }: { ws: WS }) {
  const { wipeLocal, dispatch } = useStore();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"finance" | "all">("finance");
  const [typed, setTyped] = useState("");
  const [ack, setAck] = useState(false);
  const plans = (ws.planItems ?? []).length;
  const close = () => { setOpen(false); setTyped(""); setAck(false); setMode("finance"); };
  const counts = `${ws.transactions.length} transactions, ${ws.rules.length} commitments, ${ws.trips.length} trips, ${ws.accounts.length} accounts`;
  return (<>
    <button className="btn danger" type="button" onClick={() => setOpen(true)}>Clear data…</button>
    <Modal open={open} onClose={close} title="Clear NORTH data">
      <fieldset className="plan-places" style={{ display: "grid", gap: 10 }}>
        <legend className="small muted">What should be cleared?</legend>
        <label className="check"><input type="radio" name="clear-mode" checked={mode === "finance"} onChange={() => setMode("finance")} />
          <span><strong>Finance data only — keep my plans</strong><br /><span className="small muted">Removes {counts}. Your {plans} plan{plans === 1 ? "" : "s"}, windows and {(ws.goals ?? []).length} goals stay, with the same passphrase.</span></span></label>
        <label className="check"><input type="radio" name="clear-mode" checked={mode === "all"} onChange={() => setMode("all")} />
          <span><strong>Everything on this device, including plans</strong><br /><span className="small muted">Removes {counts}, <strong>{plans} plan{plans === 1 ? "" : "s"}</strong> and the passphrase. This cannot be undone.</span></span></label>
      </fieldset>
      {mode === "all" && <label className="check" style={{ marginTop: 10 }}><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
        <span>I downloaded an encrypted backup (Data &amp; privacy → Download encrypted backup), or I don't need these {plans} plans.</span></label>}
      <label className="field" style={{ marginTop: 10 }}>Type DELETE to confirm<input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" /></label>
      <div className="controls" style={{ marginTop: 10 }}>
        {mode === "finance"
          ? <button className="btn danger" type="button" disabled={typed !== "DELETE"} onClick={() => {
              dispatch({ type: "replace-workspace", ws: { ...emptyWorkspace(new Date().toISOString()), name: ws.name, planItems: ws.planItems ?? [], planPages: ws.planPages ?? [], goals: ws.goals ?? [], windows: ws.windows ?? [], routines: ws.routines ?? [], ...(ws.cloud ? { cloud: ws.cloud } : {}) } });
              close();
            }}>Clear finance data, keep plans</button>
          : <button className="btn danger" type="button" disabled={typed !== "DELETE" || (plans > 0 && !ack)} onClick={() => { void wipeLocal(); close(); }}>Erase everything</button>}
        <button className="btn" type="button" onClick={close}>Cancel</button>
      </div>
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

/** Uses the local model on the owner's server when this device is linked and online; otherwise the deterministic engine. */
function Assistant({ ws }: { ws: WS }) {
  const { server, online, dispatch } = useStore();
  const [q, setQ] = useState("");
  const [answer, setAnswer] = useState<AskResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const revisionOf = (w: WS) => parseInt(fnv64(JSON.stringify([w.rules.map((r) => [r.id, r.amountMinor]), w.transactions.map((t) => [t.id, t.category ?? ""])])).slice(0, 12), 16);
  const context = () => {
    const s = story(ws, todayISO());
    return {
      revision: revisionOf(ws), today: todayISO(), untrusted: [],
      rules: ws.rules.slice(0, 500).map((r) => ({ id: r.id, name: (r.name ?? r.id).slice(0, 120), amountMinor: r.amountMinor })),
      transactions: ws.transactions.slice(-200).map((t) => ({ id: t.id, payee: (t.payee ?? "").slice(0, 200), amountMinor: t.postings[0]?.amountMinor ?? 0, category: (t.category ?? "").slice(0, 40) })),
      forecast: { netMinor: s.projectedNet, reserveBreach: s.reserveBreach?.date ?? null, livingPerDayMinor: ws.livingPerDayMinor },
    };
  };
  const ask = async () => {
    setError(null);
    const question = q || "Explain my forecast";
    const link = server.link;
    if (link?.linked && online) {
      try { setAnswer(await api<AskResult>(link.csrf, "POST", "/v1/ai/proposals", { question, context: context() })); return; }
      catch { setError("The server's AI could not be reached; showing the built-in explanation."); }
    }
    // No model here: answer the question that was asked from the workspace (owner-only actions stay refused).
    const g = new Gateway({ local: new UnavailableProvider(), secrets: [], sideEffects: { wipe: () => undefined, exportAll: () => undefined, egress: () => undefined, mutate: () => undefined } });
    const guarded = await g.ask(question, context());
    if (guarded.code === "BLOCKED") { setAnswer(guarded); return; }
    const local = answerLocally(ws, todayISO(), question);
    setAnswer({ ...guarded, text: local.text, status: local.topic === "unknown" ? "No AI model connected" : "Answered from your data" });
  };
  const approve = async () => {
    const p = answer?.proposal, link = server.link;
    if (!p || !link) return;
    try {
      const r = await api<{ commands: AiCommand[] }>(link.csrf, "POST", `/v1/ai/proposals/${p.id}/apply`, { currentRevision: revisionOf(ws), approved: true });
      let rules = ws.rules, transactions = ws.transactions;
      for (const c of r.commands) {
        if (c.type === "set-rule-amount") rules = rules.map((x) => (x.id === c.ruleId ? { ...x, amountMinor: c.amountMinor } : x));
        else transactions = transactions.map((x) => (x.id === c.transactionId ? { ...x, category: c.category } : x));
      }
      dispatch({ type: "patch", patch: { rules, transactions } });
      setAnswer(null); setQ("");
    } catch { setError("Not applied: your data changed since this suggestion. Ask again for a fresh one."); }
  };
  const nameOf = (d: { ruleId?: string; transactionId?: string }) => d.ruleId ? ws.rules.find((r) => r.id === d.ruleId)?.name ?? d.ruleId : ws.transactions.find((t) => t.id === d.transactionId)?.payee ?? d.transactionId;
  const fmt = (v: number | string) => (typeof v === "number" ? usd(v) : v);
  return (
    <section className="card" aria-labelledby="ai-h"><h2><span id="ai-h">Ask NORTH</span> <Tip id="ask-north">Questions about your money, trips and forecast, answered from your data. For prices use <b>Ask Claude</b>; to sort uploaded costs use the <b>📱 on-phone assistant</b>.</Tip></h2>
      <p className="muted small">{server.link?.linked ? "Uses the local AI on your server when it is reachable; otherwise NORTH answers from your data." : "No AI model is connected, so NORTH answers from your data: balances, Schengen, trips, spending, bills, income, reserve and forecast."} Suggestions show before and after, and change nothing until you approve. It can never wipe, export or send data.</p>
      <form className="grid" style={{ gap: 8, marginTop: 8 }} onSubmit={(e) => { e.preventDefault(); void ask(); }}>
        <label className="field">Ask NORTH<input value={q} maxLength={4000} onChange={(e) => setQ(e.target.value)} placeholder="Explain my forecast" /></label>
        <button className="btn" type="submit">Ask</button>
      </form>
      {error && <p role="alert" className="error" style={{ marginTop: 8 }}>{error}</p>}
      {answer && <div style={{ marginTop: 10 }}>
        <AiAnswer text={answer.text} source={answer.source} status={answer.source === "model" ? "Local AI" : answer.status} />
        {answer.proposal && (<div className="grid" style={{ gap: 6, marginTop: 8 }}>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{answer.proposal.diff.map((d, i) => <li key={i}>{nameOf(d)}: {fmt(d.from)} → {fmt(d.to)}</li>)}</ul>
          <div className="controls"><button className="btn primary" type="button" onClick={() => void approve()}>Approve change</button>
            <button className="btn" type="button" onClick={() => setAnswer(null)}>Dismiss</button></div>
        </div>)}
      </div>}
    </section>
  );
}

export function RenameWorkspace({ ws }: { ws: WS }) {
  const { dispatch } = useStore();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(ws.name ?? "My workspace");
  const [error, setError] = useState<string | null>(null);
  return (<>
    <button className="btn" type="button" onClick={() => { setName(ws.name ?? "My workspace"); setOpen(true); }}>Rename workspace</button>
    <Modal open={open} onClose={() => setOpen(false)} title="Rename workspace">
      <form className="grid" style={{ gap: 10 }} aria-label="Rename workspace" onSubmit={(e) => {
        e.preventDefault();
        const n = name.replace(/[<>\u0000-\u001f]/g, "").trim().slice(0, 60);
        if (!n) { setError("Give it a name"); return; }
        dispatch({ type: "patch", patch: { name: n } }); setOpen(false); setError(null);
      }}>
        <label className="field">Workspace name<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
        <p className="small muted">Shown at the top of every screen, so you can tell this device's workspace apart from others.</p>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="btn primary" type="submit">Save</button>
      </form>
    </Modal>
  </>);
}

/** After an import: what came in, what to check, and where to review, until the owner marks it reviewed. */
function ImportSummary({ ws, onDone }: { ws: WS; onDone: () => void }) {
  const { dispatch } = useStore();
  const li = ws.lastImport;
  if (!li || li.reviewed) return null;
  const n = li.warnings.length;
  return (
    <section className={`card callout ${n ? "" : "ok"}`} aria-labelledby="imp-done-h" data-testid="import-summary">
      <h2 id="imp-done-h">Import complete</h2>
      <p><strong>{li.file}</strong> · {new Date(li.at).toLocaleString()}</p>
      <p className="small">Added: {li.added.join(" · ") || "nothing new"}</p>
      <p className={n ? "warn-t" : "pos"} style={{ marginTop: 6 }}>{n ? `${n} item${n === 1 ? "" : "s"} to check` : "Nothing to check"}</p>
      {n > 0 && <details><summary>Show items to check</summary><ul className="small warn-t">{li.warnings.slice(0, 50).map((w) => <li key={w.row}>Row {w.row}: {w.reason}</li>)}</ul></details>}
      <p className="small muted" style={{ marginTop: 6 }}>Review your balances at the top of Compass, then commitments here and trips and Schengen days in Plan → Trips and Forecast.</p>
      <div className="controls" style={{ marginTop: 10 }}>
        <button className="btn" type="button" onClick={() => { onDone(); scrollToWhenReady("story-h"); }}>Review balances</button>
        <button className="btn" type="button" onClick={() => { location.hash = "/forecast"; }}>Review Forecast</button>
        <button className="btn primary" type="button" onClick={() => dispatch({ type: "patch", patch: { lastImport: { ...li, reviewed: true } } })}>Mark as reviewed</button>
      </div>
    </section>
  );
}
