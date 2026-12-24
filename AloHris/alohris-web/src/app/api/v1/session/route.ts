import { credentials, sameOrigin, session, signIn, signOut } from "~/server/_utils/session";
const failures = new Map<string, { count: number; until: number }>();
const fail = () =>
  Response.json({ error: "Check your company code, username and password." }, { status: 401 });
export async function POST(req: Request) {
  if (!sameOrigin(req) || !req.headers.get("content-type")?.startsWith("application/json"))
    return new Response(null, { status: 403 });
  const data = credentials.safeParse(await req.json().catch(() => null));
  if (!data.success) return fail();
  const key = data.data.code + ":" + data.data.login;
  const now = Date.now();
  for (const [k, entry] of failures) if (entry.until <= now) failures.delete(k);
  const state = failures.get(key) ?? { count: 0, until: now + 60000 };
  if (state.count >= 10 || failures.size >= 2000)
    return Response.json({ error: "Please try again in a minute." }, { status: 429 });
  failures.set(key, { ...state, count: state.count + 1 });
  try {
    if (await signIn(data.data)) {
      failures.delete(key);
      return Response.json({ ok: true });
    }
  } catch {}
  return fail();
}
export async function GET() {
  const user = await session();
  return Response.json(user, {
    status: user ? 200 : 401,
    headers: { "Cache-Control": "no-store" },
  });
}
export async function DELETE(req: Request) {
  if (!sameOrigin(req)) return new Response(null, { status: 403 });
  await signOut();
  return new Response(null, { status: 204 });
}
