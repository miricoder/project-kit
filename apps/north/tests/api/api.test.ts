import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { app, signIn, stopMongo, OWNER_A, OWNER_B, ORIGIN, mongo } from "./harness.ts";
import { assertDatabaseForEnv, safeFetch, isPrivateAddress } from "../../apps/api/src/app.ts";

beforeAll(mongo, 180_000);                 // starting the replica set can be slow; it is not part of any scenario
afterAll(stopMongo, 60_000);
const expense = (payee = "Synthetic Grocer", amountMinor = -4_250) => ({ id: crypto.randomUUID(), type: "expense", date: "2027-03-02", payee, category: "groceries", postings: [{ accountId: "chk", amountMinor }] });

describe("API security", () => {
  it("Scenario: Enforce API ownership and input policy", async () => {
    const h = await app();
    // no session at all
    for (const [method, url] of [["GET", "/v1/bootstrap"], ["GET", `/v1/transactions/${crypto.randomUUID()}`], ["POST", "/v1/transactions"]] as const) {
      const r = await h.app.inject({ method, url, headers: { origin: ORIGIN }, payload: method === "POST" ? expense() : undefined });
      expect(r.statusCode, url).toBe(401);
      expect(r.json().code).toBe("AUTH_REQUIRED");
    }
    const a = await signIn(h, OWNER_A);
    const created = expense();
    expect((await h.app.inject({ method: "POST", url: "/v1/transactions", headers: a.headers, payload: created })).statusCode).toBe(201);
    // NoSQL operator injection in path, query and body
    const attacks = [
      { method: "GET", url: "/v1/transactions/%7B%22%24ne%22%3Anull%7D" },
      { method: "GET", url: "/v1/transactions?id[$ne]=x" },
      { method: "PATCH", url: `/v1/transactions/${created.id}`, payload: { payee: { $set: { ownerId: "owner-b" } } } },
      { method: "POST", url: "/v1/transactions", payload: { ...expense(), postings: [{ accountId: { $gt: "" }, amountMinor: -1 }] } },
      { method: "POST", url: "/v1/transactions", payload: { ...expense(), $where: "sleep(100)" } },
      { method: "PATCH", url: `/v1/transactions/${created.id}`, payload: { "postings.0.amountMinor": 1 } },
    ] as const;
    for (const atk of attacks) {
      const r = await h.app.inject({ ...atk, headers: a.headers } as never);
      expect([400, 404], `${atk.method} ${atk.url}`).toContain(r.statusCode);
      expect(r.body).not.toContain("Synthetic Grocer");
    }
    const stored = await h.db.collection("ledgerTransactions").find({}).toArray();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ ownerId: "owner-a", payee: "Synthetic Grocer", postings: [{ accountId: "chk", amountMinor: -4_250 }] });
    await h.close();
  });

  it("Scenario: Deny access to another owner's records", async () => {
    const h = await app();
    const a = await signIn(h, OWNER_A), b = await signIn(h, OWNER_B);
    const rec = expense("Owner A Private Synthetic", -9_900);
    await h.app.inject({ method: "POST", url: "/v1/transactions", headers: a.headers, payload: rec });
    const missing = await h.app.inject({ method: "GET", url: `/v1/transactions/${crypto.randomUUID()}`, headers: b.headers });
    const read = await h.app.inject({ method: "GET", url: `/v1/transactions/${rec.id}`, headers: b.headers });
    const edit = await h.app.inject({ method: "PATCH", url: `/v1/transactions/${rec.id}`, headers: b.headers, payload: { payee: "pwned" } });
    expect(read.statusCode).toBe(404);
    expect(edit.statusCode).toBe(404);
    expect(read.body).toBe(missing.body);        // indistinguishable from a record that does not exist
    const mine = await h.app.inject({ method: "GET", url: `/v1/transactions/${rec.id}`, headers: a.headers });
    expect(mine.json()).toMatchObject({ payee: "Owner A Private Synthetic" });
    await h.close();
  });

  it("Scenario: Reject a state-changing request without a CSRF token", async () => {
    const h = await app();
    const a = await signIn(h, OWNER_A);
    const cases = [
      { cookie: a.cookie, origin: ORIGIN },                                       // no token
      { cookie: a.cookie, origin: ORIGIN, "x-csrf-token": "forged" },             // wrong token
      { cookie: a.cookie, origin: "https://evil.example", "x-csrf-token": a.csrf }, // wrong origin
      { cookie: a.cookie, "x-csrf-token": a.csrf },                               // no origin
    ];
    for (const headers of cases) {
      const r = await h.app.inject({ method: "POST", url: "/v1/transactions", headers, payload: expense() });
      expect(r.statusCode, JSON.stringify(Object.keys(headers))).toBe(403);
    }
    expect(await h.db.collection("ledgerTransactions").countDocuments()).toBe(0);
    const cookie = (await h.app.inject({ method: "POST", url: "/v1/auth/session", headers: { origin: ORIGIN }, payload: { token: OWNER_A, deviceName: "x" } })).headers["set-cookie"];
    expect(String(cookie)).toMatch(/HttpOnly/i);
    expect(String(cookie)).toMatch(/Secure/i);
    expect(String(cookie)).toMatch(/SameSite=Strict/i);
    await h.close();
  });

  it("Scenario: Ignore mass-assigned server fields", async () => {
    const h = await app();
    const a = await signIn(h, OWNER_A);
    const body = { ...expense("Mass Assign Synthetic"), ownerId: "owner-b", version: 99, deletedAt: "2020-01-01", createdAt: "1999-01-01" };
    const r = await h.app.inject({ method: "POST", url: "/v1/transactions", headers: a.headers, payload: body });
    expect(r.statusCode).toBe(201);
    const doc = await h.db.collection("ledgerTransactions").findOne({ id: body.id });
    expect(doc).toMatchObject({ ownerId: "owner-a", version: 1, payee: "Mass Assign Synthetic" });
    expect(doc!.deletedAt ?? null).toBeNull();
    expect(doc!.createdAt).not.toBe("1999-01-01");
    await h.close();
  });

  it("Scenario: Throttle repeated authentication attempts", async () => {
    const h = await app();
    const secret = "WRONG-synthetic-credential-xyz";
    for (let i = 0; i < 10; i++) {
      const r = await h.app.inject({ method: "POST", url: "/v1/auth/session", headers: { origin: ORIGIN }, remoteAddress: "203.0.113.7", payload: { token: secret, deviceName: "x" } });
      expect(r.statusCode).toBe(401);
    }
    const r11 = await h.app.inject({ method: "POST", url: "/v1/auth/session", headers: { origin: ORIGIN }, remoteAddress: "203.0.113.7", payload: { token: OWNER_A, deviceName: "x" } });
    expect(r11.statusCode).toBe(429);
    expect(Number(r11.headers["retry-after"])).toBeGreaterThan(0);
    expect(h.logs.join("\n")).toMatch(/auth_failed/);
    expect(h.logs.join("\n")).not.toContain(secret);
    expect(h.logs.join("\n")).not.toContain(OWNER_A);
    await h.close();
  });

  it("Scenario: Keep personal data out of logs and bundles", async () => {
    const h = await app();
    const a = await signIn(h, OWNER_A);
    const marker = { payee: "Zyxwv Synthetic Payee", amountMinor: -424_217, booking: "SYNBK7Q" };
    const rec = { ...expense(`${marker.payee} ref ${marker.booking}`, marker.amountMinor) };
    await h.app.inject({ method: "POST", url: "/v1/transactions", headers: a.headers, payload: rec });
    await h.app.inject({ method: "GET", url: `/v1/transactions/${rec.id}`, headers: a.headers });
    await h.app.inject({ method: "POST", url: "/v1/transactions", headers: a.headers, payload: { ...rec, postings: "bad" } });
    const logs = h.logs.join("\n");
    expect(logs.length).toBeGreaterThan(0);
    for (const s of [marker.payee, "424217", "4242.17", marker.booking, a.csrf, a.cookie.split("=")[1]!, OWNER_A, "mongodb://", "mongodb+srv://"]) expect(logs).not.toContain(s);
    // the shipped web bundle carries no secrets or connection strings
    const dist = new URL("../../apps/web/dist/assets/", import.meta.url).pathname;
    expect(existsSync(dist), "build apps/web first (e2e global setup does)").toBe(true);
    const bundle = readdirSync(dist).filter((f) => f.endsWith(".js")).map((f) => readFileSync(dist + f, "utf8")).join("\n");
    for (const re of [/mongodb(\+srv)?:\/\/[^"'\s]+@/, /sk-[A-Za-z0-9]{20,}/, /SESSION_SECRET|OWNER_ENROLLMENT|MONGODB_URI/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, new RegExp(marker.payee)]) expect(bundle).not.toMatch(re);
    await h.close();
  });

  it("Scenario: Block outbound requests to private addresses", async () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.9", "192.168.1.1", "169.254.169.254", "0.0.0.0", "100.64.0.1", "::1", "fe80::1", "fd00::1", "::ffff:127.0.0.1"]) expect(isPrivateAddress(ip), ip).toBe(true);
    expect(isPrivateAddress("93.184.216.34")).toBe(false);
    const calls: string[] = [];
    const fetchImpl = async (url: string) => { calls.push(url); return new Response("", { status: 302, headers: { location: "https://internal.example/meta" } }); };
    const resolve = async (host: string) => (host === "rates.example" ? ["93.184.216.34"] : host === "internal.example" ? ["169.254.169.254"] : ["127.0.0.1"]);
    const opts = { allowHosts: ["rates.example", "internal.example", "loop.example"], resolve, fetchImpl };
    await expect(safeFetch("https://loop.example/x", opts)).rejects.toThrow(/private/);
    await expect(safeFetch("https://not-allowed.example/x", opts)).rejects.toThrow(/allowlist/);
    await expect(safeFetch("http://rates.example/x", opts)).rejects.toThrow(/https/);
    await expect(safeFetch("https://127.0.0.1/x", opts)).rejects.toThrow(/allowlist|private/);
    await expect(safeFetch("https://rates.example/x", opts)).rejects.toThrow(/private/); // redirect to metadata IP refused
    expect(calls).toEqual(["https://rates.example/x"]);                                   // never connected to a private address
  });

  it("refuses to start against another environment's database", () => {
    expect(() => assertDatabaseForEnv("test", "north_prod")).toThrow(/north_test/);
    expect(() => assertDatabaseForEnv("prod", "north_dev")).toThrow();
    expect(() => assertDatabaseForEnv("prod", "pankra")).toThrow();
    expect(() => assertDatabaseForEnv("prod", "north_prod")).not.toThrow();
  });
});

