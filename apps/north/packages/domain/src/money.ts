/** Money is an integer count of the currency's minor unit. Never a float. (ADR-0004) */
export const CURRENCY_EXPONENT: Readonly<Record<string, number>> = {
  USD: 2, EUR: 2, GBP: 2, AZN: 2, CHF: 2, GEL: 2, TRY: 2, JPY: 0, HUF: 2, CZK: 2, PLN: 2,
};

export interface Money { readonly minor: number; readonly currency: string }

export function exponent(currency: string): number {
  const e = CURRENCY_EXPONENT[currency];
  if (e === undefined) throw new Error(`unsupported currency ${currency}`);
  return e;
}

function safe(n: number): number {
  if (!Number.isSafeInteger(n)) throw new Error("amount outside the safe integer range");
  return n;
}

export function money(minor: number, currency: string): Money {
  exponent(currency);
  if (!Number.isInteger(minor)) throw new Error("money must be an integer number of minor units");
  return { minor: safe(minor), currency };
}

/** Parse a decimal string ("12.34", "-0.5") into minor units, refusing excess precision. */
export function parseAmount(text: string, currency: string): Money {
  const e = exponent(currency);
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(text.trim().replace(/,/g, ""));
  if (!m) throw new Error(`not an amount: ${text}`);
  const frac = m[3] ?? "";
  if (frac.length > e) throw new Error(`${currency} allows ${e} decimal places, got ${frac.length}`);
  const minor = safe(Number(m[2]) * 10 ** e + Number(frac.padEnd(e, "0") || "0"));
  return money(m[1] ? -minor : minor, currency);
}

function same(a: Money, b: Money): void {
  if (a.currency !== b.currency) throw new Error(`currency mismatch ${a.currency} vs ${b.currency}`);
}

export const add = (a: Money, b: Money): Money => { same(a, b); return money(safe(a.minor + b.minor), a.currency); };
export const sub = (a: Money, b: Money): Money => { same(a, b); return money(safe(a.minor - b.minor), a.currency); };
export const neg = (a: Money): Money => money(a.minor === 0 ? 0 : -a.minor, a.currency);

export function sum(items: readonly Money[], currency: string): Money {
  return items.reduce((acc, m) => add(acc, m), money(0, currency));
}

/** Multiply by an integer count (nights, passengers). */
export function times(a: Money, n: number): Money {
  if (!Number.isInteger(n)) throw new Error("multiplier must be an integer");
  return money(safe(a.minor * n), a.currency);
}

export function format(minor: number, currency: string, opts: { sign?: boolean } = {}): string {
  const e = exponent(currency);
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / 10 ** e).toLocaleString("en-US");
  const frac = e ? "." + String(abs % 10 ** e).padStart(e, "0") : "";
  const sign = minor < 0 ? "−" : opts.sign && minor > 0 ? "+" : "";
  const symbol = currency === "USD" ? "$" : currency === "EUR" ? "€" : currency === "GBP" ? "£" : "";
  return symbol ? `${sign}${symbol}${whole}${frac}` : `${sign}${whole}${frac} ${currency}`;
}
