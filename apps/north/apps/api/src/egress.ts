/**
 * Outbound HTTP for optional external adapters (rates, prices). HTTPS only, host allowlist,
 * DNS-resolved addresses checked against private, loopback, link-local and metadata ranges
 * before connecting, redirects followed manually and re-validated (spec §09, SSRF).
 */
import { isIP } from "node:net";

function v4(ip: string): number[] | null {
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(ip);
  return m ? m.slice(1).map(Number) : null;
}

export function isPrivateAddress(ip: string): boolean {
  const lower = ip.toLowerCase().replace(/^\[|\]$/g, "");
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
  const a = v4(mapped ? mapped[1]! : lower);
  if (a) {
    const [x, y] = a as [number, number];
    return x === 0 || x === 10 || x === 127 || (x === 169 && y === 254) || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168)
      || (x === 100 && y >= 64 && y <= 127) || (x === 192 && y === 0) || (x === 198 && (y === 18 || y === 19)) || x >= 224;
  }
  if (isIP(lower) === 6) return lower === "::" || lower === "::1" || /^f[cd]/.test(lower) || /^fe[89ab]/.test(lower) || lower.startsWith("ff");
  return true; // unparseable => treat as unsafe
}

export interface SafeFetchOptions {
  allowHosts: string[];
  resolve: (host: string) => Promise<string[]>;
  fetchImpl?: (url: string, init: RequestInit) => Promise<Response>;
  maxRedirects?: number;
  timeoutMs?: number;
}

export async function safeFetch(url: string, o: SafeFetchOptions): Promise<Response> {
  let current = url;
  for (let hop = 0; hop <= (o.maxRedirects ?? 3); hop++) {
    const u = new URL(current);
    if (u.protocol !== "https:") throw new Error(`egress refused: https only (${u.protocol})`);
    const host = u.hostname.toLowerCase();
    if (!o.allowHosts.includes(host)) throw new Error(`egress refused: ${host} is not on the allowlist`);
    if (isIP(host)) throw new Error("egress refused: literal IP addresses are not allowed");
    const addrs = await o.resolve(host);
    if (!addrs.length || addrs.some(isPrivateAddress)) throw new Error(`egress refused: ${host} resolves to a private or reserved address`);
    const res = await (o.fetchImpl ?? fetch)(current, { redirect: "manual", signal: AbortSignal.timeout(o.timeoutMs ?? 8000) });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) { current = new URL(res.headers.get("location")!, current).toString(); continue; }
    return res;
  }
  throw new Error("egress refused: too many redirects");
}
