import "server-only";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { allowedAdminOrigin } from "@/lib/admin-origin";
import { ensureSameOrigin, RequestFault } from "@/lib/feedback-server";

export const adminCookieName = "scu24h_admin";
export const adminSessionSeconds = 8 * 60 * 60;

function configuration() {
  const code = (process.env.ADMIN_ACCESS_CODE || process.env.ADMIN_REVIEW_ACCESS_CODE || process.env.ADMIN_REVIEW_CODE || "").trim();
  const secret = (process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_REVIEW_SALT || process.env.ADMIN_REVIEW_SESSION_SECRET || "").trim();
  return code.length >= 8 && secret.length >= 32 ? { code, secret } : null;
}
export function adminConfigured() { return configuration() !== null; }
export function adminSigningSecret() {
  const config = configuration();
  if (!config) throw new RequestFault(503, "admin_not_configured");
  return config.secret;
}
function digest(value: string) { return createHash("sha256").update(value).digest(); }
function credentialBinding(config: { code: string; secret: string }) { return createHmac("sha256", config.secret).update(`credential:${config.code}`).digest("hex"); }
export function correctAdminCode(value: string) {
  const config = configuration();
  return !!config && timingSafeEqual(digest(value), digest(config.code));
}

export function createAdminSession(now = Date.now()) {
  const config = configuration();
  if (!config) throw new RequestFault(503, "admin_not_configured");
  const issued = Math.floor(now / 1000);
  const payload = Buffer.from(JSON.stringify({ v: 1, iat: issued, exp: issued + adminSessionSeconds, credential: credentialBinding(config), nonce: randomUUID() })).toString("base64url");
  return `${payload}.${createHmac("sha256", config.secret).update(payload).digest("base64url")}`;
}

export function validAdminSession(token: string | undefined, now = Date.now()) {
  const config = configuration();
  if (!token || token.length > 1024 || !config) return false;
  try {
    const parts = token.split(".");
    if (parts.length !== 2 || !parts.every((part) => /^[A-Za-z0-9_-]+$/.test(part))) return false;
    const expected = createHmac("sha256", config.secret).update(parts[0]).digest();
    const actual = Buffer.from(parts[1], "base64url");
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return false;
    const data = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    const seconds = Math.floor(now / 1000);
    return data.v === 1 && Number.isInteger(data.iat) && Number.isInteger(data.exp) && data.iat <= seconds + 60 && data.exp > seconds && data.exp - data.iat === adminSessionSeconds && data.credential === credentialBinding(config);
  } catch { return false; }
}

export function authenticatedAdmin(request: Request) {
  requireAdminOrigin(request);
  const token = request.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${adminCookieName}=`))?.slice(adminCookieName.length + 1);
  return validAdminSession(token);
}
export function requireAdmin(request: Request) { if (!authenticatedAdmin(request)) throw new RequestFault(401, "unauthorized"); }

function requireAdminOrigin(request: Request) {
  const origin = allowedAdminOrigin(request);
  if (!origin) throw new RequestFault(403, "admin_origin_unavailable");
  return origin;
}

export function ensureAdminOrigin(request: Request) {
  const origin = requireAdminOrigin(request);
  ensureSameOrigin(request, origin.origin);
  return origin;
}

export function adminCookieOptions(origin: URL) {
  return { httpOnly: true, sameSite: "strict" as const, secure: origin.protocol === "https:", path: "/", maxAge: adminSessionSeconds };
}
