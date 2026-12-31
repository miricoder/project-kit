import { daysInMonth, eachDay, epochDay, fromEpochDay, parts } from "./plaindate.ts";

export type Schedule =
  | { type: "once"; date: string }
  | { type: "daily" }
  | { type: "monthly"; day: number; day2?: number } // day beyond month end clips to the last day; day2 (slice 149): twice a month
  | { type: "every-n-days"; anchor: string; interval: number }
  | { type: "yearly"; month: number; day: number };      // slice 135; 29 Feb clips to 28 Feb in other years
export type Certainty = "actual" | "committed" | "estimate" | "optional" | "unverified";

export interface Rule {
  id: string; kind: "income" | "expense"; amountMinor: number; currency: string; accountId: string;
  schedule: Schedule; certainty: Certainty; category?: string; name?: string;
  effectiveFrom?: string; effectiveTo?: string; status?: "active" | "paused"; optionalGroup?: string; linkedTripId?: string;
  /**
   * The owner's reconciliation decisions (bug 20261207-NORTH-002, see reconcile.ts). All optional.
   * covers: trip stays/flights this payment pays for (their own prices are then not counted again);
   * several payments may cover the same item (deposit + balance, instalments). For an income rule
   * with relation "refund", covers names what was refunded.
   * distinctFrom: trip items the owner confirmed are a different expense ("keep both").
   */
  covers?: string[]; distinctFrom?: string[]; relation?: "payment" | "refund" | "cost-only";
}

export function occurrences(rule: Rule, from: string, to: string): string[] {
  if (rule.status === "paused") return [];
  const lo = rule.effectiveFrom && rule.effectiveFrom > from ? rule.effectiveFrom : from;
  const hi = rule.effectiveTo && rule.effectiveTo < to ? rule.effectiveTo : to;
  if (lo > hi) return [];
  const s = rule.schedule;
  switch (s.type) {
    case "once": return s.date >= lo && s.date <= hi ? [s.date] : [];
    case "daily": return eachDay(lo, hi);
    case "monthly": {
      const out: string[] = [];
      let [y, m] = parts(lo);
      for (;;) {
        const days = [...new Set([s.day, ...(s.day2 ? [s.day2] : [])].map((x) => Math.min(x, daysInMonth(y, m))))].sort((a, b) => a - b);
        const first = `${y}-${String(m).padStart(2, "0")}-${String(days[0]).padStart(2, "0")}`;
        if (first > hi) break;
        for (const d of days) {
          const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
          if (iso >= lo && iso <= hi) out.push(iso);
        }
        m += 1; if (m > 12) { m = 1; y += 1; }
      }
      return out;
    }
    case "yearly": {
      const out: string[] = [];
      for (let y = parts(lo)[0]; ; y++) {
        const iso = `${y}-${String(s.month).padStart(2, "0")}-${String(Math.min(s.day, daysInMonth(y, s.month))).padStart(2, "0")}`;
        if (iso > hi) break;
        if (iso >= lo) out.push(iso);
      }
      return out;
    }
    case "every-n-days": {
      if (!Number.isInteger(s.interval) || s.interval < 1) throw new Error("interval must be a positive integer");
      const a = epochDay(s.anchor), l = epochDay(lo), h = epochDay(hi);
      let k = Math.max(0, Math.ceil((l - a) / s.interval));
      const out: string[] = [];
      for (let z = a + k * s.interval; z <= h; z = a + ++k * s.interval) out.push(fromEpochDay(z));
      return out;
    }
  }
}
