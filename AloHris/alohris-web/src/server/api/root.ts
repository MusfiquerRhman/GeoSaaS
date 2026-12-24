import { router } from "./trpc";
import { employees, jobs } from "./index";
export const appRouter = router({ employees, jobs });
export type AppRouter = typeof appRouter;
