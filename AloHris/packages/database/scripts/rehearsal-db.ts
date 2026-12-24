import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import pg from "pg";
import { createRouter } from "../src/clients.ts";
import { root, pkg, transaction } from "./local.ts";
import { ensureRoles, migrate, reserve } from "./migrate.ts";

export function runDocker(args: string[], env: Record<string, string> = {}, input?: Buffer) {
  const proc = spawnSync("docker", args, {
    env: { ...process.env, ...env },
    input,
    maxBuffer: 64 * 1024 * 1024,
    timeout: 90000,
  });
  if (proc.status !== 0)
    throw Error(
      "Docker " +
        args[0] +
        " failed (" +
        proc.status +
        "). Check Docker Desktop and the selected container.",
    );
  return proc.stdout;
}

export function report(name: string, data: object) {
  const dir = join(root, "artifacts", "phase1");
  mkdirSync(dir, { recursive: true });
  const json = JSON.stringify(data, null, 2);
  writeFileSync(join(dir, name + ".json"), json + "\n");
  console.log(json);
}

// Disposable Postgres cluster, including roles. Never connect to the application database.
export async function scratch() {
  const random = () => randomBytes(32).toString("hex");
  const name = "alohris-rehearsal-" + randomUUID();
  const env = {
    POSTGRES_USER: "alohris_owner",
    POSTGRES_DB: "alohris",
    POSTGRES_PASSWORD: random(),
    WEB_DB_PASSWORD: random(),
    AUTOMATION_DB_PASSWORD: random(),
    MIGRATION_DB_PASSWORD: random(),
  };
  const id = runDocker(
    [
      "run",
      "-d",
      "--rm",
      "--name",
      name,
      "--publish",
      "127.0.0.1::5432",
      "--tmpfs",
      "/var/lib/postgresql/data:rw,size=2g",
      "--mount",
      "type=bind,src=" +
        join(root, "infra", "docker", "postgres", "10-roles.sql") +
        ",dst=/docker-entrypoint-initdb.d/10-roles.sql,readonly",
      ...Object.keys(env).flatMap((key) => ["-e", key]),
      "postgres:16-alpine",
    ],
    env,
  )
    .toString()
    .trim();
  if (!/^[a-f0-9]{64}$/.test(id)) throw Error("Invalid scratch container id");
  const stop = () => runDocker(["stop", "-t", "5", id]);
  const cleanup = () => {
    try {
      stop();
    } finally {
      process.exit(130);
    }
  };
  process.once("SIGINT", cleanup);
  try {
    const address = runDocker(["port", id, "5432/tcp"])
      .toString()
      .trim()
      .match(/^127\.0\.0\.1:(\d+)$/);
    if (!address) throw Error("Expected an isolated loopback port");
    const config = { host: "127.0.0.1", port: Number(address[1]), database: "alohris" };
    const owner = new pg.Pool({
      ...config,
      user: "alohris_owner",
      password: env.POSTGRES_PASSWORD,
      max: 4,
      connectionTimeoutMillis: 2500,
    });
    const db = new pg.Pool({
      ...config,
      user: "alohris_migrate",
      password: env.MIGRATION_DB_PASSWORD,
      max: 6,
    });
    for (let n = 0; ; n++) {
      try {
        await owner.query("SELECT 1");
        break;
      } catch (e) {
        if (n >= 45) throw e;
        await sleep(500);
      }
    }
    await transaction(db, async (tx) => {
      await tx.query("CREATE SCHEMA platform; SET LOCAL search_path TO platform,pg_temp");
      await tx.query(
        readFileSync(join(pkg, "prisma/platform/migrations/0001_initial/migration.sql"), "utf8"),
      );
    });
    const passwords = new Map<string, string>();
    function credential(key: string, create = false) {
      if (create && !passwords.has(key)) passwords.set(key, random());
      const value = passwords.get(key);
      if (!value) throw Error("Unknown scratch login");
      return value;
    }
    const web = createRouter(config, "web", env.WEB_DB_PASSWORD, credential, 8);
    const jobs = createRouter(config, "job", env.AUTOMATION_DB_PASSWORD, credential, 4);
    async function provision(code: string) {
      const request = randomUUID();
      const t = await reserve(db, code, request);
      await ensureRoles(owner, t, credential);
      await migrate(db, t);
      return { t, request };
    }
    return {
      id,
      db,
      owner,
      web,
      jobs,
      provision,
      webPassword: env.WEB_DB_PASSWORD,
      async close() {
        try {
          await Promise.all([jobs.close(), web.close()]);
          await Promise.all([db.end(), owner.end()]);
        } finally {
          process.removeListener("SIGINT", cleanup);
          stop();
        }
      },
    };
  } catch (e) {
    process.removeListener("SIGINT", cleanup);
    stop();
    throw e;
  }
}
