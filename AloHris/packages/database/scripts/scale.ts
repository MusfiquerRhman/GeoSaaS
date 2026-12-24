import { performance } from "node:perf_hooks";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { scratch, report, runDocker } from "./rehearsal-db.ts";
import { transaction } from "./local.ts";
import { seed, migrate, version } from "./migrate.ts";
import { projectHistory } from "./project-history.ts";
import { roleFor, schemaFor, type Binding } from "../src/clients.ts";
import { renameEmployee } from "../src/employee.ts";

const count = Number(process.argv[2] ?? 100);
const expanded = process.argv.includes("--expanded");
const employees = expanded ? 19 : 1;
const punches = expanded ? 994 : 1;
if (!Number.isSafeInteger(count) || count < 10 || count > 200)
  throw Error("Choose 10 to 200 local test companies");
const round = (n: number) => Math.round(n * 10) / 10;
async function batch(n: number, limit: number, task: (i: number) => Promise<void>) {
  let next = 0;
  const times: number[] = [];
  const start = performance.now();
  const workers = await Promise.allSettled(
    Array.from({ length: Math.min(n, limit) }, async () => {
      while (next < n) {
        const i = next++;
        const tic = performance.now();
        await task(i);
        times.push(performance.now() - tic);
      }
    }),
  );
  for (const w of workers) if (w.status === "rejected") throw w.reason;
  const total = performance.now() - start;
  times.sort((a, b) => a - b);
  return {
    operations: n,
    concurrency: Math.min(n, limit),
    ms: round(total),
    p50ms: round(times[Math.ceil(n * 0.5) - 1]),
    p95ms: round(times[Math.ceil(n * 0.95) - 1]),
    perSecond: round((n * 1000) / total),
  };
}

