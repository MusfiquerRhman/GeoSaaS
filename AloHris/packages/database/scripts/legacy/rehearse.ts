import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { report, scratch } from "../rehearsal-db.ts";
import { transaction } from "../local.ts";
import { projectHistory } from "../project-history.ts";
import { app, geo, tables, metadata, readSource, sha } from "./source.ts";
import { photos } from "./photos.ts";
import { checkDownloads } from "./auth-check.ts";

function inventory() {
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", geo, ...args], { encoding: "utf8" });
  const changes = git("status", "--short").trimEnd().split("\n").filter(Boolean);
  const source = readFileSync(join(app, "prisma/schema.prisma"), "utf8");
  const fields: string[] = [];
  for (const table of tables) {
    const model = source.split("model " + table + " {")[1]?.split("}")[0];
    if (!model) throw Error("Missing GeoPunch Prisma model " + table);
    for (const line of model.split("\n")) {
      const m = line
        .trim()
        .match(/^(\w+)\s+(String|Int|Float|Boolean|DateTime|device_trust_status)\??\s*/);
      if (m) fields.push(table + "." + m[1]);
    }
  }
  return {
    head: git("rev-parse", "--short", "HEAD").trim(),
    tracked: changes.filter((s) => !s.startsWith("??")).length,
    untracked: changes.filter((s) => s.startsWith("??")).length,
    fields: fields.sort(),
  };
}

async function restore(c: pg.PoolClient, snapshot: Awaited<ReturnType<typeof readSource>>) {
  const ddl = readFileSync(join(geo, "SQL/CREATE TABLES.sql"), "utf8").replaceAll("\r\n", "\n");
  if (sha(ddl) !== "c822f55851c8269bc361b801042e2aa7ae40e0cc4b9843b7f9710f87ae5b2407")
    throw Error("Review the new GeoPunch DDL first");
  await c.query("SET LOCAL search_path TO public,pg_temp");
  await c.query(ddl);
  const staging = await metadata(c);
  const diffs = staging.columns
    .filter(
      (col) => !snapshot.catalog.columns.some((src) => JSON.stringify(col) === JSON.stringify(src)),
    )
    .map((r) => r.field);
  const extra = snapshot.catalog.columns
    .filter((col) => !staging.columns.some((src) => src.field === col.field))
    .map((r) => r.field);
  const counts: Record<string, number> = {};
  for (const table of tables) {
    const rows = snapshot.rows[table];
    const result = await c.query(
      `INSERT INTO public.${table} SELECT * FROM jsonb_populate_recordset(NULL::public.${table}, $1::jsonb)`,
      [JSON.stringify(rows)],
    );
    counts[table] = result.rowCount ?? 0;
    assert.equal(counts[table], rows.length);
  }
  const required = [
    "employees.is_read_only",
    "attendance_record.notes",
    "trusted_devices.credential_hash",
  ];
  for (const field of required) assert.ok(snapshot.catalog.columns.some((c) => c.field === field));
  const fields = inventory();
  const databaseFields = snapshot.catalog.columns.map((c) => String(c.field));
  const { fields: modelFields, ...tree } = fields;
  return {
    tree,
    counts,
    sqlTypeOrNullabilityDifferences: diffs,
    extraColumns: extra,
    modelOnly: modelFields.filter((f) => !databaseFields.includes(f)),
    databaseOnly: databaseFields.filter((f) => !modelFields.includes(f)),
    sqlOnlyIndexes: staging.indexes.filter((n) => !snapshot.catalog.indexes.includes(n)),
    dbOnlyIndexes: snapshot.catalog.indexes.filter((n) => !staging.indexes.includes(n)),
    patchFieldsPresent: required,
  };
}

