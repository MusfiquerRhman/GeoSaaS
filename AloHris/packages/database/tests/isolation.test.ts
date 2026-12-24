import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { checkTarget, codes, fixtureRequest, pool, router, transaction } from "../scripts/local.ts";
import { projectHistory } from "../scripts/project-history.ts";
import { migrate, version } from "../scripts/migrate.ts";
import { restoreB } from "../scripts/restore.ts";
import { roleFor, schemaFor, type Binding, type TenantClient } from "../src/clients.ts";
import { renameEmployee } from "../src/employee.ts";

checkTarget();
const web = router("web");
const jobs = router("job");
const db = pool();
const employee = (c: TenantClient) =>
  c.employee.findUniqueOrThrow({ where: { employeeNo: "EMP-001" } });
const owner = (c: TenantClient) =>
  c.user.findUniqueOrThrow({ where: { login: "owner" }, select: { id: true, admin: true } });

async function snapshot(binding: Binding) {
  const data = await web.use(binding, async (c) => ({
    person: await employee(c),
    events: await c.auditEvent.findMany({ orderBy: { revision: "asc" } }),
    history: await c.employeesHistory.findMany({ orderBy: { revision: "asc" } }),
  }));
  const outbox = await jobs.use(binding, (c) =>
    c.outboxEvent.findMany({ orderBy: { createdAt: "asc" } }),
  );
  return { ...data, outbox };
}

// Require PostgreSQL's insufficient_privilege diagnostic. A syntax or connection error cannot pass.
async function denied(promise: Promise<unknown>) {
  await assert.rejects(promise, (error: Error) => /42501|permission denied/i.test(error.message));
}