const s = await scratch();
try {
  const { db, web, jobs } = s;
  const code = (i: number) => "TEST-" + String(i + 1).padStart(3, "0");
  const bindings: Binding[] = [];
  const provision = await batch(count, 4, async (i) => {
    const { t, request } = await s.provision(code(i));
    await seed(db, t, code(i), request);
    bindings[i] = { tenantId: t.id, generation: t.generation };
  });
  const populate = expanded
    ? await batch(count, 4, async (i) => {
        await transaction(db, async (tx) => {
          const schema = schemaFor(bindings[i].tenantId);
          await tx.query(`SET LOCAL search_path TO ${schema},pg_temp`);
          await tx.query(`SELECT set_config('alohris.actor_id',id::text,true),
         set_config('alohris.request_id',gen_random_uuid()::text,true) FROM users WHERE login='owner'`);
          await tx.query(`INSERT INTO employees(employee_no,name)
        SELECT 'EMP-'||lpad(n::text,3,'0'),'Synthetic employee '||n FROM generate_series(2,19) n;
        INSERT INTO users(login,employee_id) SELECT lower(employee_no),id FROM employees;
        INSERT INTO employment_assignments(employee_id,company_id,department_id,starts_on)
          SELECT e.id,u.company_id,u.department_id,current_date FROM employees e CROSS JOIN company_departments u
          WHERE e.employee_no<>'EMP-001';
        WITH roster AS (SELECT id,employee_id,row_number() OVER(ORDER BY login) AS n FROM users WHERE employee_id IS NOT NULL),
          inserted AS (INSERT INTO attendance_events(employee_id,submitted_by,client_event_id,occurred_at,kind)
           SELECT r.employee_id,r.id,gen_random_uuid(),now()-g.i*interval '1 minute','fixture'
           FROM generate_series(1,993) g(i) JOIN roster r ON r.n=1+(g.i%19) RETURNING id)
        INSERT INTO evidence(tenant_id,attendance_id,storage_key)
          SELECT w.id,i.id,w.id::text||'/fixtures/'||i.id::text FROM inserted i CROSS JOIN workspace w`);
        });
      })
    : null;
  const write = await batch(count, 16, async (i) => {
    const b = await web.resolve(code(i));
    assert.deepEqual(b, bindings[i]);
    await web.use(b, async (c) => {
      const actor = await c.user.findUniqueOrThrow({
        where: { login: "owner" },
        select: { id: true },
      });
      const employee = await c.employee.findUniqueOrThrow({ where: { employeeNo: "EMP-001" } });
      assert.equal(employee.name, "Employee " + code(i));
      await renameEmployee(c, {
        actorId: actor.id,
        employeeId: employee.id,
        expectedRevision: 1,
        requestId: randomUUID(),
        name: "Edited " + code(i),
      });
    });
  });
  const history = await batch(count, 8, async (i) => {
    const b = bindings[i];
    await jobs.use(b, async (c) => {
      assert.equal(await projectHistory(c, b), employees + 1);
      assert.equal(await projectHistory(c, b), 0);
    });
  });
  async function reads(width: number, total: number) {
    return batch(total, 24, async (n) => {
      const i = n % width;
      const b = await web.resolve(code(i));
      await web.use(b, async (c) => {
        const record = await c.employee.findUniqueOrThrow({ where: { employeeNo: "EMP-001" } });
        assert.equal(record.name, "Edited " + code(i));
        const [r] = await c.$queryRaw<
          { workspace: string; role: string; history: number; ns: string }[]
        >`SELECT id AS workspace,
          current_user AS role,current_schema() AS ns,(SELECT count(*)::int FROM employees_history) AS history FROM workspace`;
        assert.equal(r.workspace, bindings[i].tenantId);
        assert.equal(r.role, roleFor(bindings[i].tenantId, "web"));
        assert.equal(r.ns, schemaFor(bindings[i].tenantId));
        assert.equal(r.history, employees + 1);
        if (expanded) {
          assert.equal(await c.attendanceEvent.count(), punches);
          assert.equal(await c.evidence.count({ where: { tenantId: b.tenantId } }), punches);
        }
      });
    });
  }
  const warm = await reads(8, Math.max(100, 2 * count));
  const rotating = await reads(count, count * 4);
  const replay = await batch(count, 4, async (i) => {
    const b = bindings[i];
    await migrate(db, {
      id: b.tenantId,
      generation: b.generation,
      schemaName: schemaFor(b.tenantId),
    });
  });
  const {
    rows: [grants],
  } = await db.query(`SELECT count(*)::int AS checked,
  count(*) FILTER(WHERE has_schema_privilege(r.rolname,t.schema_name,'USAGE') OR
   has_table_privilege(r.rolname,t.schema_name||'.employees','SELECT,UPDATE') OR
   has_table_privilege(r.rolname,t.schema_name||'.outbox_events','SELECT'))::int AS unexpected
  FROM pg_roles r CROSS JOIN platform.tenants t WHERE r.rolname ~ '^t_[a-f0-9]{32}_(web|job)$'
  AND left(r.rolname,34)<>t.schema_name`);
  assert.equal(grants.checked, 2 * count * (count - 1));
  assert.equal(grants.unexpected, 0);
  const {
    rows: [storage],
  } =
    await db.query(`SELECT count(*)::int AS tables,sum(pg_total_relation_size(c.oid))::bigint::text AS bytes
   FROM platform.tenants t JOIN pg_namespace n ON t.schema_name=n.nspname JOIN pg_class c ON c.relnamespace=n.oid AND c.relkind='r'`);
  assert.equal(Number(storage.tables), count * 28);
  assert.equal(web.size, 8);
  assert.equal(jobs.size, 4);
  const start = performance.now();
  const dump = runDocker([
    "exec",
    s.id,
    "pg_dump",
    "-U",
    "alohris_owner",
    "-d",
    "alohris",
    "-Fc",
    "-n",
    schemaFor(bindings[0].tenantId),
  ]);
  assert.equal(dump.subarray(0, 5).toString(), "PGDMP");
  const sampleBackup = { ms: round(performance.now() - start), bytes: dump.length };
  report("scale-" + count + (expanded ? "-expanded" : ""), {
    testedAt: new Date(),
    count,
    version,
    employees,
    punches,
    provision,
    populate,
    write,
    history,
    warm,
    rotating,
    replay,
    grants,
    storage,
    sampleBackup,
    clients: {
      web: web.size,
      jobs: jobs.size,
      registry: 2,
      webEvictions: web.evictions,
      jobEvictions: jobs.evictions,
    },
  });
} finally {
  await s.close();
}
