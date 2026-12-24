import { test } from "node:test";
import assert from "node:assert/strict";
import { accountKey } from "@alohris/shared-types";
import { createQueryClient, clearAccount } from "../src/trpc/query-client";
import { formSchema, updateSchema } from "../src/app/(authed)/admin/employees/config/formSchema";
test("clear query and mutation caches on account changes", () => {
  const c = createQueryClient();
  const a = {
    tenantId: "A",
    generation: 1,
    userId: "1",
    login: "owner",
    readOnly: false,
    code: "A",
  };
  assert.notEqual(accountKey(a), accountKey({ ...a, tenantId: "B" }));
  assert.notEqual(accountKey(a), accountKey({ ...a, userId: "2" }));
  c.setQueryData(["employees"], [a]);
  c.getMutationCache().build(c, { mutationKey: ["employees"] });
  clearAccount(c);
  assert.equal(c.getQueryCache().getAll().length, 0);
  assert.equal(c.getMutationCache().getAll().length, 0);
});
test("the shared profile schema rejects blank names and tenant overrides", () => {
  assert.equal(formSchema.safeParse({ name: "  ", employeeNo: "42" }).success, false);
  assert.equal(
    formSchema.safeParse({ name: "Approved", employeeNo: "42", tenantId: "B" }).success,
    false,
  );
  assert.equal(updateSchema.safeParse({ name: "New", expectedRevision: 0 }).success, false);
});
