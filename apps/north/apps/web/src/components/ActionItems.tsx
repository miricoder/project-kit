import { useState } from "react";
import { ACTION_MAX, actionCount, addActions, editAction, parseAmount, purchaseTotals, removeAction, setActionPrice, toggleAction, type ActionItem } from "@north/domain";
import { Modal } from "./ui.tsx";
import { ScanReceipt } from "./ReceiptScan.tsx";
import type { Receipt } from "@north/domain";
import { usd } from "../fmt.ts";

/** The price box's text for an item: "4.99", or empty when it has no price. */
const priceText = (minor?: number) => (minor ? (minor / 100).toFixed(2) : "");

/** Slice 138: one item's price. Saved when you leave the box or press Enter; empty clears it. */
function PriceBox({ item, onPrice }: { item: ActionItem; onPrice: (minor: number | null) => void }) {
  const [text, setText] = useState(priceText(item.priceMinor));
  const [bad, setBad] = useState(false);
  const save = () => {
    const t = text.replace(/[$,\s]/g, "");
    if (!t) { setBad(false); onPrice(null); return; }
    try { const minor = parseAmount(t, "USD").minor; setBad(false); onPrice(minor); setText(priceText(minor)); } catch { setBad(true); }
  };
  return (
    <span className={`action-price${bad ? " bad" : ""}`}>
      <span aria-hidden="true">$</span>
      <input className="input" inputMode="decimal" value={text} placeholder="Price" aria-label={`Price of ${item.text}`} aria-invalid={bad || undefined} data-testid="action-price"
        onChange={(e) => setText(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }} />
    </span>
  );
}

/**
 * Slice 77: action items as a checklist. Tick, tap to edit, ✕ to remove, and add one or a pasted list
 * (one item per line). Every change goes straight to onChange.
 * Slice 138: on a store run each item also has its price, and ticking it means bought.
 */
export function ActionList({ list, onChange, name, storeRun = false }: { list: readonly ActionItem[]; onChange: (next: ActionItem[]) => void; name: string; storeRun?: boolean }) {
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const add = () => { if (!text.trim()) return; onChange(addActions(list, text, new Date().toISOString(), () => crypto.randomUUID())); setText(""); };
  const saveEdit = () => { if (editing) onChange(editAction(list, editing.id, editing.text)); setEditing(null); };
  return (
    <div className={`action-items${storeRun ? " store-run" : ""}`} data-testid="action-list">
      {list.length > 0 && <ul className="action-rows">{list.map((a) => (
        <li key={a.id} className={`action-row${a.done ? " done" : ""}`} data-testid="action-item">
          <input type="checkbox" checked={!!a.done} onChange={() => onChange(toggleAction(list, a.id, new Date().toISOString()))} aria-label={storeRun ? `${a.text} bought` : `${a.text} done`} />
          {editing?.id === a.id
            ? <input className="action-edit input" data-autofocus value={editing.text} maxLength={ACTION_MAX} aria-label={`Edit ${a.text}`} data-testid="action-edit"
              onChange={(e) => setEditing({ id: a.id, text: e.target.value })} onBlur={saveEdit}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); saveEdit(); } if (e.key === "Escape") { e.stopPropagation(); setEditing(null); } }} />
            : <button type="button" className="action-text" onClick={() => setEditing({ id: a.id, text: a.text })} aria-label={`Edit ${a.text}`}>{a.text}</button>}
          {storeRun && a.cls && <span className="action-cls small muted" data-testid="action-cls">{a.cls}</span>}
          {storeRun && <PriceBox key={`${a.id}:${a.priceMinor ?? 0}`} item={a} onPrice={(m) => onChange(setActionPrice(list, a.id, m))} />}
          <button type="button" className="btn ghost action-del" onClick={() => onChange(removeAction(list, a.id))} aria-label={`Remove ${a.text}`}>✕</button>
        </li>))}</ul>}
      <div className="action-add">
        <textarea className="input" rows={1} value={text} maxLength={5000} placeholder={list.length ? "Add another" : storeRun ? `Add a thing to buy for ${name}` : `Add an action item for ${name}`} aria-label={storeRun ? `New thing to buy for ${name}` : `New action item for ${name}`} data-testid="action-add-text"
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); add(); } }} />
        <button type="button" className="btn" data-testid="action-add" disabled={!text.trim()} onClick={add}>Add</button>
      </div>
    </div>
  );
}

/** "📝 2/5" — open items of all, for chips; "🛒 2/5" on a store run. */
export const actionsLabel = (list: readonly ActionItem[] | undefined, storeRun = false) => {
  const c = actionCount(list);
  return c.total ? `${storeRun ? "🛒" : "📝"} ${c.open}/${c.total}` : storeRun ? "🛒 List" : "📝 Actions";
};

/** Slice 138: what a store run adds up to, in one line. */
export function storeRunLine(list: readonly ActionItem[] | undefined): string {
  const t = purchaseTotals(list);
  if (!t.items) return "No things to buy yet. Add each one, then its price.";
  const parts = [`${t.bought} of ${t.items} bought`];
  if (t.paidMinor) parts.push(`Paid ${usd(t.paidMinor)}`);
  if (t.toBuyMinor) parts.push(`To buy ${usd(t.toBuyMinor)}`);
  if (t.paidMinor || t.toBuyMinor) parts.push(`Total ${usd(t.paidMinor + t.toBuyMinor)}`);
  if (t.unpriced) parts.push(`${t.unpriced} with no price`);
  return parts.join(" · ");
}

/** The quick view: a plan's or window's action items, over whatever you are looking at. */
export function ActionsQuick({ title, sub, list, onChange, onClose, storeRun, onStoreRun, receipts = [], onReceipt }: { title: string; sub?: string; list: readonly ActionItem[]; onChange: (next: ActionItem[]) => void; onClose: () => void;
  storeRun?: boolean; onStoreRun?: (on: boolean) => void;
  /** Slice 143: receipts scanned before (classes are learned from them), and approving a new one. */
  receipts?: readonly Receipt[]; onReceipt?: (r: Receipt) => void }) {
  const c = actionCount(list);
  return (
    <Modal open onClose={onClose} title={title}>
      <div className="grid" style={{ gap: 8 }} data-testid="actions-quick">
        {onStoreRun && <button type="button" className={`chip store-run-toggle${storeRun ? " on" : ""}`} aria-pressed={!!storeRun} data-testid="store-run-toggle" onClick={() => onStoreRun(!storeRun)}>
          🛒 Store run{storeRun ? " ✓" : ""}</button>}
        {storeRun
          ? <p className="small store-run-sum" style={{ margin: 0 }} data-testid="store-run-sum">{sub ? `${sub} · ` : ""}{storeRunLine(list)}</p>
          : <p className="small muted" style={{ margin: 0 }} data-testid="actions-sum">{sub ? `${sub} · ` : ""}{c.total ? `${c.open} of ${c.total} action item${c.total === 1 ? "" : "s"} open` : "No action items yet. Jot down what to bring up or do."}</p>}
        {storeRun && <p className="small muted" style={{ margin: 0 }}>Each price counts in today's spending: planned until you tick it bought, then spent.</p>}
        {storeRun && onReceipt && <ScanReceipt past={receipts} onApprove={onReceipt} />}
        <ActionList list={list} onChange={onChange} name={title} storeRun={!!storeRun} />
      </div>
    </Modal>
  );
}
