import { exponent, type Money } from "./money.ts";
import { diffDays } from "./plaindate.ts";

export interface FxRate { base: string; quote: string; rate: string; date: string; source: string }
export interface Conversion { money: Money; rate: string; rateDate: string; source: string; stale: boolean; label: string }

function decimal(rate: string): [bigint, bigint] {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(rate);
  if (!m) throw new Error(`bad rate ${rate}`);
  const frac = m[2] ?? "";
  return [BigInt(m[1]! + frac), 10n ** BigInt(frac.length)];
}
/** num/den rounded half-to-even. */
function roundDiv(num: bigint, den: bigint): bigint {
  const neg = (num < 0n) !== (den < 0n);
  const n = num < 0n ? -num : num, d = den < 0n ? -den : den;
  let q = n / d; const r = n % d;
  if (r * 2n > d || (r * 2n === d && q % 2n === 1n)) q += 1n;
  return neg ? -q : q;
}

/** Convert with the latest rate dated on or before `today`. Offline or >1 day old => stale. */
export function convert(m: Money, to: string, rates: readonly FxRate[], ctx: { today: string; offline?: boolean }): Conversion {
  if (m.currency === to) return { money: m, rate: "1", rateDate: ctx.today, source: "identity", stale: false, label: "" };
  const usable = rates.filter((r) => r.date <= ctx.today &&
    ((r.base === m.currency && r.quote === to) || (r.base === to && r.quote === m.currency)));
  const best = usable.sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  if (!best) throw new Error(`no rate for ${m.currency}->${to} on or before ${ctx.today}`);
  const [rn, rd] = decimal(best.rate);
  const scale = 10n ** BigInt(Math.abs(exponent(to) - exponent(m.currency)));
  const up = exponent(to) >= exponent(m.currency);
  let num = BigInt(m.minor), den = 1n;
  if (best.base === m.currency) { num *= rn; den *= rd; } else { num *= rd; den *= rn; }
  if (up) num *= scale; else den *= scale;
  const minor = Number(roundDiv(num, den));
  const ageDays = diffDays(ctx.today, best.date);
  const stale = Boolean(ctx.offline) || ageDays > 1;
  const label = stale
    ? `Stale rate ${best.rate} from ${best.date} (${best.source})`
    : `Rate ${best.rate} as of ${best.date} (${best.source})`;
  return { money: { minor, currency: to }, rate: best.rate, rateDate: best.date, source: best.source, stale, label };
}
