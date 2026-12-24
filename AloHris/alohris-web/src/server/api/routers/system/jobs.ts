import { router, protectedProcedure as auth } from "../../trpc";
import { keySchema, sampleSchema } from "~/server/services/directory";
export const jobs = router({
  list: auth.query(({ ctx }) => ctx.service.jobs()),
  get: auth
    .input(keySchema)
    .query(async ({ ctx, input }) => (await ctx.service.jobs(input.id))[0] ?? null),
  sample: auth.input(sampleSchema).mutation(({ ctx, input }) => ctx.service.sample(input)),
  replay: auth.input(keySchema).mutation(({ ctx, input }) => ctx.service.replay(input)),
});
