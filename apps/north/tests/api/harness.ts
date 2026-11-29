import { MongoMemoryReplSet } from "mongodb-memory-server";
import { buildApp, connectMongo, type ApiConfig, type AppHandle } from "../../apps/api/src/app.ts";

export const OWNER_A = "synthetic-owner-a-enrollment-token-000000";
export const OWNER_B = "synthetic-owner-b-enrollment-token-111111";
export const ORIGIN = "https://north.example.ts.net";

let repl: MongoMemoryReplSet | undefined;
export async function mongo(): Promise<string> {
  repl ??= await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  return repl.getUri();
}
export async function stopMongo() { await repl?.stop(); repl = undefined; }

export async function app(over: Partial<ApiConfig> = {}): Promise<AppHandle & { logs: string[] }> {
  const logs: string[] = [];
  const uri = await mongo();
  const client = await connectMongo(uri);
  const dbName = `north_test_${Math.random().toString(36).slice(2, 8)}`;
  const handle = await buildApp({
    env: "test", dbName, client, origin: ORIGIN,
    owners: [{ ownerId: "owner-a", tokenSha256: await sha(OWNER_A) }, { ownerId: "owner-b", tokenSha256: await sha(OWNER_B) }],
    sessionTtlMs: 3_600_000, logSink: (line) => logs.push(line), ...over,
  });
  return Object.assign(handle, { logs });
}

export async function sha(s: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Buffer.from(h).toString("hex");
}

/** Sign in and return cookie + CSRF header for later requests. */
export async function signIn(h: AppHandle, token: string) {
  const r = await h.app.inject({ method: "POST", url: "/v1/auth/session", headers: { origin: ORIGIN }, payload: { token, deviceName: "synthetic device" } });
  if (r.statusCode !== 200) throw new Error(`sign-in failed ${r.statusCode} ${r.body}`);
  const cookie = String(r.headers["set-cookie"]).split(";")[0]!;
  return { cookie, csrf: r.json().csrfToken as string, headers: { cookie, "x-csrf-token": r.json().csrfToken as string, origin: ORIGIN } };
}
