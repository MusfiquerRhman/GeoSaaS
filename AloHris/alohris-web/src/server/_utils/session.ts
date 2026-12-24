import { cookies } from "next/headers";
import { identify, login, logout, type Binding } from "@alohris/database";
import type { Identity } from "@alohris/shared-types";
import { database } from "~/server/db";
import { z } from "zod";

const cookie = "alohris_session";
export const credentials = z.strictObject({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{1,32}$/),
  login: z.string().trim().toLowerCase().min(1).max(100),
  password: z.string().min(1).max(128),
});
export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") !== "cross-site";
  try {
    const url = new URL(origin);
    return url.host === req.headers.get("host") && ["https:", "http:"].includes(url.protocol);
  } catch {
    return false;
  }
}
function parts(value?: string) {
  if (!value) return;
  const [code, tenantId, generation, token, extra] = value.split(".");
  if (
    extra !== undefined ||
    !token ||
    !/^[a-z0-9_-]{43}$/i.test(token) ||
    !/^[A-Z0-9-]+$/.test(code)
  )
    return;
  return { code, token, binding: { tenantId, generation: Number(generation) } };
}
export async function session(value?: string): Promise<Identity | null> {
  const parsed = parts(value ?? (await cookies()).get(cookie)?.value);
  if (!parsed) return null;
  const { binding, token, code } = parsed;
  try {
    const active = await database().resolve(code);
    if (active.tenantId !== binding.tenantId || active.generation !== binding.generation)
      return null;
    const user = await database().use(binding, (c) => identify(c, binding, token));
    return user
      ? { ...binding, code, userId: user.id, login: user.login, readOnly: user.readOnly }
      : null;
  } catch {
    return null;
  }
}
export async function signIn(data: z.infer<typeof credentials>) {
  const b = await database().resolve(data.code);
  const auth = await database().use(b, (c) => login(c, b, data.login, data.password));
  if (!auth) return false;
  const jar = await cookies();
  jar.set(cookie, [data.code, b.tenantId, b.generation, auth.token].join("."), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.AUTH_COOKIE_SECURE !== "false",
    path: "/",
    expires: auth.expiresAt,
  });
  return true;
}
export async function signOut() {
  const jar = await cookies();
  const parsed = parts(jar.get(cookie)?.value);
  if (parsed) {
    await database().use(parsed.binding, (c) => logout(c, parsed.binding, parsed.token));
  }
  jar.delete(cookie);
}
export const bindingOf = (a: Identity): Binding => ({
  tenantId: a.tenantId,
  generation: a.generation,
});
