import type {
  Identity,
  CreateEmployee,
  UpdateEmployee,
  EmployeeSummary,
  JobStatus,
} from "@alohris/shared-types";
import {
  addEmployee,
  renameEmployee,
  requestSample,
  replayFailed,
  type TenantClient,
} from "@alohris/database";
import { bindingOf } from "~/server/_utils/session";
import { kinds, consumer } from "@alohris/job-contracts";
import { database } from "~/server/db";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createSchema, updateSchema } from "~/app/(authed)/admin/employees/config/formSchema";

export { createSchema, updateSchema };
export const keySchema = z.strictObject({ id: z.uuid() });
export const querySchema = z.strictObject({
  search: z.string().trim().max(120).default(""),
  offset: z.int().min(0).max(1000000).default(0),
  limit: z.int().min(1).max(100).default(10),
});
export const sampleSchema = z.strictObject({
  kind: z.enum(kinds).extract(["report.daily", "notification.test"]),
  requestId: z.uuid(),
});
const fields = { id: true, name: true, employeeNo: true, revision: true } as const;
export function service(user: Identity) {
  const binding = bindingOf(user);
  async function run<T>(fn: (c: TenantClient) => Promise<T>, write = false) {
    if (write && user.readOnly) throw new TRPCError({ code: "FORBIDDEN" });
    try {
      return await database().use(binding, fn);
    } catch (e) {
      if (e instanceof TRPCError) throw e;
      const code = (e as { code?: string }).code;
      if (
        code === "P2002" ||
        code === "P2025" ||
        (e instanceof Error && e.message === "Request ID already used")
      )
        throw new TRPCError({
          code: "CONFLICT",
          message: "Check the employee number or reload the latest revision.",
        });
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "The workspace could not complete that request.",
      });
    }
  }
  const mutation = (event: { id: string; recordId: string; revision: number }) => ({
    eventId: event.id,
    id: event.recordId,
    revision: event.revision,
  });
  return {
    list: ({ search, offset, limit }: z.output<typeof querySchema>) =>
      run(async (c) => {
        const contains = { contains: search, mode: "insensitive" as const };
        const where = search ? { OR: [{ employeeNo: contains }, { name: contains }] } : {};
        const [total, items] = await Promise.all([
          c.employee.count({ where }),
          c.employee.findMany({
            where,
            select: fields,
            orderBy: { employeeNo: "asc" },
            take: limit,
            skip: offset,
          }),
        ]);
        return { total, items: items satisfies EmployeeSummary[] };
      }),
    get: ({ id }: { id: string }) =>
      run(async (c) => {
        const employee = await c.employee.findUnique({ where: { id }, select: fields });
        if (!employee) throw new TRPCError({ code: "NOT_FOUND" });
        const history = await c.employeesHistory.findMany({
          where: { recordId: id },
          orderBy: { revision: "desc" },
          take: 25,
          select: {
            revision: true,
            event: {
              select: {
                action: true,
                occurredAt: true,
                before: true,
                after: true,
                actor: { select: { login: true } },
              },
            },
          },
        });
        return {
          ...employee,
          history: history.map((h) => ({
            revision: h.revision,
            action: h.event.action,
            time: h.event.occurredAt.toISOString(),
            actor: h.event.actor.login,
            name: (h.event.after as { name?: string } | null)?.name ?? "",
          })),
        };
      }),
    create: (input: CreateEmployee) =>
      run(async (c) => mutation(await addEmployee(c, { ...input, actorId: user.userId })), true),
    update: (input: UpdateEmployee) =>
      run(async (c) => mutation(await renameEmployee(c, { ...input, actorId: user.userId })), true),
    sample: ({ kind, requestId }: z.output<typeof sampleSchema>) =>
      run(async (c) => ({ id: await requestSample(c, kind, user.userId, requestId) }), true),
    replay: ({ id }: { id: string }) =>
      run(async (c) => {
        if (!(await replayFailed(c, id, user.userId)))
          throw new TRPCError({ code: "CONFLICT", message: "Only failed jobs can be retried." });
        return { id };
      }, true),
    jobs: (id?: string) =>
      run(async (c) => {
        const rows = await c.outboxEvent.findMany({
          where: {
            ...binding,
            id,
            OR: [{ kind: { not: "notification.test" } }, { event: { actorId: user.userId } }],
          },
          take: 60,
          orderBy: { createdAt: "desc" },
          include: {
            processed: true,
            jobs: { orderBy: { attempt: "desc" }, take: 1 },
            event: { select: { actorId: true } },
          },
        });
        return rows.map((r) => {
          const result = r.processed[0],
            last = r.jobs[0];
          const state: JobStatus = result
            ? "completed"
            : r.failedAt
              ? "failed"
              : last?.state === "running"
                ? "running"
                : r.publishedAt
                  ? "queued"
                  : "pending";
          return {
            id: r.id,
            kind: r.kind,
            state,
            attempts: last?.attempt ?? 0,
            createdAt: r.createdAt.toISOString(),
            finishedAt: result?.processedAt.toISOString(),
            error: r.failedAt ? (last?.errorCode ?? "DELIVERY_FAILED") : null,
            message:
              r.kind === "notification.test" && result
                ? (z.object({ message: z.string() }).safeParse(result.output).data?.message ?? null)
                : null,
          };
        });
      }),
    report: ({ id }: { id: string }) =>
      run(async (c) => {
        const r = await c.outboxEvent.findFirst({
          where: {
            ...binding,
            id,
            kind: "report.daily",
            processed: { some: { consumer: consumer("report.daily") } },
          },
          select: { id: true },
        });
        if (!r) throw new TRPCError({ code: "NOT_FOUND" });
        return r.id;
      }),
  };
}
