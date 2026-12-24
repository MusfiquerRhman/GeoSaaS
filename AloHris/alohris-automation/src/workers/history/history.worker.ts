import type { TenantClient } from "@alohris/database";
type Transaction = Omit<
  TenantClient,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends" | "$use"
>;
export async function history(
  tx: Transaction,
  event: { id: string; recordId: string; revision: number; entity: string },
) {
  if (event.entity !== "employees") throw Error("Unexpected source");
  await tx.employeesHistory.create({
    data: { eventId: event.id, recordId: event.recordId, revision: event.revision },
  });
  return { revision: event.revision };
}
