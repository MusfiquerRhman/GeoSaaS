import { reference, jobId, attempts } from "@alohris/job-contracts";
import type { Binding } from "@alohris/database";
import { db } from "../server/db.js";
import { metrics, publishers } from "../server/redis.js";
import { daily } from "../schedulers/reports.js";

async function publish(binding: Binding) {
  return db.use(binding, async (c) => {
    const batch = await c.outboxEvent.findMany({
      where: {
        ...binding,
        failedAt: null,
        processed: { none: {} },
        OR: [{ publishedAt: null }, { publishedAt: { lt: new Date(Date.now() - 30000) } }],
      },
      include: { event: { select: { requestId: true } } },
      orderBy: [{ publishedAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }],
      take: 25,
    });
    for (const row of batch) {
      const data = reference.safeParse({
        ...binding,
        version: row.payloadVersion,
        kind: row.kind,
        outboxId: row.id,
        eventId: row.eventId,
        correlationId: row.event.requestId,
        replay: row.replay,
      });
      if (!data.success) {
        await c.outboxEvent.updateMany({
          where: { id: row.id, replay: row.replay },
          data: { failedAt: new Date() },
        });
        metrics.failed++;
        continue;
      }
      const ref = data.data;
      const queue = publishers[ref.kind];
      if (row.publishedAt) {
        // The last attempt may have exhausted its Redis retries while PostgreSQL was unavailable.
        const state = await queue.getJobState(jobId(ref));
        if (state === "failed") {
          const failed = await c.outboxEvent.updateMany({
            where: { id: row.id, replay: row.replay, processed: { none: {} }, failedAt: null },
            data: { failedAt: new Date() },
          });
          metrics.failed += failed.count;
          continue;
        }
        if (state !== "unknown") {
          await c.outboxEvent.updateMany({
            where: { id: row.id, replay: row.replay, failedAt: null },
            data: { publishedAt: new Date() },
          });
          continue;
        }
      }
      // If Redis loses acknowledged work, a later sweep re-enqueues the same key.
      await queue.add(ref.kind, ref, {
        jobId: jobId(ref),
        attempts,
        backoff: { type: "exponential", delay: 1000 },
        removeOnComplete: { count: 500, age: 86400 },
        removeOnFail: { count: 500, age: 604800 },
      });
      await c.outboxEvent.updateMany({
        where: { id: row.id, replay: row.replay, failedAt: null },
        data: { publishedAt: new Date() },
      });
      metrics.dispatched++;
    }
    await daily(c, binding.tenantId + "-" + binding.generation);
    const oldest = await c.outboxEvent.findFirst({
      where: { ...binding, processed: { none: {} }, failedAt: null },
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    });
    return oldest ? Math.max(Date.now() - oldest.createdAt.valueOf(), 0) : 0;
  });
}

export async function sweep() {
  let after: string | undefined;
  let oldest = 0;
  let errors = 0;
  await publishers["history.employee"].getJobCounts("waiting", "active");
  metrics.redisReady = true;
  do {
    const tenants = await db.listActive(after);
    for (const row of tenants) {
      try {
        oldest = Math.max(oldest, await publish({ tenantId: row.id, generation: row.generation }));
      } catch {
        errors++;
        console.error("Tenant dispatch failed. Retrying on next sweep.");
      }
    }
    after = tenants.length === 50 ? tenants.at(-1)?.id : undefined;
  } while (after);
  metrics.oldestPendingMs = oldest;
  metrics.tenantErrors = errors;
  metrics.lastPoll = Date.now();
}
