import { schemaFor } from "../src/clients.ts";
import { checkTarget, codes, router, runPrisma } from "./local.ts";

checkTarget();
const web = router("web");
try {
  const targets = ["platform"];
  for (const code of codes) targets.push(schemaFor((await web.resolve(code)).tenantId));
  for (const schema of targets) {
    const model = schema === "platform" ? "platform" : "tenant";
    console.log("Comparing", schema, "to", model);
    runPrisma(schema, [
      "migrate",
      "diff",
      "--from-config-datasource",
      "--to-schema",
      "prisma/" + model + "/schema.prisma",
      "--exit-code",
    ]);
  }
} finally {
  await web.close();
}
