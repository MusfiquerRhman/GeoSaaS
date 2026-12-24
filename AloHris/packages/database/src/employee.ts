import type { TenantClient } from "./clients.ts";
import { randomUUID } from "node:crypto";

export async function addEmployee(
  db: TenantClient,
  change: { name: string; employeeNo: string; actorId: string; requestId: string },
) {
  const { name, employeeNo, actorId, requestId } = change;
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(current_schema()),hashtext(${requestId}::text))`;
    const actor = await tx.user.findFirst({
      where: { id: actorId, admin: true, active: true, readOnly: false },
      select: { id: true },
    });
    if (!actor) throw Error("Admin required");
    await tx.$queryRaw`SELECT set_config('alohris.actor_id',${actorId},true),set_config('alohris.request_id',${requestId},true)`;
    const prior = await tx.auditEvent.findFirst({
      where: { entity: "employees", actorId, requestId },
    });
    if (prior) {
      const data = prior.after as { name: string; employeeNo: string };
      if (prior.action !== "ADDED" || data.name !== name || data.employeeNo !== employeeNo)
        throw Error("Request ID already used");
      return prior;
    }
    const id = randomUUID();
    await tx.employee.create({ data: { id, name, employeeNo }, select: { id: true } });
    return tx.auditEvent.findFirstOrThrow({ where: { recordId: id, requestId } });
  });
}

type Change = {
  employeeId: string;
  name: string;
  expectedRevision: number;
  actorId: string;
  requestId: string;
};

// A deliberately small, admin-only first write. Expand per-user authorization in Phase 4.
export async function renameEmployee(db: TenantClient, change: Change) {
  const { employeeId, expectedRevision, actorId, requestId } = change;
  const name = change.name.trim();
  if (!name || !Number.isSafeInteger(expectedRevision)) throw Error("Invalid employee change");
  return db.$transaction(async (tx) => {
    // Concurrent retries through either API must observe the original result.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(current_schema()),hashtext(${requestId}::text))`;
    const actor = await tx.user.findFirst({
      where: { id: actorId, active: true, admin: true, readOnly: false },
      select: { id: true },
    });
    if (!actor) throw Error("Admin required");
    const key = { actorId, requestId, entity: "employees", recordId: employeeId };
    const prior = await tx.auditEvent.findFirst({
      where: { actorId, requestId, entity: "employees" },
    });
    if (prior) {
      const saved = prior.after as { name?: string } | null;
      if (
        prior.action !== "UPDATE" ||
        prior.recordId !== employeeId ||
        prior.revision !== expectedRevision + 1 ||
        saved?.name !== name
      ) {
        throw Error("Request ID already used");
      }
      return prior;
    }
    await tx.$queryRaw`SELECT set_config('alohris.actor_id',${actorId},true),
      set_config('alohris.request_id',${requestId},true)`;
    await tx.employee.update({
      where: { id: employeeId, revision: expectedRevision },
      data: { name, revision: { increment: 1 } },
    });
    return tx.auditEvent.findUniqueOrThrow({ where: { actorId_requestId_entity_recordId: key } });
  });
}
