import { initTRPC, TRPCError } from "@trpc/server";
import { session } from "~/server/_utils/session";
import { service } from "~/server/services/directory";
export async function context() {
  return { user: await session() };
}
const t = initTRPC.context<Awaited<ReturnType<typeof context>>>().create();
export const router = t.router;
export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.user) throw new TRPCError({ code: "UNAUTHORIZED" });
  return next({ ctx: { ...ctx, user: ctx.user, service: service(ctx.user) } });
});
