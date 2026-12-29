/**
 * Slice 138 (owner, 2026-12-29: "Make a list, Purchase option"): a plan or a window can be a store run. Its action
 * items are then the things to buy, each with the price paid. A priced item counts as a cost of that plan or window,
 * kind Shopping: planned until it is ticked as bought, spent from then. So it counts in the daily limit, shows under
 * Spent today, and in every breakdown that reads costs, with nothing counted twice.
 */
import type { ActionItem } from "./actions.ts";
import type { PlanCost } from "./plancosts.ts";

/** A cost made from a store-run item has this id prefix, then the item's id. */
export const BUY_COST = "buy:";
export const isBuyCost = (c: Pick<PlanCost, "id">) => c.id.startsWith(BUY_COST);
export const PRICE_MAX_MINOR = 10_000_000;

/** The price of one item, in cents; empty, zero or not a number clears it. */
export function setActionPrice(list: readonly ActionItem[], id: string, minor: number | null): ActionItem[] {
  const ok = minor !== null && Number.isFinite(minor) && minor > 0 ? Math.min(Math.round(minor), PRICE_MAX_MINOR) : null;
  return list.map((a) => {
    if (a.id !== id) return a;
    const { priceMinor: _p, ...rest } = a;
    return ok === null ? rest : { ...rest, priceMinor: ok };
  });
}

export interface PurchaseTotals { items: number; bought: number; paidMinor: number; toBuyMinor: number; unpriced: number }
/** Bought and still to buy, with the money each adds up to; items with no price are counted apart, never as $0. */
export function purchaseTotals(list: readonly ActionItem[] | undefined): PurchaseTotals {
  const l = list ?? [];
  let paid = 0, toBuy = 0, unpriced = 0;
  for (const a of l) {
    if (!a.priceMinor) { unpriced++; continue; }
    if (a.done) paid += a.priceMinor; else toBuy += a.priceMinor;
  }
  return { items: l.length, bought: l.filter((a) => a.done).length, paidMinor: paid, toBuyMinor: toBuy, unpriced };
}

/**
 * The costs of a plan or window after its list changed: every cost you added yourself stays as it is; the store-run
 * costs are made again from the list (priced items only). Not a store run: no list costs.
 */
export function purchaseCosts(costs: readonly PlanCost[] | undefined, list: readonly ActionItem[] | undefined, storeRun: boolean, nowISO: string): PlanCost[] {
  const own = (costs ?? []).filter((c) => !isBuyCost(c));
  if (!storeRun) return own;
  const before = new Map((costs ?? []).filter(isBuyCost).map((c) => [c.id, c]));
  const made: PlanCost[] = [];
  for (const a of list ?? []) {
    if (!a.priceMinor) continue;
    const id = `${BUY_COST}${a.id}`, was = before.get(id);
    const status = a.done ? "spent" : "planned";
    // Bought: the time it was ticked. Still to buy: when it was added. A cost that did not change keeps its time.
    const at = a.done ? (a.doneAt ?? (was?.status === "spent" ? was.at : nowISO)) : a.at;
    made.push({ id, text: a.text, amountMinor: a.priceMinor, kind: "shopping", status, at, note: "Store run" });
  }
  return [...own, ...made];
}

/** A plan or window with its list changed: the list, the store-run flag and the costs kept in step. */
export function withPurchases<T extends { actions?: ActionItem[]; costs?: PlanCost[]; storeRun?: boolean }>(owner: T, list: ActionItem[], storeRun: boolean, nowISO: string): T {
  const costs = purchaseCosts(owner.costs, list, storeRun, nowISO);
  const { actions: _a, costs: _c, storeRun: _s, ...rest } = owner;
  return { ...rest, ...(list.length ? { actions: list } : {}), ...(costs.length ? { costs } : {}), ...(storeRun ? { storeRun: true } : {}) } as T;
}
