import { mkdir, rename, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { Reference } from "@alohris/job-contracts";
import type { TenantClient } from "@alohris/database";

export async function report(c: TenantClient, ref: Reference, key: string | null) {
  const date = key?.split("/").at(-1);
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error("Invalid report period");
  const dir = join(process.env.REPORT_DIR ?? "reports", ref.tenantId);
  const file = ref.outboxId + ".csv";
  await mkdir(dir, { recursive: true });
  const temp = join(dir, randomUUID() + ".part");
  try {
    const totals = await c.$queryRaw<
      { action: string; total: number }[]
    >`SELECT action::text, count(*)::int AS total FROM audit_events
     WHERE entity='employees' AND (occurred_at AT TIME ZONE (SELECT time_zone FROM workspace))::date=${date}::date
     GROUP BY action ORDER BY action`;
    const lines = [
      "date,employee_action,count",
      ...totals.map((r) => [date, r.action, r.total].join(",")),
    ];
    await writeFile(temp, lines.join("\r\n") + "\r\n", { mode: 0o600, flag: "wx" });
    await rename(temp, join(dir, file));
    return { date, file };
  } finally {
    await rm(temp, { force: true });
  }
}
