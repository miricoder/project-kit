/**
 * Slice 93: Workspace was retired. Money records live in Compass's Money section (tabs), trips and Schengen
 * stays in Plan → Trips. Links from elsewhere ask for a tab and a heading to scroll to; the section reads it
 * when it is (or once it is) on screen.
 */
export type MoneyTab = "transactions" | "commitments" | "accounts" | "import";
let pending: { tab: MoneyTab; anchor?: string } | null = null;
export function openMoney(tab: MoneyTab, anchor?: string): void {
  pending = { tab, ...(anchor ? { anchor } : {}) };
  try { dispatchEvent(new CustomEvent("north-money")); } catch { /* not in a browser */ }
}
/** Slice 140: is a record tab waiting to open (the new Money view then opens Records)? */
export const moneyPending = (): boolean => pending !== null;
export function takeMoney(): { tab: MoneyTab; anchor?: string } | null { const p = pending; pending = null; return p; }

/** Plan → Trips. The mode is remembered on this device like Plan's other tabs. */
export function openTrips(): void {
  try { localStorage.setItem("north.plan.mode", "trips"); } catch { /* per-device convenience */ }
  try { dispatchEvent(new CustomEvent("north-plan-mode", { detail: "trips" })); } catch { /* not in a browser */ }
}
