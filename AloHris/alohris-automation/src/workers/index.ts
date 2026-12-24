import { Worker, type Job } from "bullmq";
import {
  attempts,
  reference,
  consumer,
  queues,
  kinds,
  type Kind,
  type Reference,
} from "@alohris/job-contracts";
import { db } from "../server/db.js";
import { connection, metrics } from "../server/redis.js";
import { history } from "./history/history.worker.js";
import { notification } from "./notifications/notification.worker.js";
import { report } from "./reports/report.worker.js";

export async function perform(ref: Reference, last: boolean) {
  const { tenantId, generation, outboxId, kind } = ref;
  return db.use({ tenantId, generation }, async (c) => {
    const row = await c.outboxEvent.findFirst({
      where: {
        id: outboxId,
        tenantId,
        generation,
        kind,
        replay: ref.replay,
        eventId: ref.eventId,
        payloadVersion: ref.version,
        failedAt: null,
        event: { requestId: ref.correlationId },
      },
      include: { event: true, processed: true },
    });
    if (!row || row.processed.length) return;
    const attempt = await c.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM outbox_events WHERE id=${outboxId}::uuid FOR UPDATE`;
      const prior = await tx.jobRun.findFirst({
        where: { outboxId },
        orderBy: { attempt: "desc" },
      });
      if (prior?.state === "running")
        await tx.jobRun.update({
          where: { id: prior.id },
          data: { endedAt: new Date(), state: "interrupted" },
        });
      return tx.jobRun.create({
        data: { outboxId, attempt: (prior?.attempt ?? 0) + 1, state: "running" },
      });
    });
    metrics.queueWaitMs = Date.now() - row.createdAt.valueOf();
    try {
      const output =
        kind === "report.daily"
          ? await report(c, ref, row.runKey)
          : kind === "notification.test"
            ? notification(row.event)
            : {};
      await c.$transaction(async (tx) => {
        const marker = await tx.processedEvent.createMany({
          data: [{ outboxId, consumer: consumer(kind), output }],
          skipDuplicates: true,
        });
        if (marker.count && kind === "history.employee") await history(tx, row.event);
        await tx.jobRun.update({
          where: { id: attempt.id },
          data: { state: "completed", endedAt: new Date() },
        });
      });
      metrics.completed++;
      metrics.completionMs = Date.now() - row.createdAt.valueOf();
    } catch (error) {
      await c.$transaction(async (tx) => {
        await tx.jobRun.update({
          where: { id: attempt.id },
          data: {
            endedAt: new Date(),
            state: last ? "failed" : "retry",
            errorCode: "PROCESSING_FAILED",
          },
        });
        if (last)
          await tx.outboxEvent.updateMany({
            where: { id: outboxId, replay: ref.replay, processed: { none: {} } },
            data: { failedAt: new Date() },
          });
      });
      if (last) metrics.failed++;
      else metrics.retries++;
      throw error;
    }
  });
}

const locks = new Map<string, Promise<void>>();
async function handle(kind: Kind, job: Job) {
  const ref = reference.parse(job.data);
  if (ref.kind !== kind) throw Error("Wrong queue");
  const key = ref.tenantId + "-" + kind;
  const before = locks.get(key) ?? Promise.resolve();
  const run = before.catch(() => {}).then(() => perform(ref, job.attemptsMade + 1 >= attempts));
  locks.set(key, run);
  try {
    await run;
  } finally {
    if (locks.get(key) === run) locks.delete(key);
  }
}
export function startWorkers() {
  return kinds.map((kind) => {
    const worker = new Worker(queues[kind], (job) => handle(kind, job), {
      connection,
      concurrency: kind === "report.daily" ? 1 : 2,
    });
    worker.on("error", () => {
      metrics.redisReady = false;
    });
    worker.on("failed", () => console.error("Job failed in " + kind));
    return worker;
  });
}
