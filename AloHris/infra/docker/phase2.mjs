// Commands use a fixed package list and never forward user input to a shell.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const root = fileURLToPath(new URL("../../", import.meta.url));
const mode = process.argv[2] ?? "setup";
if (!["setup", "install", "check", "build"].includes(mode))
  throw Error("Use setup, install, check or build");
const db = "packages/database";
const shared = ["packages/shared-types", "packages/job-contracts", db];
const apps = ["alohris-automation", "alohris-web"];
function run(dir, program, args) {
  const result = spawnSync(program, args, {
    cwd: join(root, dir),
    stdio: "inherit",
    shell: process.platform === "win32" && program === "npm",
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
const npm = (dir, script) => run(dir, "npm", ["run", script]);
const install = (dir) => run(dir, "npm", ["ci", "--no-audit", "--no-fund"]);
if (mode === "setup") run(".", process.execPath, ["infra/docker/setup.mjs"]);
for (const name of shared) {
  if (mode === "setup" || mode === "install") install(name);
  npm(name, "build");
}
if (mode === "setup" || mode === "install") for (const name of apps) install(name);
if (mode === "setup") {
  for (const step of ["db:up", "db:setup", "db:access"]) npm(db, step);
  run(".", "docker", [
    "compose",
    "-p",
    "alohris-dev",
    "-f",
    "compose.yaml",
    "-f",
    "compose.dev.yaml",
    "up",
    "--build",
    "-d",
    "--wait",
    "--wait-timeout",
    "150",
    "automation",
    "web",
  ]);
  console.log("AloHris is ready. See docs/PHASE-2.md and .env.owners for local sign-in.");
}
if (mode === "check" || mode === "build") {
  if (mode === "check") {
    npm(db, "validate");
    npm(db, "typecheck");
  }
  for (const app of apps) {
    if (mode === "check") for (const step of ["typecheck", "lint", "test"]) npm(app, step);
    npm(app, "build");
  }
}
