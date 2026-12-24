import { randomBytes } from "node:crypto";
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { join } from "node:path";
import bcrypt from "bcryptjs";
import { root, pool, secret, fixtureRequest, codes, checkTarget } from "./local.ts";
import { roleFor, schemaFor } from "../src/clients.ts";

checkTarget();
const rotate = process.argv[2] === "--rotate" ? process.argv[3] : undefined;
if (process.argv.length > 2 && (!rotate || !codes.some((code) => code === rotate)))
  throw Error("Expected --rotate ALO-A, ALO-B or ALO-C");
const db = pool();
const file = join(root, ".env.owners");
const logins = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
const roles = { web: [] as string[], job: [] as string[] };
try {
  for (const code of codes) {
    const {
      rows: [t],
    } = await db.query(
      `SELECT t.id,t.schema_name FROM platform.tenants t
     JOIN platform.company_codes c ON t.id=c.tenant_id JOIN platform.registrations r ON r.tenant_id=t.id
     WHERE c.code=$1 AND r.request_id=$2 AND t.state='active' AND c.retired_at IS NULL`,
      [code, fixtureRequest(code)],
    );
    if (!t || schemaFor(t.id) !== t.schema_name)
      throw Error("Expected a registered development fixture");
    for (const purpose of ["web", "job"] as const) {
      const key = roleFor(t.id, purpose);
      roles[purpose].push(key + "=" + secret(key));
    }
    const key = code.replace("-", "_");
    const password = logins[key] ?? randomBytes(18).toString("base64url");
    const users = schemaFor(t.id) + ".users";
    const {
      rows: [owner],
    } = await db.query(
      `SELECT password_hash FROM ${users} WHERE login='owner' AND is_admin AND is_active`,
    );
    if (!owner) throw Error("Fixture owner unavailable");
    if (owner.password_hash && !(await bcrypt.compare(password, owner.password_hash)))
      throw Error("Refusing to replace an existing owner credential");
    if (!logins[key]) writeFileSync(file, key + "=" + password + "\n", { mode: 0o600, flag: "a" });
    if (!owner.password_hash)
      await db.query(
        `UPDATE ${users} SET password_hash=$1 WHERE login='owner' AND password_hash IS NULL`,
        [await bcrypt.hash(password, 12)],
      );
    if (rotate === code) {
      const replacement = randomBytes(18).toString("base64url");
      await db.query(
        `WITH changed AS (UPDATE ${users} SET password_hash=$1 WHERE login='owner' RETURNING id)
       UPDATE ${schemaFor(t.id)}.sessions SET revoked_at=now() WHERE user_id IN (SELECT id FROM changed) AND revoked_at IS NULL`,
        [await bcrypt.hash(replacement, 12)],
      );
      writeFileSync(
        file,
        readFileSync(file, "utf8").replace(
          new RegExp("^" + key + "=.*$", "m"),
          key + "=" + replacement,
        ),
        { mode: 0o600 },
      );
    }
  }
  for (const purpose of ["web", "job"] as const)
    writeFileSync(join(root, ".env.tenants." + purpose), roles[purpose].join("\n") + "\n", {
      mode: 0o600,
    });
  console.log(
    "Fixture owner passwords are in .env.owners. Service credentials are separated by purpose.",
  );
} finally {
  await db.end();
}