test("AloHris PostgreSQL and Prisma integration", async (suite) => {
  suite.after(async () => {
    await Promise.all([web.close(), jobs.close(), db.end()]);
  });
  const bindings = await Promise.all(codes.map((code) => web.resolve(code)));
  const [a, b, c] = bindings;
  const schemas = bindings.map((t) => schemaFor(t.tenantId));
  assert.equal(new Set(schemas).size, 3);
  // Abort the entire suite before any writes if the registry contains non-fixture companies.
  for (const [i, t] of bindings.entries()) {
    const {
      rows: [row],
    } = await db.query(
      `SELECT r.request_id, t.schema_version FROM platform.tenants t
      JOIN platform.registrations r ON r.tenant_id=t.id WHERE t.id=$1`,
      [t.tenantId],
    );
    assert.equal(row.request_id, fixtureRequest(codes[i]));
    assert.equal(row.schema_version, version);
  }

  await suite.test(
    "three active fixtures, canonical codes and distinct local identities",
    async () => {
      assert.deepEqual(await web.resolve("  alo-a "), a);
      await assert.rejects(web.resolve("ALO-UNKNOWN"), /unavailable/);
      await assert.rejects(web.resolve("ALO A"), /Invalid company code/);
      await assert.rejects(
        jobs.use({ ...a, generation: a.generation + 1 }, employee),
        /unavailable/,
      );
      const ids = new Set<string>();
      for (const [i, t] of bindings.entries()) {
        const user = await web.use(t, owner);
        assert.equal(user.admin, true);
        const person = await web.use(t, employee);
        assert.ok(person.name.startsWith("Employee " + codes[i]));
        ids.add(person.id);
        await jobs.use(t, (j) => projectHistory(j, t));
      }
      assert.equal(ids.size, 3);
    },
  );

  await suite.test(
    "90 concurrent Prisma reads and raw queries reuse only three web connections",
    async () => {
      const pids = new Set<number>();
      await Promise.all(
        Array.from({ length: 90 }, async (_, n) => {
          const i = n % 3;
          const binding = await web.resolve(codes[i]);
          await web.use(binding, async (client) => {
            const person = await employee(client);
            const [row] = await client.$queryRaw<
              { id: string; schema: string; login: string; pid: number }[]
            >`
          SELECT id,current_schema() AS schema,current_user AS login,pg_backend_pid() AS pid
          FROM employees WHERE employee_no='EMP-001'`;
            assert.equal(row.id, person.id);
            assert.equal(row.schema, schemas[i]);
            assert.equal(row.login, roleFor(binding.tenantId, "web"));
            assert.ok(person.name.startsWith("Employee " + codes[i]));
            pids.add(row.pid);
          });
        }),
      );
      assert.equal(pids.size, 3);
      assert.equal(web.size, 3);
      assert.equal(jobs.size, 3);
    },
  );

  await suite.test(
    "all six directions deny qualified reads, writes, audit and worker access",
    async () => {
      for (const [i, t] of bindings.entries()) {
        await web.use(t, async (client) => {
          await denied(
            client.$transaction(async (tx) => {
              await tx.$executeRaw`CREATE SCHEMA tenant_should_never_create`;
              throw Error("Unexpected DDL permission");
            }),
          );
          await denied(client.$executeRaw`DELETE FROM audit_events WHERE false`);
          await denied(client.$executeRaw`UPDATE platform.tenants SET name=name WHERE false`);
          for (const [j, other] of schemas.entries()) {
            if (i === j) continue;
            const foreign = await web.use(bindings[j], employee);
            assert.equal(await client.employee.findUnique({ where: { id: foreign.id } }), null);
            // Identifiers come only from schemaFor(UUID). No user-supplied SQL.
            await denied(client.$queryRawUnsafe(`SELECT id FROM ${other}.employees`));
            await denied(
              client.$executeRawUnsafe(`UPDATE ${other}.employees SET name=name WHERE false`),
            );
            await denied(client.$queryRawUnsafe(`SELECT id FROM ${other}.audit_events`));
            await denied(client.$queryRawUnsafe(`SELECT storage_key FROM ${other}.evidence`));
            await denied(
              client.$transaction(async (tx) => {
                await tx.$executeRawUnsafe(
                  `SET LOCAL ROLE ${roleFor(bindings[j].tenantId, "web")}`,
                );
                throw Error("Unexpected membership in another tenant role");
              }),
            );
            await jobs.use(t, async (worker) => {
              await denied(worker.$queryRawUnsafe(`SELECT id FROM ${other}.outbox_events`));
              await denied(
                worker.$queryRawUnsafe(`SELECT event_id FROM ${other}.employees_history`),
              );
            });
          }
        });
        await jobs.use(t, async (worker) => {
          await denied(worker.$queryRaw`SELECT id FROM employees`);
          await denied(worker.$queryRaw`SELECT password_hash FROM users`);
        });
      }
    },
  );

  await suite.test(
    "A update and retry produce one event, one job and one projection. B and C stay unchanged",
    async () => {
      const [before, oldB, oldC] = await Promise.all(bindings.map(snapshot));
      const actor = await web.use(a, owner);
      const change = {
        employeeId: before.person.id,
        name: "Employee ALO-A v" + (before.person.revision + 1),
        expectedRevision: before.person.revision,
        actorId: actor.id,
        requestId: randomUUID(),
      };
      const event = await web.use(a, (client) => renameEmployee(client, change));
      assert.deepEqual(event.before, { name: before.person.name, employeeNo: "EMP-001" });
      assert.deepEqual(event.after, { name: change.name, employeeNo: "EMP-001" });
      assert.equal(event.tenantId, a.tenantId);
      const retry = await web.use(a, (client) => renameEmployee(client, change));
      assert.equal(retry.id, event.id);
      await assert.rejects(
        web.use(a, (client) => renameEmployee(client, { ...change, name: "Changed payload" })),
        /already used/,
      );
      assert.equal(await jobs.use(a, (j) => projectHistory(j, a)), 1);
      assert.equal(await jobs.use(a, (j) => projectHistory(j, a)), 0);
      const after = await snapshot(a);
      assert.equal(after.person.name, change.name);
      assert.equal(after.events.length, before.events.length + 1);
      assert.equal(after.history.length, before.history.length + 1);
      assert.equal(after.outbox.length, before.outbox.length + 1);
      assert.equal(after.history.at(-1)?.eventId, event.id);
      assert.equal(after.outbox.at(-1)?.eventId, event.id);
      assert.deepEqual(await snapshot(b), oldB);
      assert.deepEqual(await snapshot(c), oldC);
    },
  );

  await suite.test(
    "missing context and a forced rollback leave no partial change, audit or outbox",
    async () => {
      const before = await snapshot(a);
      const actor = await web.use(a, owner);
      const where = { id: before.person.id };
      const data = { name: "Must roll back", revision: { increment: 1 } };
      await web.use(a, async (client) => {
        await assert.rejects(client.employee.update({ where, data }), /Missing audit context/);
        await assert.rejects(
          client.$transaction(async (tx) => {
            const request = randomUUID();
            await tx.$queryRaw`SELECT set_config('alohris.actor_id',${actor.id},true),set_config('alohris.request_id',${request},true)`;
            await tx.employee.update({ where, data });
            assert.equal(await tx.auditEvent.count({ where: { requestId: request } }), 1);
            throw Error("rollback test");
          }),
          /rollback test/,
        );
      });
      assert.deepEqual(await snapshot(a), before);
    },
  );

  await suite.test(
    "unique codes, logins, employee numbers, client events and valid scope pairs enforced",
    async () => {
      const schema = schemas[0];
      const invalid = async (sql: string, code: string) =>
        assert.rejects(
          transaction(db, async (tx) => {
            await tx.query(`SET LOCAL search_path TO ${schema},pg_temp`);
            await tx.query(sql);
            throw Error("Expected constraint was missing");
          }),
          { code },
        );
      await invalid(
        "INSERT INTO platform.company_codes(code,tenant_id) SELECT 'ALO-A',id FROM workspace",
        "23505",
      );
      await invalid("INSERT INTO users(login) VALUES ('owner')", "23505");
      await invalid(
        "INSERT INTO employees(employee_no,name) VALUES ('EMP-001','Duplicate')",
        "23505",
      );
      await invalid(
        "INSERT INTO user_data_scopes(user_id,company_id,department_id) SELECT id,gen_random_uuid(),gen_random_uuid() FROM users",
        "23503",
      );
      await invalid(
        `INSERT INTO attendance_events(employee_id,submitted_by,client_event_id,occurred_at,kind)
      SELECT employee_id,submitted_by,client_event_id,occurred_at,kind FROM attendance_events`,
        "23505",
      );
    },
  );

  await suite.test(
    "interrupted B schema change rolls back while A and C are readable, then migration replays",
    async () => {
      const tenant = { id: b.tenantId, generation: b.generation, schemaName: schemas[1] };
      const before = await snapshot(b);
      await assert.rejects(
        migrate(db, tenant, async (tx) => {
          await tx.query("CREATE TABLE migration_interruption_probe (id uuid PRIMARY KEY)");
          await tx.query(
            "UPDATE platform.tenants SET schema_version=schema_version+1 WHERE id=$1",
            [tenant.id],
          );
          const [first, last] = await Promise.all([web.use(a, employee), web.use(c, employee)]);
          assert.notEqual(first.id, last.id);
          throw Error("interrupted upgrade");
        }),
        /interrupted upgrade/,
      );
      const {
        rows: [row],
      } = await db.query(
        "SELECT to_regclass($1) AS probe, schema_version FROM platform.tenants WHERE id=$2",
        [tenant.schemaName + ".migration_interruption_probe", tenant.id],
      );
      assert.equal(row.probe, null);
      assert.equal(row.schema_version, version);
      await Promise.all([migrate(db, tenant), migrate(db, tenant)]);
      assert.deepEqual(await snapshot(b), before);
    },
  );

  await suite.test(
    "B-only backup restores independently with identical table counts, history and evidence links",
    async () => {
      const result = await restoreB(b);
      suite.diagnostic("Restored B: " + JSON.stringify(result));
    },
  );
});
