/** Date-only arithmetic on epoch-day integers (ADR-0005). No Date objects, no time zones. */
const RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isLeap(y: number): boolean { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
export function daysInMonth(y: number, m: number): number {
  return [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]!;
}
export function parts(iso: string): [number, number, number] {
  const m = RE.exec(iso);
  if (!m) throw new Error(`not a plain date: ${iso}`);
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) throw new Error(`invalid date: ${iso}`);
  return [y, mo, d];
}
/** Days since 1970-01-01 (proleptic Gregorian). Algorithm from H. Hinnant's days_from_civil. */
export function epochDay(iso: string): number {
  let [y, m, d] = parts(iso);
  y -= m <= 2 ? 1 : 0;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}
export function fromEpochDay(z: number): string {
  z += 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp + (mp < 10 ? 3 : -9);
  const y = yoe + era * 400 + (m <= 2 ? 1 : 0);
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
export const addDays = (iso: string, n: number): string => fromEpochDay(epochDay(iso) + n);
export const diffDays = (a: string, b: string): number => epochDay(a) - epochDay(b);
export function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  for (let z = epochDay(from), end = epochDay(to); z <= end; z++) out.push(fromEpochDay(z));
  return out;
}
export const monthKey = (iso: string): string => iso.slice(0, 7);
export function quarterKey(iso: string): string {
  const [y, m] = parts(iso);
  return `${y}-Q${Math.ceil(m / 3)}`;
}
export function monthBounds(key: string): [string, string] {
  const [y, m] = key.split("-").map(Number) as [number, number];
  const mm = String(m).padStart(2, "0");
  return [`${y}-${mm}-01`, `${y}-${mm}-${String(daysInMonth(y, m)).padStart(2, "0")}`];
}
export function quarterBounds(key: string): [string, string] {
  const [y, q] = [Number(key.slice(0, 4)), Number(key.slice(6))];
  const first = (q - 1) * 3 + 1;
  return [monthBounds(`${y}-${String(first).padStart(2, "0")}`)[0], monthBounds(`${y}-${String(first + 2).padStart(2, "0")}`)[1]];
}
