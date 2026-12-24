import { createHash, randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import pg from "pg";
import { roleFor, schemaFor, type Workspace } from "../src/clients.ts";
import { fixtureRequest, secret, transaction } from "./local.ts";

const directory = new URL("../prisma/tenant/migrations/", import.meta.url);
const migrations = readdirSync(directory)
  .sort()
  .map((name, i) => {
    if (!name.startsWith(String(i + 1).padStart(4, "0") + "_"))
      throw Error("Invalid migration order");
    const sql = readFileSync(new URL(name + "/migration.sql", directory), "utf8").replaceAll(
      "\r\n",
      "\n",
    );
    return { version: i + 1, sql, checksum: createHash("sha256").update(sql).digest("hex") };
  });
export const version = migrations.length;

export async function reserve(
  db: pg.Pool,
  code: string,
  request = fixtureRequest(code),
): Promise<Workspace> {
  return transaction(db, async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [code]);
    const { rows } = await c.query(
      `SELECT t.id, t.schema_name AS "schemaName", t.generation,
      t.state, r.request_id FROM platform.company_codes cc JOIN platform.tenants t ON t.id=cc.tenant_id
      LEFT JOIN platform.registrations r ON r.tenant_id=t.id WHERE cc.code=$1 AND cc.retired_at IS NULL`,
      [code],
    );
    if (rows.length) {
      const row = rows[0];
      if (
        row.request_id !== request ||
        !["active", "provisioning"].includes(row.state) ||
        row.schemaName !== schemaFor(row.id)
      ) {
        throw Error("Refusing to change a non-fixture or unavailable tenant");
      }
      return row;
    }
    const id = randomUUID();
    const schemaName = schemaFor(id);
    await c.query("INSERT INTO platform.tenants(id,name,schema_name) VALUES ($1,$2,$3)", [
      id,
      "Fixture " + code,
      schemaName,
    ]);
    await c.query("INSERT INTO platform.company_codes(code,tenant_id) VALUES ($1,$2)", [code, id]);
    await c.query(
      "INSERT INTO platform.registrations(request_id,tenant_id,verified_at) VALUES ($1,$2,now())",
      [request, id],
    );
    return { id, schemaName, generation: 1 };
  });
}

// The only privileged operations are creating restricted logins and setting their default path.
export async function ensureRoles(owner: pg.Pool, tenant: Workspace, credential = secret) {
  const schema = schemaFor(tenant.id);
  await transaction(owner, async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [schema]);
    for (const purpose of ["web", "job"] as const) {
      const role = roleFor(tenant.id, purpose);
      const { rows } = await c.query(
        `SELECT rolcanlogin AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR
        rolreplication OR rolbypassrls OR EXISTS(SELECT FROM pg_auth_members m WHERE m.member = r.oid))
        AS restricted FROM pg_roles r WHERE rolname=$1`,
        [role],
      );
      if (!rows.length) {
        const password = credential(role, true);
        await c.query(`CREATE ROLE ${role} LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE
          NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 4 PASSWORD ${pg.escapeLiteral(password)}`);
      } else {
        if (!rows[0].restricted) throw Error("Unexpected privileges on fixture login");
        credential(role);
      }
      await c.query(`ALTER ROLE ${role} IN DATABASE alohris SET search_path TO ${schema}, pg_temp`);
    }
    // GRANT CONNECT updates the same database ACL row for every tenant.
    // Lock just this shared operation, after the per-tenant role setup.
    await c.query("SELECT pg_advisory_xact_lock(1729, 1)");
    await c.query(
      `GRANT CONNECT ON DATABASE alohris TO ${roleFor(tenant.id, "web")}, ${roleFor(tenant.id, "job")}`,
    );
  });
}

