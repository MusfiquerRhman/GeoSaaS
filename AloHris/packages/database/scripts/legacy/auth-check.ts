import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { join } from "node:path";
import { runDocker, type scratch } from "../rehearsal-db.ts";
import { app } from "./source.ts";
import type { photos } from "./photos.ts";

// A temporary GeoPunch web instance and a synthetic owner exercise both
// authenticated download paths. No live accounts, credentials or login requests.
export async function checkDownloads(
  s: Awaited<ReturnType<typeof scratch>>,
  inventory: Awaited<ReturnType<typeof photos>>,
) {
  const local = [...inventory.files.values()].filter((f) => f.local);
  if (!local.length) throw Error("No local files for authenticated check");
  const password = randomBytes(30).toString("hex");
  const login = "fixture-" + randomBytes(8).toString("hex");
  const {
    rows: [user],
  } = await s.db.query(
    "INSERT INTO public.employees(id_card_no,name,password,is_active,is_admin) VALUES($1,$2,$3,true,true) RETURNING id",
    [login, "Simulated viewer", password],
  );
  const samples = [];
  for (const f of local) {
    const path = "/api/geo_punch/uploads/" + f.name;
    const ref = f.dir === "public/uploads" ? "/uploads/" + f.name : path;
    await s.db.query(
      "INSERT INTO public.attendance_record(employee_id,latitude,longitude,selfie_url) VALUES($1,0,0,$2)",
      [user.id, ref],
    );
    samples.push({ path, hash: f.hash });
  }
  await s.db.query(`GRANT SELECT ON ALL TABLES IN SCHEMA public TO alohris_web;
    GRANT UPDATE (password,hashed_password) ON public.employees TO alohris_web`);
  const container = runDocker(
    [
      "run",
      "--rm",
      "-d",
      "--network",
      "container:" + s.id,
      "--mount",
      "type=bind,src=" +
        join(app, "public/uploads") +
        ",dst=/workspace/alohris-web/public/uploads,readonly",
      "--mount",
      "type=bind,src=" +
        join(app, "data/attendance-uploads") +
        ",dst=/workspace/alohris-web/data/attendance-uploads,readonly",
      "-e",
      "DATABASE_URL",
      "-e",
      "JWT_SECRET",
      "-e",
      "NEXT_TELEMETRY_DISABLED=1",
      "alohris-geopunch-web",
      "./node_modules/.bin/next",
      "dev",
      "-H",
      "127.0.0.1",
      "-p",
      "3091",
    ],
    {
      DATABASE_URL: "postgresql://alohris_web:" + s.webPassword + "@127.0.0.1:5432/alohris",
      JWT_SECRET: randomBytes(32).toString("hex"),
    },
  )
    .toString()
    .trim();
  assert.match(container, /^[a-f0-9]{64}$/);
  try {
    const probe = `
      const fs=require('fs'),crypto=require('crypto')
      const {login,password,samples}=JSON.parse(fs.readFileSync(0,'utf8'))
      const url='http://127.0.0.1:3091'
      ;(async()=>{
        let response
        for(let i=0;i<30;i++){
          try {response=await fetch(url+samples[0].path);break}
          catch{await new Promise(r=>setTimeout(r,500))}
        }
        if(response?.status!==401)return console.log(JSON.stringify({failure:'anonymous',status:response?.status}))
        const auth=await fetch(url+'/api/auth/geo_punch/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id_card_no:login,password})})
        if(!auth.ok)return console.log(JSON.stringify({failure:'login',status:auth.status}))
        const {token}=await auth.json()
        let verified=0
        for(const f of samples){
          const res=await fetch(url+f.path,{headers:{Authorization:'Bearer '+token}})
          if(!res.ok)return console.log(JSON.stringify({failure:'download',status:res.status}))
          const bytes=Buffer.from(await res.arrayBuffer())
          if(crypto.createHash('sha256').update(bytes).digest('hex')===f.hash)verified++
        }
        console.log(JSON.stringify({anonymous:response.status,authenticated:auth.status,verified}))
      })()
    `;
    const result = JSON.parse(
      runDocker(
        ["exec", "-i", container, "node", "-e", probe],
        {},
        Buffer.from(JSON.stringify({ login, password, samples })),
      ).toString(),
    );
    if (result.failure) throw Error("Photo route check: " + result.failure + " " + result.status);
    assert.equal(result.verified, local.length);
    return result;
  } finally {
    runDocker(["stop", "-t", "2", container]);
  }
}
