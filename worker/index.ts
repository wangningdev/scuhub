type SourceId = "jwc" | "xgb" | "ygb";
interface Env { SUPABASE_SERVICE_ROLE_KEY: string }

async function signature(secret: string, text: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)))].map(value => value.toString(16).padStart(2, "0")).join("");
}

export async function triggerSource(id: SourceId, env: Env) {
  const minute = String(Math.floor(Date.now() / 60_000));
  const response = await fetch("https://scu24h.vercel.app/api/internal/crawl", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "SCU24H-Cloudflare-Scheduler/1.0",
      "x-scu24h-minute": minute,
      "x-scu24h-signature": await signature(env.SUPABASE_SERVICE_ROLE_KEY, `${id}:${minute}`),
    },
    body: JSON.stringify({ sourceId: id }),
    signal: AbortSignal.timeout(55_000),
  });
  const result = await response.json().catch(() => null) as { count?: number; code?: string } | null;
  if (!response.ok) throw new Error(result?.code ?? `upstream_${response.status}`);
  console.log(JSON.stringify({ source: id, status: "success", count: result?.count ?? 0, finishedAt: new Date().toISOString() }));
}

const worker = {
  fetch() { return new Response(null, { status: 404 }); },
  async scheduled(event: { cron: string }, env: Env) {
    const id: SourceId | undefined = event.cron.startsWith("0,") ? "jwc" : event.cron.startsWith("3,") ? "xgb" : event.cron.startsWith("6,") ? "ygb" : undefined;
    if (event.cron === "* * * * *") {
      const results = await Promise.allSettled((["jwc", "xgb", "ygb"] as const).map(sourceId => triggerSource(sourceId, env)));
      if (results.every(result => result.status === "rejected")) throw new Error("all_sources_failed");
      return;
    }
    if (!id) throw new Error("unknown_schedule");
    await triggerSource(id, env);
  },
};
export default worker;
