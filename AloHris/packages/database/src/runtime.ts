import { createRouter, type Purpose } from "./clients.ts";
export function runtime(purpose: Purpose) {
  const url = new URL(process.env.DATABASE_URL ?? "");
  const expected = purpose === "web" ? "alohris_web" : "alohris_automation";
  if (url.username !== expected || !url.password) throw Error("Invalid registry credentials");
  return createRouter(
    { host: url.hostname, port: Number(url.port || 5432), database: url.pathname.slice(1) },
    purpose,
    decodeURIComponent(url.password),
    (role) => {
      const password = process.env[role];
      if (!password) throw Error("Workspace credential unavailable");
      return password;
    },
    purpose === "web" ? 8 : 4,
  );
}
