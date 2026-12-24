import { router, codes, checkTarget } from "./local.ts";
import { schemaFor } from "../src/clients.ts";

checkTarget();
const web = router("web");
const jobs = router("job");
try {
  const rows = [];
  for (const code of codes) {
    const binding = await web.resolve(code);
    const employee = await web.use(binding, (db) =>
      db.employee.findUniqueOrThrow({ where: { employeeNo: "EMP-001" } }),
    );
    const history = await web.use(binding, (db) => db.employeesHistory.count());
    const outbox = await jobs.use(binding, (db) => db.outboxEvent.count());
    rows.push({
      code,
      schema: schemaFor(binding.tenantId),
      employeeNo: employee.employeeNo,
      name: employee.name,
      revision: employee.revision,
      history,
      outbox,
    });
  }
  console.table(rows);
} finally {
  await Promise.all([web.close(), jobs.close()]);
}
