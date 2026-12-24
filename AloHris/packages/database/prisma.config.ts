import { defineConfig } from "prisma/config";

// Prisma's diff engine requires a provider URL, even for two offline inputs.
// The CLI has no live default database. Provisioning uses scripts/setup.ts.
export default defineConfig({
  schema: "prisma/platform",
  migrations: { path: "prisma/platform/migrations" },
  datasource: { url: process.env.PRISMA_DIFF_URL ?? "postgresql://offline@127.0.0.1:1/offline" },
});
