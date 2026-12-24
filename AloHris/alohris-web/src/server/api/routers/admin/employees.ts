import { router, protectedProcedure as auth } from "../../trpc";
import { keySchema, createSchema, updateSchema, querySchema } from "~/server/services/directory";
export const employees = router({
  list: auth.input(querySchema).query(({ ctx, input }) => ctx.service.list(input)),
  get: auth.input(keySchema).query(({ ctx, input }) => ctx.service.get(input)),
  create: auth.input(createSchema).mutation(({ ctx, input }) => ctx.service.create(input)),
  update: auth.input(updateSchema).mutation(({ ctx, input }) => ctx.service.update(input)),
});
