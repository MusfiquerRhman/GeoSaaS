import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { schemaFor, type Binding } from "../src/clients.ts";
import { docker, pool } from "./local.ts";

async function snapshot(db: pg.Pool, schema: string) {
  const result = await db.query(
    "SELECT tablename FROM pg_tables WHERE schemaname=$1 ORDER BY tablename",
    [schema],
  );
  const counts: Record<string, number> = {};
  for (const { tablename } of result.rows) {
    const table = pg.escapeIdentifier(tablename);
    const {
      rows: [row],
    } = await db.query(`SELECT count(*)::integer AS n FROM ${schema}.${table}`);
    counts[tablename] = row.n;
  }
  const { rows: links } =
    await db.query(`SELECT f.id, f.storage_key, a.id AS attendance, e.id AS employee
    FROM ${schema}.evidence f JOIN ${schema}.attendance_events a ON a.id=f.attendance_id
    JOIN ${schema}.employees e ON e.id=a.employee_id ORDER BY f.id`);
  const { rows: history } = await db.query(`SELECT h.event_id, h.record_id, h.revision, a.after
    FROM ${schema}.employees_history h JOIN ${schema}.audit_events a ON a.id=h.event_id ORDER BY h.event_id`);
  assert.ok(links.length && links.length === counts.evidence);
  assert.ok(history.length && history.length === counts.employees_history);
  return { counts, links, history };
}

// Restore one fixture only, into a freshly created disposable database.
// No SQL for removing a tenant schema, no restore over the live database.
export async function restoreB(b: Binding) {
  const schema = schemaFor(b.tenantId);
  const name = "alohris_restore_" + randomUUID().replaceAll("-", "");
  const admin = pool(true);
  const exec = ["exec", "-T", "postgres"];
  try {
    const {
      rows: [tenant],
    } = await admin.query(
      `SELECT schema_name FROM platform.tenants t JOIN platform.company_codes c
      ON t.id=c.tenant_id WHERE t.id=$1 AND c.code='ALO-B' AND t.state='active'`,
      [b.tenantId],
    );
    assert.equal(tenant?.schema_name, schema);
    const source = await snapshot(admin, schema);
    const dump = docker([
      ...exec,
      "pg_dump",
      "-U",
      "alohris_owner",
      "-d",
      "alohris",
      "-Fc",
      "-n",
      schema,
    ]);
    assert.equal(dump.subarray(0, 5).toString(), "PGDMP");
    await admin.query(`CREATE DATABASE ${name} OWNER alohris_migrate TEMPLATE template0`);
    const restored = pool(false, name);
    try {
      await admin.query(`REVOKE CONNECT ON DATABASE ${name} FROM PUBLIC`);
      docker(
        [
          ...exec,
          "pg_restore",
          "-U",
          "alohris_owner",
          "--role=alohris_migrate",
          "-d",
          name,
          "--exit-on-error",
          "--single-transaction",
          "--no-owner",
        ],
        dump,
      );
      const { rows } = await restored.query(
        "SELECT nspname FROM pg_namespace WHERE nspname ~ '^t_[a-f0-9]{32}$'",
      );
      assert.deepEqual(rows, [{ nspname: schema }]);
      assert.deepEqual(await snapshot(restored, schema), source);
      return {
        tableCount: Object.keys(source.counts).length,
        evidence: source.links.length,
        history: source.history.length,
      };
    } finally {
      await restored.end();
      assert.match(name, /^alohris_restore_[0-9a-f]{32}$/);
      await admin.query(`DROP DATABASE ${name}`);
    }
  } finally {
    await admin.end();
  }
}
