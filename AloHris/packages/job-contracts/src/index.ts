import { z } from "zod";
export const kinds = ["history.employee", "notification.test", "report.daily"] as const;
export type Kind = (typeof kinds)[number];
export const queues: Record<Kind, string> = {
  "history.employee": "alohris-history",
  "notification.test": "alohris-notifications",
  "report.daily": "alohris-reports",
};
export const reference = z.strictObject({
  tenantId: z.uuid(),
  generation: z.int().positive(),
  eventId: z.uuid(),
  outboxId: z.uuid(),
  correlationId: z.uuid(),
  kind: z.enum(kinds),
  version: z.literal(1),
  replay: z.int().nonnegative(),
});
export type Reference = z.infer<typeof reference>;
export const jobId = (r: Reference) => [r.tenantId, r.generation, r.outboxId, r.replay].join("-");
export const attempts = 3;
export function consumer(kind: Kind) {
  return {
    "history.employee": "employee-history",
    "notification.test": "admin-notification",
    "report.daily": "daily-summary",
  }[kind];
}
