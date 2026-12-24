import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";
import { z } from "zod";
import { sameOrigin, session } from "~/server/_utils/session";
import {
  service,
  keySchema,
  querySchema,
  createSchema,
  updateSchema,
  sampleSchema,
} from "~/server/services/directory";

async function handler(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const json = (data: unknown, status = 200) =>
    Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
  if (!sameOrigin(req)) return json({ error: "Forbidden" }, 403);
  const user = await session();
  if (!user) return json({ error: "Sign in first" }, 401);
  const api = service(user);
  const { path } = await ctx.params;
  const [part, id, action] = path;
  const method = req.method;
  const body = async () => req.json().catch(() => null);
  try {
    if (part === "employees" && path.length === 1) {
      if (method === "GET") {
        const p = new URL(req.url).searchParams;
        return json(
          await api.list(
            querySchema.parse({
              search: p.get("search") ?? "",
              limit: Number(p.get("limit") ?? 10),
              offset: Number(p.get("offset") ?? 0),
            }),
          ),
        );
      }
      if (method === "POST") return json(await api.create(createSchema.parse(await body())), 201);
    }
    if (part === "employees" && path.length === 2) {
      if (method === "GET") return json(await api.get(keySchema.parse({ id })));
      if (method === "PATCH")
        return json(await api.update(updateSchema.parse({ ...(await body()), employeeId: id })));
    }
    if (part === "jobs") {
      if (path.length === 1 && method === "GET") return json(await api.jobs());
      if (path.length === 2 && method === "GET") {
        const [row] = await api.jobs(keySchema.parse({ id }).id);
        return row ? json(row) : json({ error: "Not found" }, 404);
      }
      if (path.length === 1 && method === "POST")
        return json(await api.sample(sampleSchema.parse(await body())), 202);
      if (path.length === 3 && action === "replay" && method === "POST")
        return json(await api.replay(keySchema.parse({ id })), 202);
      if (path.length === 3 && action === "download" && method === "GET") {
        const file = await api.report(keySchema.parse({ id }));
        const data = await readFile(
          join(process.env.REPORT_DIR ?? "reports", user.tenantId, file + ".csv"),
        );
        return new Response(new Uint8Array(data), {
          headers: {
            "Content-Type": "text/csv",
            "Content-Disposition": 'attachment; filename="employee-summary.csv"',
            "Cache-Control": "private, no-store",
          },
        });
      }
    }
    return json({ error: "Not found" }, 404);
  } catch (e) {
    if (e instanceof z.ZodError) return json({ error: "Invalid request" }, 400);
    if (e instanceof TRPCError) return json({ error: e.message }, getHTTPStatusCodeFromError(e));
    return json({ error: "Service unavailable" }, 503);
  }
}
export { handler as GET, handler as POST, handler as PATCH };
