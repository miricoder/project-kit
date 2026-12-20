import { useMemo, useRef, useState } from "react";
import { parseAmount, type Transaction } from "@north/domain";
import { useStore } from "../store.tsx";
import { usd } from "../fmt.ts";
import { prettyDate, todayISO } from "../time.ts";
import { Modal } from "./ui.tsx";
import type { Route } from "../route.ts";
import { openMoney, openTrips } from "../moneyNav.ts";

interface Cmd { id: string; label: string; hint?: string; run: () => void }

/** Command palette + global search over local records. Search terms never enter the URL. */
export function CommandPalette({ open, onClose, go, openQuickAdd, toggleTheme, onFocusRecord }: {
  open: boolean; onClose: () => void; go: (r: Route) => void; openQuickAdd: () => void; toggleTheme: () => void; onFocusRecord: (id: string) => void;
}) {
  const { ws } = useStore();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  // Reset on close, never on open: clearing on open can race with the first keystrokes.
  const close = () => { setQ(""); setActive(0); onClose(); };

  const items = useMemo<Cmd[]>(() => {
    const done = (f: () => void) => () => { close(); f(); };
    const cmds: Cmd[] = [
      { id: "go-today", label: "Go to Today", hint: "G T", run: done(() => go("today")) },
      { id: "go-forecast", label: "Go to Forecast", hint: "G F", run: done(() => go("forecast")) },
      { id: "go-money", label: "Go to Money (Compass)", hint: "G M", run: done(() => { go("today"); openMoney("transactions"); }) },
      { id: "go-trips", label: "Go to Trips (Plan)", run: done(() => { openTrips(); go("plan"); }) },
      { id: "quick-add", label: "Quick add an expense or income", run: done(openQuickAdd) },
      { id: "theme", label: "Switch light / dark theme", run: done(toggleTheme) },
    ];
    const term = q.trim().toLowerCase();
    if (!term) return cmds;
    const hits: Cmd[] = [];
    if (ws) {
      for (const t of ws.transactions) {
        const amt = Math.abs(t.postings.reduce((s, p) => s + p.amountMinor, 0) || t.postings[0]?.amountMinor || 0);
        const text = `${t.payee ?? ""} ${t.category ?? ""} ${t.type} ${t.date} ${(amt / 100).toFixed(2)}`.toLowerCase();
        if (text.includes(term)) hits.push({ id: `txn-${t.id}`, label: `${t.payee ?? t.type} · ${usd(amt)}`, hint: prettyDate(t.date), run: done(() => { go("today"); onFocusRecord(t.id); }) });
      }
      for (const r of ws.rules) if (`${r.name ?? ""} ${r.category ?? ""}`.toLowerCase().includes(term))
        hits.push({ id: `rule-${r.id}`, label: `${r.name ?? r.id} · ${usd(r.amountMinor)}`, hint: "commitment", run: done(() => { go("today"); onFocusRecord(r.id); }) });
      for (const t of ws.trips) if (`${t.name} ${t.stays.map((s) => s.city).join(" ")}`.toLowerCase().includes(term))
        hits.push({ id: `trip-${t.id}`, label: t.name, hint: "trip", run: done(() => { openTrips(); go("plan"); onFocusRecord(t.id); }) });
      for (const m of ws.modules) if (m.name.toLowerCase().includes(term))
        hits.push({ id: `mod-${m.id}`, label: m.name, hint: "module", run: done(() => { go("today"); onFocusRecord(m.id); }) });
    }
    return [...hits, ...cmds.filter((c) => c.label.toLowerCase().includes(term))];
  }, [q, ws, go, onClose, openQuickAdd, toggleTheme, onFocusRecord]);

  const listId = "palette-list";
  return (
    <Modal open={open} onClose={close} title="Search and commands" className="palette" label="Command palette">
      <input ref={input} data-autofocus className="input" role="combobox" aria-expanded="true" aria-controls={listId} aria-label="Search records or type a command"
        aria-activedescendant={items[active] ? `opt-${items[active]!.id}` : undefined}
        placeholder="Search payees, trips, modules… or a command" value={q}
        onChange={(e) => { setQ(e.target.value); setActive(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
          if (e.key === "Enter") { e.preventDefault(); items[active]?.run(); }
        }} />
      <ul role="listbox" id={listId} aria-label="Results">
        {items.map((c, i) => (
          <li key={c.id} id={`opt-${c.id}`} role="option" aria-selected={i === active} onMouseEnter={() => setActive(i)} onClick={c.run}>
            <span>{c.label}</span>{c.hint && <span className="kbd">{c.hint}</span>}
          </li>
        ))}
        {!items.length && <li className="muted" role="option" aria-selected="false" aria-disabled="true">No matches in local records.</li>}
      </ul>
    </Modal>
  );
}

const TYPES = ["Expense", "Income", "Transfer", "Booking", "Stay", "Goal", "Note"] as const;
const LATER: Partial<Record<(typeof TYPES)[number], string>> = {
  Booking: "Add bookings from a trip in Plan → Trips.",
  Stay: "Add stays from a trip in Plan → Trips.",
  Goal: "Goals arrive with custom modules — create a Goals module under Custom modules on Compass.",
  Note: "Notes arrive with custom modules — create a Notes module under Custom modules on Compass.",
};

export function QuickAdd({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { ws, dispatch } = useStore();
  const [kind, setKind] = useState<(typeof TYPES)[number]>("Expense");
  const [error, setError] = useState<string | null>(null);
  if (!ws) return null;
  const accounts = ws.accounts;
  const submit = (form: HTMLFormElement) => {
    const f = new FormData(form);
    try {
      const amount = parseAmount(String(f.get("amount") ?? ""), ws.currency).minor;
      if (amount <= 0) throw new Error("Enter an amount above zero");
      const date = String(f.get("date") || todayISO());
      const payee = String(f.get("payee") ?? "").trim().slice(0, 80);
      const account = String(f.get("account"));
      const id = crypto.randomUUID();
      let txn: Transaction;
      if (kind === "Expense") txn = { id, type: "expense", date, payee: payee || "Expense", category: String(f.get("category") || "general"), postings: [{ accountId: account, amountMinor: -amount }], status: "actual" };
      else if (kind === "Income") txn = { id, type: "income", date, payee: payee || "Income", category: "income", postings: [{ accountId: account, amountMinor: amount }], status: "actual" };
      else {
        const to = String(f.get("to"));
        if (to === account) throw new Error("Choose two different accounts");
        const isCard = accounts.find((a) => a.id === to)?.kind === "card";
        txn = { id, type: isCard ? "card-payment" : "transfer", date, payee: payee || (isCard ? "Card payment" : "Transfer"), postings: [{ accountId: account, amountMinor: -amount }, { accountId: to, amountMinor: amount }], status: "actual" };
      }
      dispatch({ type: "add-transaction", txn });
      setError(null); onClose();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not add"); }
  };
  return (
    <Modal open={open} onClose={() => { setError(null); onClose(); }} title="Quick add">
      <div className="seg" role="group" aria-label="What are you adding?">
        {TYPES.map((t) => <button key={t} type="button" aria-pressed={kind === t} onClick={() => { setKind(t); setError(null); }}>{t}</button>)}
      </div>
      {LATER[kind] ? <p className="muted">{LATER[kind]}</p> : (
        <form aria-label={`Add ${kind.toLowerCase()}`} onSubmit={(e) => { e.preventDefault(); submit(e.currentTarget); }} className="form-grid">
          <label className="field">Amount (USD)<input name="amount" inputMode="decimal" autoComplete="off" required placeholder="0.00" /></label>
          <label className="field">Date<input name="date" type="date" defaultValue={todayISO()} required /></label>
          <label className="field">{kind === "Transfer" ? "Note" : "Payee"}<input name="payee" autoComplete="off" maxLength={80} /></label>
          <label className="field">{kind === "Transfer" ? "From" : kind === "Expense" ? "Paid from" : "Into"}
            <select name="account">{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          {kind === "Transfer" && <label className="field">To<select name="to" defaultValue={accounts.find((a) => a.kind === "card")?.id}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
          {kind === "Expense" && <label className="field">Category<select name="category">{["groceries", "dining", "transport", "housing", "health", "travel", "general"].map((c) => <option key={c}>{c}</option>)}</select></label>}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn primary" type="submit">Add {kind.toLowerCase()}</button>
        </form>
      )}
      <p className="small muted">Saved on this device first. A card payment moves money between accounts and is not an expense.</p>
    </Modal>
  );
}
