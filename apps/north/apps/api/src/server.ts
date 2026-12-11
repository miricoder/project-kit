/**
 * Production entry. Secrets are read from files (Docker secrets / host secret store), never
 * from the repository: NORTH_MONGODB_URI_FILE, NORTH_OWNER_TOKEN_SHA256_FILE.
 */
import { readFileSync } from "node:fs";
import { buildApp, connectMongo } from "./app.ts";
import { OllamaProvider } from "../../../packages/ai/src/index.ts";

const need = (k: string): string => { const v = process.env[k]; if (!v) throw new Error(`missing ${k}`); return v; };
const secret = (k: string): string => readFileSync(need(k), "utf8").trim();
const env = need("NORTH_ENV") as "dev" | "test" | "prod";

const client = await connectMongo(secret("NORTH_MONGODB_URI_FILE"));
const { app } = await buildApp({
  env, dbName: process.env.NORTH_DB_NAME ?? `north_${env}`, client, origin: need("NORTH_ORIGIN"),
  owners: [{ ownerId: "owner", tokenSha256: secret("NORTH_OWNER_TOKEN_SHA256_FILE") }],
  sessionTtlMs: Number(process.env.NORTH_SESSION_TTL_MS ?? 12 * 3600_000),
  logSink: (line) => process.stdout.write(line + "\n"),
  ...(process.env.NORTH_OLLAMA_URL ? { model: new OllamaProvider({ baseUrl: process.env.NORTH_OLLAMA_URL, model: process.env.NORTH_OLLAMA_MODEL ?? "qwen3:4b", digest: need("NORTH_OLLAMA_DIGEST") }) } : {}),
  ...(process.env.NORTH_STATIC_DIR ? { staticDir: process.env.NORTH_STATIC_DIR } : {}),
});
await app.listen({ host: process.env.HOST ?? "127.0.0.1", port: Number(process.env.PORT ?? 8787) });
