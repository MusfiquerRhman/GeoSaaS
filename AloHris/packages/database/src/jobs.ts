import type { TenantClient } from "./clients.ts";
import { randomUUID } from "node:crypto";
export async function requestSample(
  c: TenantClient,
  kind: "notification.test" | "report.daily",
  actor: string | null,
  request: string = randomUUID(),
) {
  const [row] = await c.$queryRaw<
    { id: string }[]
  >`SELECT request_sample(${kind}::text,${actor}::uuid,${request}::uuid) AS id`;
  return row.id;
}
export async function replayFailed(c: TenantClient, id: string, actor: string) {
  const [row] = await c.$queryRaw<
    { ok: boolean }[]
  >`SELECT replay_failed(${id}::uuid,${actor}::uuid) AS ok`;
  return row.ok;
}
