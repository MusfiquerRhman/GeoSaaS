import type { Binding, TenantClient } from "../src/clients.ts";

// Exercise the worker's database permissions and idempotency without Redis.
// Only the fixture/bootstrap CLI uses this helper. The running worker owns delivery and retries.
export async function projectHistory(db: TenantClient, binding: Binding) {
  const pending = await db.outboxEvent.findMany({
    where: {
      ...binding,
      kind: "history.employee",
      payloadVersion: 1,
      failedAt: null,
      processed: { none: { consumer: "employee-history" } },
    },
    select: { id: true, event: { select: { id: true, recordId: true, revision: true } } },
    orderBy: { createdAt: "asc" },
  });
  let count = 0;
  for (const row of pending) {
    count += await db.$transaction(async (tx) => {
      const result = await tx.processedEvent.createMany({
        data: [{ outboxId: row.id, consumer: "employee-history" }],
        skipDuplicates: true,
      });
      if (!result.count) return 0;
      await tx.employeesHistory.create({
        data: { eventId: row.event.id, recordId: row.event.recordId, revision: row.event.revision },
      });
      return 1;
    });
  }
  return count;
}
