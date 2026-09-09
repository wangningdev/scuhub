import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const adminCookieName = "scu24h_admin_review";
const sessionSeconds = 8 * 60 * 60;

function secret() {
  return process.env.ADMIN_REVIEW_ACCESS_CODE?.trim() ?? "";
}

function signature(value: string) {
  return createHmac("sha256", `${secret()}:scu24h-admin-session-v1`).update(value).digest("hex");
}

export function adminAuthConfigured() {
  return secret().length >= 12;
}

export function verifyAccessCode(value: string) {
  const expected = Buffer.from(secret());
  const received = Buffer.from(value);
  return adminAuthConfigured() && expected.length === received.length && timingSafeEqual(expected, received);
}

export function createAdminSession() {
  const payload = `${Math.floor(Date.now() / 1000) + sessionSeconds}.${randomBytes(18).toString("hex")}`;
  return { token: `${payload}.${signature(payload)}`, maxAge: sessionSeconds };
}

export function verifyAdminSession(token: string | undefined) {
  if (!token || !adminAuthConfigured()) return false;
  const parts = token.split(".");
  if (parts.length !== 3 || !/^\d+$/.test(parts[0]) || !/^[a-f0-9]{36}$/.test(parts[1]) || !/^[a-f0-9]{64}$/.test(parts[2])) return false;
  if (Number(parts[0]) <= Math.floor(Date.now() / 1000)) return false;
  const payload = `${parts[0]}.${parts[1]}`;
  const expected = Buffer.from(signature(payload), "hex");
  const received = Buffer.from(parts[2], "hex");
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export function requestIpHash(request: Request) {
  const raw = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip")?.trim() || "unknown";
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(new Date());
  const salt = process.env.ADMIN_REVIEW_SALT?.trim() || secret();
  return createHash("sha256").update(`${salt}:${date}:${raw}`).digest("hex");
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const expected = new URL(request.url).origin;
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const publicOrigin = forwardedHost ? `${forwardedProto || "https"}://${forwardedHost}` : expected;
  return origin === expected || origin === publicOrigin;
}