export async function migrate(
  db: pg.Pool,
  tenant: Workspace,
  beforeCommit?: (c: pg.PoolClient) => Promise<void>,
) {
  const schema = schemaFor(tenant.id);
  const web = roleFor(tenant.id, "web");
  const job = roleFor(tenant.id, "job");
  return transaction(db, async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [schema]);
    const {
      rows: [reg],
    } = await c.query(
      `SELECT schema_name, schema_version FROM platform.tenants
      WHERE id=$1 AND generation=$2 AND state IN ('provisioning','active') FOR UPDATE`,
      [tenant.id, tenant.generation],
    );
    if (reg?.schema_name !== schema || tenant.schemaName !== schema)
      throw Error("Registry mismatch");
    const { rows: applied } = await c.query(
      "SELECT version,checksum FROM platform.tenant_migrations WHERE tenant_id=$1 ORDER BY version",
      [tenant.id],
    );
    if (reg.schema_version !== applied.length || applied.length > migrations.length)
      throw Error("Unexpected migration version");
    if (!applied.length) await c.query(`CREATE SCHEMA ${schema}`);
    await c.query(`SET LOCAL search_path TO ${schema}, pg_temp`);
    for (const m of migrations) {
      const previous = applied[m.version - 1];
      if (previous) {
        if (previous.checksum !== m.checksum || previous.version !== m.version)
          throw Error("Tenant migration drift");
        continue;
      }
      await c.query(m.sql);
      await c.query(
        "INSERT INTO platform.tenant_migrations(tenant_id,version,checksum) VALUES ($1,$2,$3)",
        [tenant.id, m.version, m.checksum],
      );
    }
    await c.query(`REVOKE ALL ON SCHEMA ${schema} FROM PUBLIC;
      GRANT USAGE ON SCHEMA ${schema} TO ${web}, ${job};
      GRANT SELECT ON workspace, companies, departments, company_departments, employees,
        employment_assignments, user_permissions, user_data_scopes, modules, approval_assignments,
        attendance_events, evidence, audit_events, employees_history TO ${web};
      GRANT SELECT (id,login,is_admin,is_active,is_read_only,employee_id) ON users TO ${web};
      GRANT SELECT (password_hash) ON users TO ${web};
      GRANT SELECT, INSERT ON sessions TO ${web};
      GRANT UPDATE (revoked_at) ON sessions TO ${web};
      GRANT INSERT (id,employee_no,name,revision) ON employees TO ${web};
      GRANT SELECT ON outbox_events,job_runs,processed_events TO ${web};
      GRANT EXECUTE ON FUNCTION request_sample(text,uuid,uuid) TO ${web},${job};
      GRANT EXECUTE ON FUNCTION replay_failed(uuid,uuid) TO ${web};
      GRANT SELECT, INSERT, UPDATE ON job_runs TO ${job};
      GRANT UPDATE (published_at,failed_at) ON outbox_events TO ${job};
      GRANT UPDATE (name, revision) ON employees TO ${web};
      GRANT SELECT ON workspace, audit_events, outbox_events, employees_history, processed_events TO ${job};
      GRANT INSERT ON employees_history, processed_events TO ${job}`);
    await c.query("UPDATE platform.tenants SET schema_version=$1 WHERE id=$2", [
      version,
      tenant.id,
    ]);
    await beforeCommit?.(c);
  });
}

export async function seed(
  db: pg.Pool,
  tenant: Workspace,
  code: string,
  request = fixtureRequest(code),
) {
  const schema = schemaFor(tenant.id);
  await transaction(db, async (c) => {
    const {
      rows: [reg],
    } = await c.query(
      `SELECT t.state FROM platform.tenants t
      JOIN platform.registrations r ON r.tenant_id=t.id WHERE t.id=$1 AND r.request_id=$2
      AND t.schema_name=$3 AND t.schema_version=$4 FOR UPDATE OF t`,
      [tenant.id, request, schema, version],
    );
    if (reg?.state === "active") return;
    if (reg?.state !== "provisioning") throw Error("Fixture not ready");
    await c.query(`SET LOCAL search_path TO ${schema}, pg_temp`);
    const [actor, employee, company, department, attendance] = Array.from({ length: 5 }, () =>
      randomUUID(),
    );
    await c.query("INSERT INTO workspace(id,generation) VALUES ($1,$2)", [
      tenant.id,
      tenant.generation,
    ]);
    await c.query("INSERT INTO users(id,login,is_admin) VALUES ($1,'owner',true)", [actor]);
    await c.query("INSERT INTO companies(id,name) VALUES ($1,$2)", [
      company,
      "Operating company " + code,
    ]);
    await c.query("INSERT INTO departments(id,name) VALUES ($1,'Test department')", [department]);
    await c.query("INSERT INTO company_departments(company_id,department_id) VALUES ($1,$2)", [
      company,
      department,
    ]);
    await c.query("INSERT INTO modules(key) VALUES ('employees'),('attendance'),('approvals')");
    await c.query(
      "SELECT set_config('alohris.actor_id',$1,true), set_config('alohris.request_id',$2,true)",
      [actor, request],
    );
    await c.query("INSERT INTO employees(id,employee_no,name) VALUES ($1,'EMP-001',$2)", [
      employee,
      "Employee " + code,
    ]);
    await c.query(
      `INSERT INTO employment_assignments(employee_id,company_id,department_id,starts_on)
      VALUES ($1,$2,$3,current_date)`,
      [employee, company, department],
    );
    await c.query(
      `INSERT INTO attendance_events(id,employee_id,submitted_by,client_event_id,occurred_at,kind)
      VALUES ($1,$2,$3,$4,now(),'fixture')`,
      [attendance, employee, actor, request],
    );
    await c.query("INSERT INTO evidence(tenant_id,attendance_id,storage_key) VALUES ($1,$2,$3)", [
      tenant.id,
      attendance,
      tenant.id + "/fixtures/" + attendance + ".ref",
    ]);
    await c.query(
      `WITH e AS (
      INSERT INTO platform.lifecycle_events(tenant_id,generation,action) VALUES ($1,$2,'fixture.activated')
      RETURNING tenant_id,generation,id)
      INSERT INTO platform.outbox_events(tenant_id,generation,event_id,kind)
      SELECT tenant_id,generation,id,'lifecycle.activated' FROM e`,
      [tenant.id, tenant.generation],
    );
    await c.query("UPDATE platform.tenants SET state='active' WHERE id=$1", [tenant.id]);
  });
}
