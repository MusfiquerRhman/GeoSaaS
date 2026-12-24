import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { jobId, reference } from "@alohris/job-contracts";
import { notification } from "../src/workers/notifications/notification.worker.js";
test("strict envelopes reject HR data and unsupported versions", () => {
  const r = reference.parse({
    tenantId: randomUUID(),
    eventId: randomUUID(),
    outboxId: randomUUID(),
    correlationId: randomUUID(),
    kind: "notification.test",
    generation: 1,
    version: 1,
    replay: 0,
  });
  assert.equal(reference.safeParse({ ...r, password: "never" }).success, false);
  assert.equal(reference.safeParse({ ...r, version: 2 }).success, false);
  assert.notEqual(jobId(r), jobId({ ...r, replay: 1 }));
  assert.notEqual(jobId(r), jobId({ ...r, generation: 2 }));
  assert.equal(notification({ entity: r.kind, actorId: r.eventId }).recipientId, r.eventId);
});
