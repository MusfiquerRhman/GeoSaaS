import { runtime } from "@alohris/database";
const shared = globalThis as typeof globalThis & { webDatabase?: ReturnType<typeof runtime> };
export function database() {
  return (shared.webDatabase ??= runtime("web"));
}
