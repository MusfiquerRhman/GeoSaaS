import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient as Registry } from "./generated/platform/client.ts";
import { PrismaClient as TenantClient } from "./generated/tenant/client.ts";
import type { PoolConfig } from "pg";

export type Purpose = "web" | "job";
export type Binding = { tenantId: string; generation: number };
export type Workspace = { id: string; schemaName: string; generation: number };
export type Connection = Pick<PoolConfig, "host" | "port" | "database">;
export type { TenantClient };

export function schemaFor(id: string) {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) throw Error("Invalid tenant ID");
  return "t_" + id.replaceAll("-", "");
}

export function roleFor(id: string, purpose: Purpose) {
  if (purpose !== "web" && purpose !== "job") throw Error("Invalid database role");
  return schemaFor(id) + "_" + purpose;
}

export function normalizeCode(input: string) {
  const code = input.trim().toUpperCase();
  if (code.length > 32 || !/^[A-Z0-9]+(-[A-Z0-9]+)*$/.test(code))
    throw Error("Invalid company code");
  return code;
}

export function createRouter(
  connection: Connection,
  purpose: Purpose,
  registryPassword: string,
  passwordFor: (role: string) => string,
  capacity = 3,
) {
  const options = {
    ...connection,
    max: 1,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 5000,
  };
  const registry = new Registry({
    adapter: new PrismaPg(
      {
        ...options,
        user: purpose === "web" ? "alohris_web" : "alohris_automation",
        password: registryPassword,
      },
      { schema: "platform" },
    ),
  });
  if (!Number.isInteger(capacity) || capacity < 1) throw Error("Invalid client capacity");
  type Entry = { client: Promise<TenantClient>; leases: number };
  const clients = new Map<string, Entry>();
  const queue: Array<() => void> = [];
  let active = 0,
    evictions = 0;
  let closed = false;

  // Reserve a slot synchronously, even while the previous pool is disconnecting.
  function acquire(schema: string, id: string) {
    let entry = clients.get(schema);
    if (entry) clients.delete(schema);
    else {
      const user = roleFor(id, purpose);
      const password = passwordFor(user);
      let released: Promise<void> = Promise.resolve();
      if (clients.size >= capacity) {
        const idle = [...clients].find(([, e]) => e.leases === 0);
        if (!idle) throw Error("No idle tenant slot");
        clients.delete(idle[0]);
        released = idle[1].client.then((client) => client.$disconnect());
        evictions++;
      }
      entry = {
        leases: 0,
        client: released.then(
          () =>
            new TenantClient({
              adapter: new PrismaPg({ ...options, user, password }, { schema }),
            }),
        ),
      };
    }
    entry.leases++;
    clients.set(schema, entry);
    return entry;
  }

  // Sign-in discovery only. The caller still has to authenticate the account.
  async function resolve(input: string): Promise<Binding> {
    if (closed) throw Error("Router closed");
    const row = await registry.companyCode.findFirst({
      where: { code: normalizeCode(input), retiredAt: null, tenant: { state: "active" } },
      select: { tenantId: true, tenant: { select: { generation: true } } },
    });
    if (!row) throw Error("Workspace unavailable");
    return { tenantId: row.tenantId, generation: row.tenant.generation };
  }

  // Only trusted session/job metadata belongs here. Never accept a schema or role from a request.
  async function use<T>(binding: Binding, fn: (client: TenantClient) => Promise<T>): Promise<T> {
    if (!binding || !Number.isSafeInteger(binding.generation) || binding.generation < 1)
      throw Error("Invalid binding");
    const schema = schemaFor(binding.tenantId);
    if (closed) throw Error("Router closed");
    if (active < capacity) active++;
    else {
      if (queue.length >= 128) throw Error("Tenant queue at capacity");
      await new Promise<void>((resolve) => queue.push(resolve));
    }
    let entry: Entry | undefined;
    try {
      const tenant = await registry.tenant.findFirst({
        where: { id: binding.tenantId, state: "active", generation: binding.generation },
        select: { schemaName: true },
      });
      if (tenant?.schemaName !== schema) throw Error("Workspace unavailable");
      entry = acquire(schema, binding.tenantId);
      return await fn(await entry.client);
    } finally {
      if (entry) entry.leases--;
      const next = queue.shift();
      if (next) next();
      else active--;
    }
  }

  return {
    resolve,
    use,
    async listActive(after?: string) {
      return registry.tenant.findMany({
        where: { state: "active", ...(after && { id: { gt: after } }) },
        select: { id: true, generation: true },
        orderBy: { id: "asc" },
        take: 50,
      });
    },
    async ready() {
      await registry.tenant.count();
    },
    get evictions() {
      return evictions;
    },
    get size() {
      return clients.size;
    },
    async close() {
      closed = true;
      while (active) await new Promise((resolve) => setTimeout(resolve, 10));
      await Promise.all([
        registry.$disconnect(),
        ...Array.from(clients.values(), (e) => e.client.then((c) => c.$disconnect())),
      ]);
      clients.clear();
    },
  };
}
