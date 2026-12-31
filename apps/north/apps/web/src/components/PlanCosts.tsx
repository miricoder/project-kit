import { useState } from "react";
import {
  addPlanCost, costLabel, editPlanCost, guessCostKind, newPlanCost, parseAmount, PLAN_COST_KINDS, PLAN_COST_LABEL, planCostSum, removePlanCost, sumCosts,
  type PlanCost, type PlanCostKind, type PlanItem,
} from "@north/domain";
import { usd } from "../fmt.ts";
import { Modal } from "./ui.tsx";
import { useCardAsk } from "./CardAsk.tsx";

/**
 * Slice 81: costs on a plan. Each line is spent or planned, with a kind guessed from the plan
 * (Eat → Food). Each line is its own cost and adds to the total (slice 83). Tap a line to fix its
 * amount or switch it between spent and planned; Spent ✓ on a planned line asks what it really cost.
 * Every change goes straight to onChange.
 */
export function CostList({ list, onChange, planText, currency = "USD" }: { list: readonly PlanCost[]; onChange: (next: PlanCost[]) => void; planText: string; currency?: string }) {
  const [what, setWhat] = useState("");
  const [amount, setAmount] = useState("");
  const [status, setStatus] = useState<"spent" | "planned">("spent");
  const [kind, setKind] = useState<PlanCostKind>(() => guessCostKind(planText));
  const [err, setErr] = useState("");
  const [editing, setEditing] = useState<{ id: string; status: "spent" | "planned" } | null>(null);
  const typed = Math.round(Number(amount.replace(/[$,\s]/g, "")) * 100);
  const card = useCardAsk(typed, "cost-card");
  const add = () => {
    try {
      const minor = parseAmount(amount.replace(/[$,\s]/g, ""), currency).minor;
      if (!card.ok) throw new Error("Fill in the card name and its balance, or pick another card");
      const c = newPlanCost({ id: crypto.randomUUID(), text: what, amountMinor: minor, kind, status, at: new Date().toISOString() });
      const next = addPlanCost(list, c);
      const cardId = card.save();
      onChange(cardId ? next.map((x) => (x.id === c.id ? { ...x, cardId } : x)) : next);
      setWhat(""); setAmount(""); setErr("");
    } catch (e) { setErr(e instanceof Error && /zero|holds|card/.test(e.message) ? e.message : "Enter an amount, e.g. 14.50"); }
  };
  const s = planCostSum({ costs: [...list] });
  return (
    <div className="plan-costs" data-testid="cost-list">
      {list.length > 0 && <>
        <p className="small" style={{ margin: 0 }} data-testid="cost-sum">{costLabel(s, usd)}</p>
        <ul className="cost-rows">{list.map((c) => editing?.id === c.id
          ? <CostEdit key={c.id} cost={c} start={editing.status} currency={currency} onCancel={() => setEditing(null)}
              onSave={(o) => { onChange(editPlanCost(list, c.id, o)); setEditing(null); }} />
          : <li key={c.id} className={`cost-row ${c.status}`} data-testid="cost-row">
            <button type="button" className="cost-open" data-testid="cost-edit" onClick={() => setEditing({ id: c.id, status: c.status })} aria-label={`Change ${c.text}: ${usd(c.amountMinor)} ${c.status}`}>
              <span className="cost-what"><b>{c.text}</b><span className="small muted">{PLAN_COST_LABEL[c.kind]} · {c.status === "spent" ? "Spent" : "Planned"}</span></span>
              <b className="cost-amt">{usd(c.amountMinor)}</b>
            </button>
            {c.status === "planned" && <button type="button" className="btn ghost small-btn" data-testid="cost-mark-spent" onClick={() => setEditing({ id: c.id, status: "spent" })} aria-label={`Mark ${c.text} spent`}>Spent ✓</button>}
            <button type="button" className="btn ghost action-del" onClick={() => onChange(removePlanCost(list, c.id))} aria-label={`Remove ${c.text}`}>✕</button>
          </li>)}</ul>
      </>}
      <div className="cost-add" data-testid="cost-add">
        <input className="input" value={what} maxLength={80} placeholder={`What (e.g. ${PLAN_COST_LABEL[kind] === "Food" ? "Lunch" : PLAN_COST_LABEL[kind]})`} aria-label="What the cost is" data-testid="cost-what" onChange={(e) => setWhat(e.target.value)} />
        <input className="input" value={amount} inputMode="decimal" placeholder="Amount" aria-label="Amount" data-testid="cost-amount" onChange={(e) => setAmount(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
        <div className="seg cost-status" role="group" aria-label="Spent or planned">
          <button type="button" aria-pressed={status === "spent"} data-testid="cost-spent" onClick={() => setStatus("spent")}>Spent</button>
          <button type="button" aria-pressed={status === "planned"} data-testid="cost-planned" onClick={() => setStatus("planned")}>Planned</button>
        </div>
        <select className="input" value={kind} aria-label="Kind" data-testid="cost-kind" onChange={(e) => setKind(e.target.value as PlanCostKind)}>
          {PLAN_COST_KINDS.map((k) => <option key={k} value={k}>{PLAN_COST_LABEL[k]}</option>)}</select>
        <button type="button" className="btn" data-testid="cost-save" disabled={!amount.trim()} onClick={add}>{status === "spent" ? "Add spent cost" : "Add planned cost"}</button>
      </div>
      {amount.trim() && card.node}
      {err && <p role="alert" className="small error" style={{ margin: 0 }}>{err}</p>}
    </div>
  );
}

/** One line, opened: its amount and Spent or Planned. Marking a planned line spent starts here, with the planned amount to change. */
function CostEdit({ cost, start, currency, onSave, onCancel }: { cost: PlanCost; start: "spent" | "planned"; currency: string; onSave: (o: { amountMinor: number; status: "spent" | "planned" }) => void; onCancel: () => void }) {
  const [amount, setAmount] = useState((cost.amountMinor / 100).toFixed(2));
  const [status, setStatus] = useState(start);
  const [err, setErr] = useState("");
  const save = () => {
    try { onSave({ amountMinor: parseAmount(amount.replace(/[$,\s]/g, ""), currency).minor, status }); }
    catch (e) { setErr(e instanceof Error && /zero/.test(e.message) ? e.message : "Enter an amount, e.g. 14.50"); }
  };
  return (
    <li className="cost-row cost-editing" data-testid="cost-editor">
      <span className="cost-what"><b>{cost.text}</b><span className="small muted">{status === "spent" && cost.status === "planned" ? `Planned ${usd(cost.amountMinor)} · what did it really cost?` : PLAN_COST_LABEL[cost.kind]}</span></span>
      <input className="input" value={amount} inputMode="decimal" aria-label={`Amount for ${cost.text}`} data-testid="cost-edit-amount" autoFocus onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setAmount(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onCancel(); } }} />
      <div className="seg cost-status" role="group" aria-label={`${cost.text}: spent or planned`}>
        <button type="button" aria-pressed={status === "spent"} data-testid="cost-edit-spent" onClick={() => setStatus("spent")}>Spent</button>
        <button type="button" aria-pressed={status === "planned"} data-testid="cost-edit-planned" onClick={() => setStatus("planned")}>Planned</button>
      </div>
      <span className="cost-edit-acts">
        <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
        <button type="button" className="btn primary" data-testid="cost-edit-save" disabled={!amount.trim()} onClick={save}>Save</button>
      </span>
      {err && <p role="alert" className="small error" style={{ margin: 0 }}>{err}</p>}
    </li>
  );
}

