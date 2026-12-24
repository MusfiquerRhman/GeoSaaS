const res = await fetch("http://127.0.0.1:4100/healthz", { signal: AbortSignal.timeout(4000) });
console.log(await res.text());
if (!res.ok) process.exitCode = 1;
