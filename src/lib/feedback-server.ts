import "server-only";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

export const privateHeaders = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };
export const publicVisitPaths = ["/", "/featured", "/timeline", "/sections", "/ranking", "/sites", "/favorites", "/events", "/feedback"] as const;

export class RequestFault extends Error {
  constructor(public status: number, public code: string) { super(code); }
}

export function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new RequestFault(503, "service_unavailable");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, {
      ...init,
      cache: "no-store",
      signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000),
    }) },
  });
}

export function ensureSameOrigin(request: Request, trustedSiteUrl = process.env.NEXT_PUBLIC_SITE_URL) {
  if (request.headers.get("sec-fetch-site") === "cross-site") throw new RequestFault(403, "cross_origin_request");
  const origin = request.headers.get("origin");
  if (!origin || origin === "null") throw new RequestFault(403, "cross_origin_request");
  const configured = trustedSiteUrl?.trim();
  let allowed: string;
  try { allowed = new URL(configured || request.url).origin; } catch { throw new RequestFault(403, "cross_origin_request"); }
  if (origin !== allowed) throw new RequestFault(403, "cross_origin_request");
}

export async function readSmallJson(request: Request, maximum = 12_000): Promise<unknown> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new RequestFault(415, "json_required");
  const length = Number(request.headers.get("content-length"));
  if (Number.isFinite(length) && length > maximum) throw new RequestFault(413, "request_too_large");
  if (!request.body) throw new RequestFault(400, "invalid_request");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximum) { await reader.cancel(); throw new RequestFault(413, "request_too_large"); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch (error) {
    if (error instanceof RequestFault) throw error;
    throw new RequestFault(400, "invalid_request");
  } finally { reader.releaseLock(); }
}

export function shanghaiDay(now = new Date()) { return new Date(now.getTime() + 8 * 3_600_000).toISOString().slice(0, 10); }
export function requestIp(request: Request) {
  // Production nginx overwrites X-Forwarded-For and does not expose the application port.
  return request.headers.get("x-real-ip")?.trim() || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

export function identityHash(request: Request, purpose: "feedback" | "visit" | "login", secret?: string) {
  const salt = secret || (purpose === "visit" ? process.env.VISIT_HASH_SALT || process.env.CLICK_HASH_SALT || process.env.LINK_REPORT_SALT : process.env.LINK_REPORT_SALT);
  if (!salt) throw new RequestFault(503, "service_unavailable");
  const agent = purpose === "visit" ? (request.headers.get("user-agent") || "unknown").slice(0, 512) : "";
  const day = purpose === "login" ? "" : shanghaiDay();
  return createHash("sha256").update(JSON.stringify([purpose, salt, day, requestIp(request), agent])).digest("hex");
}

export function isRobot(request: Request) {
  const userAgent = request.headers.get("user-agent") || "";
  return !userAgent || /bot\b|crawler|spider|headless|lighthouse|curl\/|wget\/|python-requests|node-fetch|monitoring|uptime|healthcheck/i.test(userAgent);
}

export function localPagePath(value: string) {
  if (!/^\/(?!\/)[a-z0-9/_-]*$/i.test(value) || value.length > 200 || value.startsWith("/api/") || value.startsWith("/admin")) return false;
  return true;
}

export function failureResponse(error: unknown) {
  const fault = error instanceof RequestFault ? error : new RequestFault(503, "service_unavailable");
  return Response.json({ error: fault.code }, { status: fault.status, headers: privateHeaders });
}