describe("static PWA serving", () => {
  it("serves the shell with a strict CSP and never escapes the web root", async () => {
    const dist = new URL("../../apps/web/dist", import.meta.url).pathname;
    const h = await app({ staticDir: dist });
    const index = await h.app.inject({ method: "GET", url: "/" });
    expect(index.statusCode).toBe(200);
    expect(index.headers["content-security-policy"]).toMatch(/script-src 'self'/);
    expect(index.headers["content-security-policy"]).not.toMatch(/'unsafe-inline'|'unsafe-eval'/);
    // Slice 75: WebAssembly compilation only (the on-phone model); JavaScript eval and inline scripts stay blocked.
    expect(index.headers["content-security-policy"]).toMatch(/script-src 'self' 'wasm-unsafe-eval';/);
    for (const url of ["/../../../../etc/passwd", "/%2e%2e/%2e%2e/etc/passwd", "/assets/..%2f..%2f..%2fpackage.json"]) {
      const r = await h.app.inject({ method: "GET", url });
      expect(r.body).not.toMatch(/root:x:0|"workspaces"/);
    }
    const api404 = await h.app.inject({ method: "GET", url: "/v1/nope" });
    expect(api404.json()).toEqual({ code: "NOT_FOUND" });
    await h.close();
  });
});
