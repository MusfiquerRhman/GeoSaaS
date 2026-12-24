// Run only against the local, disposable ALO-A/B/C fixtures. The test pauses their Redis service.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { schemaFor } from "../src/clients.ts";
import { codes, checkTarget, docker, pool, root, fixtureRequest } from "../scripts/local.ts";

checkTarget();
const address = docker(["port", "web", "3000"]).toString().trim();
assert.match(address, /^127\.0\.0\.1:\d+$/);
const base = "http://" + address;
const db = pool();
const owners = parseEnv(readFileSync(join(root, ".env.owners"), "utf8"));
const sessions: string[] = [];
const tenants: string[] = [];

async function http(i: number, path: string, method = "GET", body?: unknown, expected = 200) {
  const res = await fetch(base + path, {
    redirect: "error",
    method,
    headers: {
      cookie: sessions[i] ?? "",
      origin: base,
      "content-type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  assert.equal(res.status, expected, method + " " + path + " returned " + res.status);
  if (method === "POST" && path === "/api/v1/session") {
    const cookie = res.headers.get("set-cookie");
    if (!cookie || !cookie.includes("HttpOnly")) throw Error("Missing protected session");
    sessions[i] = cookie.split(";")[0];
  }
  if (path.endsWith("/download")) return res.text();
  return res.status === 204 ? null : res.json();
}

async function until(check: () => Promise<boolean>) {
  for (let n = 0; n < 100; n++) {
    if (await check()) return;
    await delay(400);
  }
  throw Error("Timed out waiting for background processing");
}
async function employee(i: number) {
  const list = await http(i, "/api/v1/employees?search=EMP-001");
  const person = list.items.find((p: { employeeNo: string }) => p.employeeNo === "EMP-001");
  assert.ok(person && person.name.startsWith("Employee " + codes[i]));
  return person as { id: string; name: string; revision: number };
}
function update(i: number, p: { revision: number }) {
  return {
    name: "Employee " + codes[i] + " v" + (p.revision + 1),
    expectedRevision: p.revision,
    requestId: randomUUID(),
  };
}
const schema = (i: number) => schemaFor(tenants[i]);
const submit = (kind: string) =>
  http(0, "/api/v1/jobs", "POST", { kind, requestId: randomUUID() }, 202);
async function history(i: number, eventId: string) {
  const { rows } = await db.query(
    `SELECT h.revision, round(1000*extract(epoch FROM j.started_at-o.created_at))::int AS wait_ms,
 round(1000*extract(epoch FROM j.ended_at-o.created_at))::int AS completion_ms
 FROM ${schema(i)}.employees_history h JOIN ${schema(i)}.outbox_events o ON o.event_id=h.event_id
 JOIN ${schema(i)}.job_runs j ON o.id=j.outbox_id WHERE h.event_id=$1 AND j.state='completed'`,
    [eventId],
  );
  return rows;
}
async function measure() {
  const times = [];
  for (let n = 0; n < 10; n++) {
    const t = performance.now();
    await employee(1);
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  return { medianMs: Math.round((times[4] + times[5]) / 2), maxMs: Math.round(times[9]) };
}

async function loadTest() {
  // Stream synthetic CSV in a separate process in the worker container. No personal data or files.
  const b = await employee(1);
  const baseline = await measure();
  const child = spawn(
    "docker",
    [
      "compose",
      "-p",
      "alohris-dev",
      "-f",
      "compose.yaml",
      "-f",
      "compose.dev.yaml",
      "exec",
      "-T",
      "automation",
      "node",
      "--input-type=module",
    ],
    { cwd: root, stdio: ["pipe", "pipe", "inherit"] },
  );
  const exit = once(child, "exit");
  const ready = once(child.stdout, "data");
  child.stdin.end(`
  import {db} from './dist/server/db.js'
  import {createHash} from 'node:crypto'
  const hash=createHash('sha256')
  const binding=await db.resolve("ALO-A")
  await db.use(binding,async c=>{
    for(let i=0;i<100;i++){
      const rows=await c.$queryRawUnsafe('SELECT n::int, current_schema() AS company FROM generate_series(1,10000) n')
      for(const row of rows) hash.update([row.company,i*10000+row.n,'synthetic'].join(',')+'\\n')
      if(i===0)console.log('started')
    }
  })
  hash.digest()
  console.log('done')
  await db.close()`);
  await Promise.race([
    ready,
    exit.then(() => {
      throw Error("Export failed to start");
    }),
  ]);
  let done = false;
  child.stdout.on("data", (chunk) => {
    if (chunk.toString().includes("done")) done = true;
  });
  const t = performance.now();
  const saved = await http(1, "/api/v1/employees/" + b.id, "PATCH", update(1, b));
  const saveMs = Math.round(performance.now() - t);
  assert.ok(!done && child.exitCode === null, "The save should finish while the export is running");
  const concurrent = await measure();
  const overlapped = !done;
  assert.equal((await exit)[0], 0);
  await until(async () => (await history(1, saved.eventId)).length === 1);
  console.log("1M synthetic CSV rows in A, HTTP in B", {
    baseline,
    concurrent,
    overlapped,
    saveMs,
    ...(await history(1, saved.eventId))[0],
  });
}

try {
  for (const [i, code] of codes.entries()) {
    const {
      rows: [fixture],
    } = await db.query(
      `SELECT t.id FROM platform.tenants t JOIN platform.company_codes c ON c.tenant_id=t.id
    JOIN platform.registrations r ON r.tenant_id=t.id WHERE c.code=$1 AND r.request_id=$2 AND t.state='active'`,
      [code, fixtureRequest(code)],
    );
    assert.ok(fixture);
    tenants.push(fixture.id);
    await http(i, "/api/v1/session", "POST", {
      code,
      login: "owner",
      password: owners[code.replace("-", "_")],
    });
    assert.equal((await http(i, "/api/v1/session")).tenantId, fixture.id);
  }
  assert.equal(new Set(tenants).size, 3);
  const sample = {
    name: "Sample employee",
    employeeNo: "TEST-PHASE2",
    requestId: "fa200000-0000-4000-8000-000000000001",
  };
  const [created, duplicate] = await Promise.all([
    http(0, "/api/v1/employees", "POST", sample, 201),
    http(0, "/api/trpc/employees.create", "POST", sample),
  ]);
  assert.deepEqual(created, duplicate.result.data);
  await http(1, "/api/v1/employees/" + created.id, "GET", undefined, 404);
  console.log("PASS concurrent employee creation through REST and tRPC");
  const [a, b, c] = await Promise.all([employee(0), employee(1), employee(2)]);
  await http(0, "/api/v1/employees/" + b.id, "GET", undefined, 404);
  await http(2, "/api/v1/employees/" + a.id, "GET", undefined, 404);
  await http(
    0,
    "/api/v1/employees/" + a.id,
    "PATCH",
    { ...update(0, a), tenantId: tenants[1] },
    400,
  );
  await http(3, "/api/v1/employees", "GET", undefined, 401);
  console.log("PASS isolated profiles and rejected tenant override");
  const path = "/api/v1/employees/" + a.id;
  const change = update(0, a);
  let eventId: string;
  let outboxId: string;
  let message: string;
  try {
    docker(["stop", "redis"]);
    const saved = await http(0, path, "PATCH", change);
    const retry = await http(0, "/api/trpc/employees.update", "POST", {
      ...change,
      employeeId: a.id,
    });
    assert.deepEqual(retry.result.data, saved);
    eventId = saved.eventId;
    const { rows } = await db.query(
      `SELECT o.id FROM ${schema(0)}.audit_events e JOIN ${schema(0)}.outbox_events o ON o.event_id=e.id
    LEFT JOIN ${schema(0)}.employees_history h ON h.event_id=e.id WHERE e.id=$1 AND e.request_id=$2
    AND o.published_at IS NULL AND h.event_id IS NULL`,
      [eventId, change.requestId],
    );
    assert.equal(rows.length, 1);
    outboxId = rows[0].id;
    console.log(
      "PASS same tRPC and REST update, one durable audit event and pending job during Redis outage",
    );
    // Simulate an exhausted delivery of our own test notification to verify authorized replay.
    message = (await submit("notification.test")).id;
    await db.query(
      `UPDATE ${schema(0)}.outbox_events SET failed_at=now() WHERE id=$1 AND kind='notification.test'`,
      [message],
    );
    await http(1, "/api/v1/jobs/" + message + "/replay", "POST", {}, 409);
    await http(0, "/api/v1/jobs/" + message + "/replay", "POST", {}, 202);
    await http(0, "/api/v1/jobs/" + message + "/replay", "POST", {}, 409);
  } finally {
    docker(["up", "-d", "--wait", "redis"]);
    docker(["restart", "automation"]);
  }
  await until(async () => (await history(0, eventId)).length === 1);
  const {
    rows: [ref],
  } = await db.query(
    `SELECT tenant_id AS "tenantId",generation,id AS "outboxId",event_id AS "eventId",
    payload_version AS version,kind,replay FROM ${schema(0)}.outbox_events WHERE id=$1`,
    [outboxId],
  );
  docker(
    ["exec", "-T", "automation", "node", "--input-type=module"],
    Buffer.from(`
    import {perform} from './dist/workers/index.js'
    import {reference} from '@alohris/job-contracts'
    await perform(reference.parse(${JSON.stringify({ ...ref, correlationId: change.requestId })}),true)
    process.exit(0)`),
  );
  assert.equal((await history(0, eventId)).length, 1);
  assert.equal(
    (await http(0, path)).history.filter((r: { revision: number }) => r.revision === a.revision + 1)
      .length,
    1,
  );
  assert.deepEqual(await employee(1), b);
  assert.deepEqual(await employee(2), c);
  await until(async () =>
    (await http(0, "/api/v1/jobs")).some(
      (r: { id: string; message?: string }) => r.id === message && r.message,
    ),
  );
  console.log(
    "PASS worker restart, duplicate delivery, single history projection and failed notification replay",
  );
  const [first, again] = await Promise.all([submit("report.daily"), submit("report.daily")]);
  assert.equal(first.id, again.id);
  const download = "/api/v1/jobs/" + first.id + "/download";
  await until(
    async () =>
      (await db.query(`SELECT FROM ${schema(0)}.processed_events WHERE outbox_id=$1`, [first.id]))
        .rowCount === 1,
  );
  assert.match(await http(0, download), /^date,employee_action,count/);
  await http(1, download, "GET", undefined, 404);
  console.log("PASS one daily report and tenant-restricted CSV download");
  await loadTest();
} finally {
  for (const i of sessions.keys()) {
    await http(i, "/api/v1/session", "DELETE", undefined, 204);
    await http(i, "/api/v1/session", "GET", undefined, 401);
  }
  await db.end();
}
