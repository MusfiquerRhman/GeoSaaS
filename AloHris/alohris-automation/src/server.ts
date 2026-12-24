import { createServer } from "node:http";
import { db } from "./server/db.js";
import { metrics, publishers } from "./server/redis.js";
import { sweep } from "./dispatcher/index.js";
import { startWorkers } from "./workers/index.js";
const workers = startWorkers();
let stopping = false;
let current: Promise<void> | undefined;
const tick = () => {
  if (stopping || current) return;
  current = sweep()
    .catch(() => {
      metrics.redisReady = false;
    })
    .finally(() => {
      current = undefined;
    });
};
tick();
const timer = setInterval(tick, 2000);
const server = createServer((req, res) => {
  const ready =
    !stopping &&
    metrics.redisReady &&
    metrics.tenantErrors === 0 &&
    Date.now() - metrics.lastPoll < 60000;
  if (req.url !== "/healthz") {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(ready ? 200 : 503, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ready, ...metrics }));
});
server.listen(4100, "127.0.0.1");
async function stop() {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  server.close();
  const timeout = setTimeout(() => process.exit(1), 50000).unref();
  await Promise.all(workers.map((w) => w.close()));
  await current;
  await Promise.all(Object.values(publishers).map((q) => q.close()));
  await db.close();
  clearTimeout(timeout);
}
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    void stop();
  });
