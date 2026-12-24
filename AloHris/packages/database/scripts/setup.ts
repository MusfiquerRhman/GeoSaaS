import { checkTarget, codes, runPrisma, pool, router } from "./local.ts";
import { projectHistory } from "./project-history.ts";
import { reserve, ensureRoles, migrate, seed, version } from "./migrate.ts";

checkTarget();
runPrisma("platform", ["migrate", "deploy"]);
const jobs = router("job");
const owner = pool(true);
const db = pool();
try {
  for (const code of codes) {
    const tenant = await reserve(db, code);
    const {
      rows: [run],
    } = await db.query(
      `INSERT INTO platform.provisioning_runs(tenant_id,status)
      VALUES ($1,'running') RETURNING id`,
      [tenant.id],
    );
    try {
      await ensureRoles(owner, tenant);
      await migrate(db, tenant);
      await seed(db, tenant, code);
      const binding = await jobs.resolve(code);
      await jobs.use(binding, (client) => projectHistory(client, binding));
      await db.query(
        "UPDATE platform.provisioning_runs SET status='complete',ended_at=now() WHERE id=$1",
        [run.id],
      );
      console.log(code, tenant.schemaName, "active at version", version);
    } catch (e) {
      await db.query(
        "UPDATE platform.provisioning_runs SET status='failed',ended_at=now() WHERE id=$1",
        [run.id],
      );
      throw e;
    }
  }
} finally {
  await Promise.all([db.end(), owner.end(), jobs.close()]);
}
