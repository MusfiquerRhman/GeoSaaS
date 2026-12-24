import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseEnv } from "node:util";
import pg from "pg";
import { root } from "../local.ts";

export const geo = resolve(process.env.GEOPUNCH_ROOT || join(root, "../../GeoPunch"));
export const app = join(geo, "geo_punch_next_app");
export const tables = [
  "company",
  "departments",
  "designations",
  "employees",
  "offices",
  "office_locations",
  "attendance_record",
  "trusted_devices",
] as const;
export type Table = (typeof tables)[number];
export const sha = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
export type Rows = Record<Table, Record<string, unknown>[]>;

export async function metadata(c: pg.Client | pg.PoolClient) {
  const columns = (
    await c.query(
      `SELECT table_name || '.' || column_name AS field,
   udt_name AS type,is_nullable AS nullable,character_maximum_length AS length,datetime_precision AS precision
   FROM information_schema.columns WHERE table_schema='public' AND table_name=ANY($1::text[]) ORDER BY 1`,
      [tables],
    )
  ).rows;
  const indexes = (
    await c.query(
      `SELECT indexname FROM pg_indexes WHERE schemaname='public'
     AND tablename=ANY($1::text[]) ORDER BY 1`,
      [tables],
    )
  ).rows.map((r) => String(r.indexname));
  return { columns, indexes };
}

// Return only a masked, consistent logical snapshot. Even opaque row IDs are
// remapped inside PostgreSQL using an ephemeral salt shared by all FK references.
export async function readSource() {
  const uri = parseEnv(readFileSync(join(app, ".env"), "utf8")).DATABASE_URL;
  if (!uri || !/^postgres(ql)?:/.test(uri))
    throw Error("Expected GeoPunch PostgreSQL configuration");
  const url = new URL(uri);
  const plain = process.argv.includes("--masked-no-tls");
  const c = new pg.Client({
    host: url.hostname,
    port: Number(url.port || 5432),
    database: decodeURIComponent(url.pathname.slice(1)),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    application_name: "alohris_masked_rehearsal",
    ssl: !plain,
    options: "-c default_transaction_read_only=on -c statement_timeout=20000 -c lock_timeout=2000",
    connectionTimeoutMillis: 10000,
  });
  // Refuse a server request for a cleartext password on non-TLS installations.
  if (plain)
    c.connection.prependListener("authenticationCleartextPassword", () =>
      c.connection.stream.destroy(new Error("Cleartext login refused")),
    );
  const salt = randomBytes(32).toString("hex");
  const key = (col: string) =>
    `substr(encode(sha256(convert_to($1::text || ${col}::text,'UTF8')),'hex'),1,32)::uuid`;
  const mask = (col: string) => `CASE WHEN ${col} IS NOT NULL THEN 'masked' END`;
  const fields: Record<Table, string> = {
    company: "'Company '||row_number() over(order by id) AS name",
    departments: "'Department '||row_number() over(order by id) AS department_name",
    designations: "'Designation '||row_number() over(order by id) AS designations",
    employees: `'EMP-'||row_number() over(order by id) AS id_card_no,'Employee '||row_number() over(order by id) AS name,
     ${key("department_id")} AS department_id,${key("company_id")} AS company_id,${key("designation_id")} AS designation_id,
     ${mask("phone_no")} AS phone_no, CASE WHEN email IS NOT NULL THEN 'test-'||row_number() over(order by id)||'@example.invalid' END AS email,
     is_active,is_admin,is_read_only`,
    offices: `'Office '||row_number() over(order by id) AS name,${key("company_id")} AS company_id`,
    office_locations: `${key("office_id")} AS office_id,0.0 AS latitude,0.0 AS longitude,${mask("address")} AS address`,
    attendance_record: `${key("employee_id")} AS employee_id,0.0 AS latitude,0.0 AS longitude,
     encode(sha256(convert_to(selfie_url,'UTF8')),'hex') AS selfie_url,
     submitted_at::text AS submitted_at,status,${mask("notes")} AS notes,${mask("address")} AS address,
     ${key("nearest_office_location")} AS nearest_office_location, CASE WHEN distance IS NOT NULL THEN 0 END AS distance`,
    trusted_devices: `${key("employee_id")} AS employee_id,encode(sha256(convert_to($1::text||id::text,'UTF8')),'hex') AS credential_hash,
      'Masked' AS name, status, version, requested_at::text AS requested_at, reviewed_at::text AS reviewed_at,
      ${key("reviewed_by")} AS reviewed_by,last_sign_in_at::text AS last_sign_in_at`,
  };
  try {
    await c.connect();
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const {
      rows: [state],
    } = await c.query(`SELECT current_setting('transaction_read_only') AS read_only,
    current_setting('timezone') AS timezone,current_setting('server_version_num') AS version,
    (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS tls`);
    assert.equal(state.read_only, "on");
    if (!plain) assert.equal(state.tls, true);
    const catalog = await metadata(c);
    const {
      rows: [identities],
    } = await c.query(`SELECT count(*)::int AS employees,
    count(*) FILTER(WHERE nullif(btrim(id_card_no),'') IS NULL)::int AS missing_card,
    (count(id_card_no)-count(DISTINCT lower(btrim(id_card_no))))::int AS duplicates,
    count(*) FILTER(WHERE nullif(hashed_password,'') IS NOT NULL)::int AS hashed,
    count(*) FILTER(WHERE nullif(password,'') IS NOT NULL)::int AS plaintext,
    count(*) FILTER(WHERE is_read_only)::int AS read_only,
    count(*) FILTER(WHERE company_id IS NULL OR department_id IS NULL)::int AS no_unit,
    count(*) FILTER(WHERE name IS NULL OR btrim(name)='')::int AS no_name FROM public.employees`);
    const {
      rows: [punches],
    } = await c.query(`SELECT count(*)::int AS rows, count(notes)::int AS notes,
    min(submitted_at)::text AS first,max(submitted_at)::text AS last,count(distinct selfie_url)::int AS distinct_refs,
    count(*) FILTER(WHERE selfie_url LIKE '/api/geo_punch/uploads/%')::int AS private,
    count(*) FILTER(WHERE selfie_url LIKE '/uploads/%')::int AS legacy,
    count(*) FILTER(WHERE employee_id IS NULL OR submitted_at IS NULL)::int AS missing_link_or_time
    FROM public.attendance_record`);
    const rows = {} as Rows;
    for (const table of tables) {
      rows[table] = (
        await c.query(`SELECT ${key("id")} AS id, ${fields[table]} FROM public.${table}`, [salt])
      ).rows;
    }
    assert.equal(punches.rows, rows.attendance_record.length);
    assert.equal(identities.employees, rows.employees.length);
    return { state, catalog, identities, punches, rows };
  } finally {
    await c.query("ROLLBACK").catch(() => {});
    await c.end();
  }
}
