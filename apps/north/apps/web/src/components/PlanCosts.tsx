import { useState } from "react";
import {
  addPlanCost, costLabel, guessCostKind, newPlanCost, parseAmount, PLAN_COST_KINDS, PLAN_COST_LABEL, planCostSum, removePlanCost, setPlanCostStatus, sumCosts,
  type PlanCost, type PlanCostKind, type PlanItem,
} from "@north/domain";
import { usd } from "../fmt.ts";
import { Modal } from "./ui.tsx";

/**
 * Slice 81: costs on a plan. Each line is spent or planned, with a kind guessed from the plan
 * (Eat → Food). Planned lines can be marked spent with what they really cost. Every change goes
 * straight to onChange.
 */
export function CostList({ list, onChange, planText, currency = "USD" }: { list: readonly PlanCost[]; onChange: (next: PlanCost[]) => void; planText: string; currency?: string }) {
  const [what, setWhat] = useState("");
  const [amount, setAmount] = useState("");
  const [status, setStatus] = useState<"spent" | "planned">("spent");
  const [kind, setKind] = useState<PlanCostKind>(() => guessCostKind(planText));
  const [err, setErr] = useState("");
  const add = () => {
    try {
      const minor = parseAmount(amount.replace(/[$,\s]/g, ""), currency).minor;
      onChange(addPlanCost(list, newPlanCost({ id: crypto.randomUUID(), text: what, amountMinor: minor, kind, status, at: new Date().toISOString() })));
      setWhat(""); setAmount(""); setErr("");
    } catch (e) { setErr(e instanceof Error && /zero|holds/.test(e.message) ? e.message : "Enter an amount, e.g. 14.50"); }
  };
  const s = planCostSum({ costs: [...list] });
  return (
    <div className="plan-costs" data-testid="cost-list">
      {list.length > 0 && <>
        <p className="small" style={{ margin: 0 }} data-testid="cost-sum">{costLabel(s, usd)}</p>
        <ul className="cost-rows">{list.map((c) => (
          <li key={c.id} className={`cost-row ${c.status}`} data-testid="cost-row">
            <span className="cost-what"><b>{c.text}</b><span className="small muted">{PLAN_COST_LABEL[c.kind]} · {c.status === "spent" ? "Spent" : "Planned"}</span></span>
            <b className="cost-amt">{usd(c.amountMinor)}</b>
            {c.status === "planned" && <button type="button" className="btn ghost small-btn" data-testid="cost-mark-spent" onClick={() => onChange(setPlanCostStatus(list, c.id, "spent"))} aria-label={`Mark ${c.text} spent`}>Spent ✓</button>}
            <button type="button" className="btn ghost action-del" onClick={() => onChange(removePlanCost(list, c.id))} aria-label={`Remove ${c.text}`}>✕</button>
          </li>))}</ul>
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
        <button type="button" className="btn" data-testid="cost-save" disabled={!amount.trim()} onClick={add}>Add cost</button>
      </div>
      {err && <p role="alert" className="small error" style={{ margin: 0 }}>{err}</p>}
    </div>
  );
}

/** A plan's costs over whatever you are looking at (from the 💵 chip on its row). */
export function CostsQuick({ item, sub, onChange, onClose }: { item: PlanItem; sub?: string; onChange: (next: PlanCost[]) => void; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title={item.text}>
      <div className="grid" style={{ gap: 8 }} data-testid="costs-quick">
        <p className="small muted" style={{ margin: 0 }}>{sub ? `${sub} · ` : ""}Costs on this plan count in its window, on Timeline and in Compass.</p>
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
        <p style={{ margin: 0 }} data-testid="window-costs-sum"><b>{usd(t.spent)}</b> spent of <b>{usd(t.planned)}</b> planned{t.planned > t.spent ? ` · ${usd(t.planned - t.spent)} left` : t.spent > t.planned ? ` · ${usd(t.spent - t.planned)} over` : ""}</p>
        <ul className="cost-rows">{withCosts.map((p) => { const s = planCostSum(p); return (
          <li key={p.id} className="cost-row"><button type="button" className="money-plan" data-testid="window-cost-plan" onClick={() => onOpenPlan(p.id)}>
            <span className="cost-what"><b>{p.text}</b><span className="small muted">{p.costs!.map((c) => c.text).join(", ")}</span></span>
            <b className="cost-amt">{costLabel(s, usd)}</b></button></li>); })}</ul>
        {withCosts.length === 0 && <p className="muted">No costs yet. Tap $ on a plan to add one.</p>}
      </div>
    </Modal>
  );
}
