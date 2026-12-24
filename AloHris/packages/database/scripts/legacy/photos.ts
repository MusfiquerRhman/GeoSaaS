import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import { app, geo, sha } from "./source.ts";
import { runDocker } from "../rehearsal-db.ts";

const locations = [
  ["public/uploads", "/uploads/"],
  ["data/attendance-uploads", "/api/geo_punch/uploads/"],
] as const;
const filename = /^[a-z0-9_-]+\.(jpg|jpeg|webp|png)$/i;
type FileRecord = {
  name: string;
  dir: string;
  hash: string;
  data: Buffer;
  valid: boolean;
  formatMismatch: boolean;
  local: boolean;
};
export async function photos(refs: Set<string>) {
  const files = new Map<string, FileRecord>();
  const counts: Record<string, number> = {};
  const conflicts = new Set<string>();
  let invalid = 0,
    unsafe = 0,
    wrongFormat = 0;
  async function check(
    origin: string,
    dir: string,
    prefix: string,
    name: string,
    read: () => Buffer,
  ) {
    if (!filename.test(name)) {
      unsafe++;
      return;
    }
    const data = read();
    const key = sha(prefix + name);
    const hash = sha(data);
    counts[origin] = (counts[origin] ?? 0) + 1;
    let valid = false,
      formatMismatch = false;
    try {
      const image = sharp(data, { failOn: "warning", limitInputPixels: 40000000 });
      const meta = await image.metadata();
      const expected = name.split(".").pop()!.toLowerCase().replace(/^jpg$/, "jpeg");
      if (meta.width && meta.height && ["jpeg", "webp", "png"].includes(meta.format)) {
        formatMismatch = meta.format !== expected;
        // Decode all pixels. Metadata alone cannot detect a truncated scan.
        const decoded = await image.raw().toBuffer({ resolveWithObject: true });
        valid = decoded.info.width === meta.width && decoded.info.height === meta.height;
      }
    } catch {
      valid = false;
    }
    if (!valid) invalid++;
    if (formatMismatch) wrongFormat++;
    const old = files.get(key);
    if (old && old.hash !== hash) conflicts.add(key);
    else if (!old)
      files.set(key, {
        name,
        dir,
        hash,
        data,
        valid,
        formatMismatch,
        local: origin.startsWith("worktree/"),
      });
  }
  for (const [dir, prefix] of locations) {
    for (const [label, base] of [
      ["worktree", app],
      ["standalone", join(app, ".next/standalone")],
    ]) {
      const folder = join(base, dir);
      if (!existsSync(folder)) continue;
      for (const f of readdirSync(folder, { withFileTypes: true })) {
        if (f.isFile())
          await check(label + "/" + dir, dir, prefix, f.name, () =>
            readFileSync(join(folder, f.name)),
          );
        else unsafe++;
      }
    }
  }
  const running = runDocker(["ps", "--format", "{{.Names}}"]).toString().trim().split(/\r?\n/);
  for (const container of running.filter(
    (n) => n === "GEOPUNCH_SERVER" || n === "alohris-geopunch-web-1",
  )) {
    for (const [dir, prefix] of locations) {
      const folder = "/app/" + dir;
      const base = container === "GEOPUNCH_SERVER" ? folder : "/workspace/alohris-web/" + dir;
      const names = runDocker([
        "exec",
        container,
        "sh",
        "-ec",
        'if [ -d "$1" ]; then find "$1" -maxdepth 1 -type f -print; fi',
        "sh",
        base,
      ])
        .toString()
        .split("\n")
        .filter(Boolean);
      for (const path of names)
        await check(container + "/" + dir, dir, prefix, path.slice(base.length + 1), () =>
          runDocker(["exec", container, "cat", path]),
        );
    }
  }
  // Read ZIP/tar members into memory. Nothing is extracted onto the workstation.
  for (const archive of ["GEO_PUNCH.zip", "builds/geopunch-maps-deploy/geopunch-app.tar.gz"]) {
    const path = join(geo, archive);
    if (!existsSync(path)) continue;
    const members = execFileSync("tar", ["-tf", path], {
      encoding: "utf8",
      maxBuffer: 8388608,
    }).split(/\r?\n/);
    for (const [dir, prefix] of locations) {
      for (const member of members) {
        const marker = "/" + dir + "/";
        if (!("/" + member).includes(marker) || member.endsWith("/")) continue;
        const name = member.split("/").pop()!;
        if (!member.endsWith(dir + "/" + name) || member.includes("..") || member.startsWith("-")) {
          unsafe++;
          continue;
        }
        await check(archive + "/" + dir, dir, prefix, name, () =>
          execFileSync("tar", ["-xOf", path, member], { maxBuffer: 8388608 }),
        );
      }
    }
  }
  const statuses = ["verified", "invalid", "missing_local", "conflict"] as const;
  const state = (key: string) =>
    conflicts.has(key)
      ? "conflict"
      : !files.has(key)
        ? "missing_local"
        : files.get(key)!.valid && !files.get(key)!.formatMismatch
          ? "verified"
          : "invalid";
  const matching = Object.fromEntries(
    statuses.map((s) => [s, [...refs].filter((key) => state(key) === s).length]),
  );
  const list = [...files.values()];
  return {
    files,
    state,
    summary: {
      copies: counts,
      checked: Object.values(counts).reduce((a, b) => a + b, 0),
      uniquePaths: files.size,
      uniqueContents: new Set(list.map((f) => f.hash)).size,
      legacy: list.filter((f) => f.dir === "public/uploads").length,
      private: list.filter((f) => f.dir !== "public/uploads").length,
      corruptCopies: invalid,
      formatMismatchCopies: wrongFormat,
      formatMismatchPaths: list.filter((f) => f.formatMismatch).length,
      alternateFolderMatches: list.filter((f) =>
        refs.has(
          sha((f.dir === "public/uploads" ? "/api/geo_punch/uploads/" : "/uploads/") + f.name),
        ),
      ).length,
      skipped: unsafe,
      conflictingPaths: conflicts.size,
      distinctSourceReferences: refs.size,
      matching,
      localPathsWithoutReference: [...files.keys()].filter((k) => !refs.has(k)).length,
    },
  };
}
