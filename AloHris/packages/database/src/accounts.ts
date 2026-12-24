import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import type { TenantClient, Binding } from "./clients.ts";
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
export async function login(c: TenantClient, b: Binding, login: string, password: string) {
  const account = await c.user.findUnique({
    where: { login },
    select: { id: true, active: true, admin: true, passwordHash: true },
  });
  if (
    !account?.active ||
    !account.admin ||
    !account.passwordHash ||
    !(await bcrypt.compare(password, account.passwordHash))
  )
    return null;
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + 8 * 3600000);
  await c.session.create({
    data: { ...b, userId: account.id, tokenHash: digest(token), expiresAt },
    select: { id: true },
  });
  return { token, expiresAt };
}
export async function identify(c: TenantClient, b: Binding, token: string) {
  const session = await c.session.findFirst({
    where: {
      ...b,
      tokenHash: digest(token),
      revokedAt: null,
      expiresAt: { gt: new Date() },
      user: { active: true, admin: true },
    },
    select: { user: { select: { id: true, login: true, readOnly: true } } },
  });
  return session?.user;
}
export function logout(c: TenantClient, b: Binding, token: string) {
  return c.session.updateMany({
    where: { ...b, tokenHash: digest(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}
