import { createHmac, timingSafeEqual } from "node:crypto";
import { crawlServerSource, enabledSourceIds, type ServerSourceId } from "@/lib/server-crawler";

export const runtime = "nodejs";
export const maxDuration = 60;

const sourceIds = new Set<ServerSourceId>(enabledSourceIds);

function authorized(request: Request, sourceId: ServerSourceId) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const minute = request.headers.get("x-scu24h-minute") ?? "";
  const signature = request.headers.get("x-scu24h-signature") ?? "";
  if (!key || !/^\d{8,}$/.test(minute) || !/^[a-f0-9]{64}$/.test(signature)) return false;
  if (Math.abs(Math.floor(Date.now() / 60_000) - Number(minute)) > 2) return false;
  const expected = createHmac("sha256", key).update(`${sourceId}:${minute}`).digest();
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export async function POST(request: Request) {
  let sourceId: ServerSourceId;
  try {
    const body = await request.json() as { sourceId?: string };
    if (!body.sourceId || !sourceIds.has(body.sourceId as ServerSourceId)) return new Response(null, { status: 404 });
    sourceId = body.sourceId as ServerSourceId;
  } catch { return new Response(null, { status: 404 }); }
  if (!authorized(request, sourceId)) return new Response(null, { status: 404 });
  // SCU currently rejects Vercel and Cloudflare egress. Keep the route
  // protected, but do not keep recording that network policy as a source error.
  if (process.env.CLOUD_CRAWLER_ENABLED !== "true") {
    return Response.json({ ok: false, sourceId, code: "cloud_crawler_disabled" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const result = await crawlServerSource(sourceId);
    return Response.json({ ok: true, sourceId, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const code = error instanceof Error && /^[a-z_]+(?:\d+)?$/.test(error.message) ? error.message : "crawl_failed";
    return Response.json({ ok: false, sourceId, code }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
