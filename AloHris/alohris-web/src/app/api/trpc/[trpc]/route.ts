import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { appRouter } from "~/server/api/root";
import { context } from "~/server/api/trpc";
import { sameOrigin } from "~/server/_utils/session";
const handler = (req: Request) => {
  if (!sameOrigin(req)) return new Response(null, { status: 403 });
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext: context,
  });
};
export { handler as GET, handler as POST };