async function main() {
  const source = await readSource();
  const refs = new Set(source.rows.attendance_record.map((r) => String(r.selfie_url)));
  const files = await photos(refs);
  const s = await scratch();
  try {
    const baseline = await transaction(s.db, (c) => restore(c, source));
    const quality = source.identities;
    if (
      quality.no_unit ||
      quality.duplicates ||
      quality.missing_card ||
      quality.no_name ||
      source.punches.missing_link_or_time
    ) {
      throw Error("Review missing source values or duplicate identifiers before import");
    }
    const { t } = await s.provision("GEOPUNCH-REHEARSAL");
    const labels = [...refs].map((hash) => ({ hash, state: files.state(hash) }));
    const actor = randomUUID();
    const result = await transaction(s.db, async (c) => {
      await c.query(`SET LOCAL search_path TO ${t.schemaName},pg_temp`);
      await c.query("INSERT INTO workspace(id,time_zone) VALUES ($1,'Asia/Dhaka')", [t.id]);
      await c.query("INSERT INTO users(id,login,is_admin) VALUES ($1,'migration-service',false)", [
        actor,
      ]);
      await c.query(
        "SELECT set_config('alohris.actor_id',$1,true), set_config('alohris.request_id',$2,true)",
        [actor, randomUUID()],
      );
      await c.query(`
        INSERT INTO companies(id,name) SELECT id,name FROM public.company;
        INSERT INTO departments(id,name) SELECT id,department_name FROM public.departments;
        INSERT INTO designations(id,title) SELECT id,designations FROM public.designations;
        INSERT INTO company_departments(company_id,department_id)
          SELECT DISTINCT company_id,department_id FROM public.employees;
        INSERT INTO offices(id,company_id,name,time_zone) SELECT id,company_id,name,'Asia/Dhaka' FROM public.offices;
        INSERT INTO office_locations(id,office_id,latitude,longitude,address)
          SELECT id,office_id,latitude,longitude,address FROM public.office_locations;
        INSERT INTO employees(id,employee_no,name,phone,email)
          SELECT id,id_card_no,name,phone_no,email FROM public.employees;
        INSERT INTO employment_assignments(employee_id,company_id,department_id,designation_id,starts_on)
          SELECT id,company_id,department_id,designation_id,current_date FROM public.employees;
        INSERT INTO users(id,employee_id,login,is_admin,is_active,is_read_only)
          SELECT id,id,lower(id_card_no),coalesce(is_admin,false),coalesce(is_active,false),is_read_only FROM public.employees;
        INSERT INTO trusted_devices(id,user_id,credential_hash,status,legacy_metadata)
          SELECT id,employee_id,credential_hash,status::text,to_jsonb(d)-'credential_hash' FROM public.trusted_devices d;
        INSERT INTO attendance_events(id,employee_id,submitted_by,client_event_id,occurred_at,kind,
          legacy_submitted_at,legacy_status,notes,address,latitude,longitude,distance,location_id)
          SELECT id,employee_id,employee_id,id,submitted_at AT TIME ZONE 'UTC','legacy',
          submitted_at,status,notes,address,latitude,longitude,distance,nearest_office_location FROM public.attendance_record;
      `);
      await c.query(
        `INSERT INTO evidence(tenant_id,attendance_id,source_reference_hash,verification_state,storage_key)
         SELECT $1::uuid,a.id,a.selfie_url,ref.state,
         CASE WHEN ref.state='verified' THEN $1::text||'/legacy/'||a.selfie_url END
         FROM public.attendance_record a JOIN jsonb_to_recordset($2::jsonb) AS ref(hash text,state text) ON ref.hash=a.selfie_url`,
        [t.id, JSON.stringify(labels)],
      );
      await c.query("UPDATE users SET is_active=false WHERE id=$1", [actor]);
      const {
        rows: [counts],
      } = await c.query(`SELECT
        (SELECT count(*)::int FROM companies) AS company,(SELECT count(*)::int FROM departments) AS departments,
        (SELECT count(*)::int FROM designations) AS designations,(SELECT count(*)::int FROM offices) AS offices,
        (SELECT count(*)::int FROM office_locations) AS office_locations,(SELECT count(*)::int FROM employees) AS employees,
        (SELECT count(*)::int FROM trusted_devices) AS trusted_devices,(SELECT count(*)::int FROM attendance_events) AS attendance_record`);
      assert.deepEqual(counts, baseline.counts);
      const {
        rows: [checks],
      } = await c.query(`SELECT
        (SELECT count(*)::int FROM employees e JOIN public.employees src USING(id)
          JOIN users u ON u.employee_id=e.id JOIN employment_assignments ea ON ea.employee_id=e.id
          WHERE (src.company_id,src.department_id,src.designation_id,src.is_read_only,src.name,src.id_card_no,src.email,src.phone_no,
                 coalesce(src.is_active,false),coalesce(src.is_admin,false)) IS NOT DISTINCT FROM
            (ea.company_id,ea.department_id,ea.designation_id,u.is_read_only,e.name,e.employee_no,e.email,e.phone,u.is_active,u.is_admin)) AS employees,
        (SELECT count(*)::int FROM attendance_events e JOIN public.attendance_record src USING(id)
          JOIN evidence f ON f.attendance_id=e.id
          WHERE f.tenant_id=(SELECT id FROM workspace) AND f.source_reference_hash=src.selfie_url
            AND e.kind='legacy' AND e.shift_id IS NULL AND e.occurred_at AT TIME ZONE 'UTC'=src.submitted_at
            AND (src.employee_id,src.submitted_at,src.status,src.notes,src.address,src.latitude,src.longitude,src.distance,src.nearest_office_location)
              IS NOT DISTINCT FROM (e.employee_id,e.legacy_submitted_at,e.legacy_status,e.notes,e.address,e.latitude,e.longitude,e.distance,e.location_id)) AS punches,
        (SELECT count(*)::int FROM evidence) AS evidence,
        (SELECT count(*)::int FROM audit_events) AS audits,
        (SELECT count(*)::int FROM outbox_events) AS jobs,
        (SELECT count(notes)::int FROM attendance_events) AS notes`);
      assert.equal(checks.employees, counts.employees);
      assert.equal(checks.audits, counts.employees);
      assert.equal(checks.jobs, counts.employees);
      assert.equal(checks.punches, counts.attendance_record);
      assert.equal(checks.evidence, counts.attendance_record);
      assert.equal(checks.notes, source.punches.notes);
      const { rows: statuses } = await c.query(
        "SELECT legacy_status AS status,count(*)::int AS count FROM attendance_events GROUP BY 1 ORDER BY 1",
      );
      const { rows: original } = await c.query(
        "SELECT status,count(*)::int AS count FROM public.attendance_record GROUP BY 1 ORDER BY 1",
      );
      assert.deepEqual(statuses, original);
      const { rows: days } =
        await c.query(`SELECT (occurred_at AT TIME ZONE 'Asia/Dhaka')::date::text AS day, count(*)::int AS n
         FROM attendance_events GROUP BY 1 ORDER BY 1`);
      const { rows: legacyDays } =
        await c.query(`SELECT (submitted_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Dhaka')::date::text AS day, count(*)::int AS n
         FROM public.attendance_record GROUP BY 1 ORDER BY 1`);
      assert.deepEqual(days, legacyDays);
      const {
        rows: [mapped],
      } = await c.query(`SELECT count(*)::int AS total, count(storage_key)::int AS linked,
        count(*) FILTER(WHERE verification_state='missing_local')::int AS unresolved FROM evidence`);
      assert.equal(mapped.total, source.punches.rows);
      assert.equal(
        mapped.linked,
        source.rows.attendance_record.filter(
          (r) => files.state(String(r.selfie_url)) === "verified",
        ).length,
      );
      await c.query("UPDATE platform.tenants SET state='active' WHERE id=$1", [t.id]);
      return { counts, checks, statuses, dhakaDaysCompared: days.length, mapped };
    });
    const b = await s.jobs.resolve("GEOPUNCH-REHEARSAL");
    const history = await s.jobs.use(b, (c) => projectHistory(c, b));
    assert.equal(history, quality.employees);
    assert.equal(await s.jobs.use(b, (c) => projectHistory(c, b)), 0);
    const downloads = await checkDownloads(s, files);
    const photoGate =
      result.mapped.linked === result.mapped.total && result.mapped.total > 0
        ? "matched"
        : "blocked";
    report("geopunch-dry-run", {
      testedAt: new Date(),
      photoGate,
      source: source.state,
      quality,
      punches: source.punches,
      baseline,
      ...result,
      history,
      photos: files.summary,
      downloads,
    });
  } finally {
    await s.close();
  }
}
main().catch((e) => {
  // Keep source data and connection details out of terminal and CI logs.
  const location = String(e.stack)
    .split("\n")
    .filter((line) => line.includes(".ts:"))
    .slice(0, 2);
  console.error(
    "Rehearsal failed",
    e.code ?? e.name,
    e.table ?? "",
    e.column ?? "",
    e.message?.startsWith("Photo route check") ? e.message : "",
    location,
  );
  process.exitCode = 1;
});
