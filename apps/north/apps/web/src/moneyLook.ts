/**
 * Slice 140: which Money page this device shows. "new" (default) is the redesign; "previous" is the page as it
 * was before slice 140, kept whole as a one-tap rollback. Only a per-device preference; no data changes.
 */
export type MoneyLook = "new" | "previous";
const KEY = "north.money";
export function moneyLook(): MoneyLook { try { return localStorage.getItem(KEY) === "previous" ? "previous" : "new"; } catch { return "new"; } }
export function setMoneyLook(l: MoneyLook): void {
  try { localStorage.setItem(KEY, l); } catch { /* per-device convenience */ }
  try { dispatchEvent(new CustomEvent("north-money-look", { detail: l })); } catch { /* not in a browser */ }
}