/** A plan's costs over whatever you are looking at (from the 💵 chip on its row). */
export function CostsQuick({ item, sub, note, onChange, onClose }: { item: PlanItem; sub?: string; note?: string; onChange: (next: PlanCost[]) => void; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title={item.text}>
      <div className="grid" style={{ gap: 8 }} data-testid="costs-quick">
        <p className="small muted" style={{ margin: 0 }}>{sub ? `${sub} · ` : ""}{note ?? "Costs on this plan count in its window, on Timeline and in Compass."}</p>
        <CostList list={item.costs ?? []} onChange={onChange} planText={item.text} />
      </div>
    </Modal>
  );
}

/** A window's money: each plan with costs and the total, spent against planned. */
export function WindowCosts({ title, plans, onOpenPlan, onClose }: { title: string; plans: readonly PlanItem[]; onOpenPlan: (id: string) => void; onClose: () => void }) {
  const withCosts = plans.filter((p) => (p.costs?.length ?? 0) > 0), t = sumCosts(withCosts);
  return (
    <Modal open onClose={onClose} title={`${title} · costs`}>
      <div className="grid" style={{ gap: 8 }} data-testid="window-costs">
        <p style={{ margin: 0 }} data-testid="window-costs-sum">{t.spent > 0 && t.planned > 0 ? <><b>{usd(t.spent)}</b> spent + <b>{usd(t.planned)}</b> planned = <b>{usd(t.total)}</b></> : t.spent ? <><b>{usd(t.spent)}</b> spent</> : <><b>{usd(t.planned)}</b> planned</>}</p>
        <ul className="cost-rows">{withCosts.map((p) => { const s = planCostSum(p); return (
          <li key={p.id} className="cost-row"><button type="button" className="money-plan" data-testid="window-cost-plan" onClick={() => onOpenPlan(p.id)}>
            <span className="cost-what"><b>{p.text}</b><span className="small muted">{p.costs!.map((c) => c.text).join(", ")}</span></span>
            <b className="cost-amt">{costLabel(s, usd)}</b></button></li>); })}</ul>
        {withCosts.length === 0 && <p className="muted">No costs yet. Tap $ on a plan to add one.</p>}
      </div>
    </Modal>
  );
}
