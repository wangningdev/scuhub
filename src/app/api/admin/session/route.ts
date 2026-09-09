import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminAuthConfigured, adminCookieName, createAdminSession, requestIpHash, sameOrigin, verifyAccessCode, verifyAdminSession } from "@/lib/admin-auth";
import { loginAllowed, recordLoginAttempt } from "@/lib/admin-review";

export const runtime = "nodejs";
const schema = z.object({ accessCode: z.string().min(1).max(256) });
const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

export async function GET(request: NextRequest) {
  return NextResponse.json({ authenticated: verifyAdminSession(request.cookies.get(adminCookieName)?.value), configured: adminAuthConfigured() }, { headers });
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "invalid_origin" }, { status: 403, headers });
  if (!adminAuthConfigured()) return NextResponse.json({ error: "not_configured" }, { status: 503, headers });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400, headers });
  const hash = requestIpHash(request);
  if (!(await loginAllowed(hash))) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers });
  const valid = verifyAccessCode(parsed.data.accessCode);
  await recordLoginAttempt(hash, valid);
  if (!valid) return NextResponse.json({ error: "invalid_code" }, { status: 401, headers });
  const session = createAdminSession();
  const response = NextResponse.json({ authenticated: true }, { headers });
  response.cookies.set(adminCookieName, session.token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: session.maxAge });
  return response;
}

export async function DELETE(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "invalid_origin" }, { status: 403, headers });
  const response = NextResponse.json({ authenticated: false }, { headers });
  response.cookies.set(adminCookieName, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 0 });
  return response;
}
