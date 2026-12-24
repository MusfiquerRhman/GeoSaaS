import { requestSample, type TenantClient } from "@alohris/database";
// The database owns the time-zone-specific date and the unique per-period key.
const next = new Map<string, number>();
export async function daily(c: TenantClient, key: string) {
  if ((next.get(key) ?? 0) > Date.now()) return;
  await requestSample(c, "report.daily", null);
  next.set(key, Date.now() + 60_000);
}
