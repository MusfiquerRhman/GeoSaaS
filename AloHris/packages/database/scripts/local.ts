// Development CLI only. None of the application clients import this file.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { createRouter, type Purpose } from "../src/clients.ts";

export const root = fileURLToPath(new URL("../../../", import.meta.url));
export const pkg = fileURLToPath(new URL("../", import.meta.url));
const secrets = new URL("../../../.env.phase1", import.meta.url);
const env = parseEnv(readFileSync(new URL("../../../.env", import.meta.url), "utf8"));
const credentials = existsSync(secrets) ? parseEnv(readFileSync(secrets, "utf8")) : {};
function required(key: string) {
  const value = env[key];
  if (!value) throw Error("Missing local configuration for " + key);
  return value;
}
export const connection = {
  host: "127.0.0.1",
  port: Number(process.env.ALOHRIS_DB_PORT ?? env.ALOHRIS_DB_PORT ?? 5434),
  database: "alohris",
};
const compose = ["compose", "-p", "alohris-dev", "-f", "compose.yaml", "-f", "compose.dev.yaml"];
export function docker(args: string[], input?: Buffer) {
  return execFileSync("docker", [...compose, ...args], {
    cwd: root,
    input,
    maxBuffer: 16 * 1024 * 1024,
  });
}

export function checkTarget() {
  const port = docker(["port", "postgres", "5432"]).toString().trim();
  if (port !== "127.0.0.1:" + connection.port)
    throw Error("Expected the local alohris-dev container. Run npm run db:up.");
}

export const codes = ["ALO-A", "ALO-B", "ALO-C"] as const;
export function fixtureRequest(code: string) {
  const n = codes.findIndex((c) => c === code);
  if (n < 0) throw Error("Expected ALO-A, ALO-B or ALO-C");
  return "fa000000-0000-4000-8000-00000000000" + (n + 1);
}

export function secret(role: string, create = false) {
  if (!/^t_[a-f0-9]{32}_(web|job)$/.test(role)) throw Error("Invalid fixture role");
  if (create && !credentials[role]) {
    const value = randomBytes(32).toString("hex");
    appendFileSync(secrets, role + "=" + value + "\n", { mode: 0o600 });
    credentials[role] = value;
  }
  if (!credentials[role]) throw Error("Missing .env.phase1 credential");
  return credentials[role];
}

export function router(purpose: Purpose) {
  return createRouter(
    connection,
    purpose,
    required(purpose === "web" ? "WEB_DB_PASSWORD" : "AUTOMATION_DB_PASSWORD"),
    secret,
  );
}

export function pool(owner = false, database = connection.database) {
  return new pg.Pool({
    ...connection,
    database,
    max: 3,
    connectionTimeoutMillis: 5000,
    user: owner ? "alohris_owner" : "alohris_migrate",
    password: required(owner ? "POSTGRES_PASSWORD" : "MIGRATION_DB_PASSWORD"),
  });
}

export function runPrisma(schema: string, args: string[]) {
  if (schema !== "platform" && !/^t_[a-f0-9]{32}$/.test(schema))
    throw Error("Invalid Prisma target");
  const url = new URL("postgresql://alohris_migrate@127.0.0.1/alohris");
  url.searchParams.set("schema", schema);
  url.port = String(connection.port);
  url.password = required("MIGRATION_DB_PASSWORD");
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", ...args], {
    cwd: pkg,
    stdio: "inherit",
    env: { ...process.env, PRISMA_DIFF_URL: url.href },
  });
}

export async function transaction<T>(db: pg.Pool, work: (client: pg.PoolClient) => Promise<T>) {
  const c = await db.connect();
  try {
    await c.query("BEGIN");
    const result = await work(c);
    await c.query("COMMIT");
    return result;
  } catch (error) {
    await c.query("ROLLBACK");
    throw error;
  } finally {
    c.release();
  }
}
