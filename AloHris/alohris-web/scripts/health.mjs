const r = await fetch("http://127.0.0.1:" + (process.env.PORT ?? 3000) + "/api/health");
console.log(await r.text());
if (!r.ok) process.exitCode = 1;
