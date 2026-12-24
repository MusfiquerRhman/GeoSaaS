import { Queue } from "bullmq";
import { kinds, queues, type Kind, type Reference } from "@alohris/job-contracts";

const url = new URL(process.env.REDIS_URL ?? "");
export const connection = {
  host: url.hostname,
  port: Number(url.port || 6379),
  username: url.username || undefined,
  password: decodeURIComponent(url.password),
  db: Number(url.pathname.slice(1) || 0),
  maxRetriesPerRequest: null,
  ...(url.protocol === "rediss:" ? { tls: {} } : {}),
};
export const publishers = Object.fromEntries(
  kinds.map((k) => {
    const queue = new Queue<Reference>(queues[k], {
      connection: { ...connection, maxRetriesPerRequest: 1, connectTimeout: 3000 },
    });
    queue.on("error", () => {
      metrics.redisReady = false;
    });
    return [k, queue];
  }),
) as Record<Kind, Queue<Reference>>;
export const metrics = {
  redisReady: false,
  dispatched: 0,
  completed: 0,
  retries: 0,
  failed: 0,
  oldestPendingMs: 0,
  lastPoll: 0,
  queueWaitMs: 0,
  completionMs: 0,
  tenantErrors: 0,
};
