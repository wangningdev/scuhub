import { NextResponse } from "next/server";
import { z } from "zod";
import { adminConfigured, adminCookieName, adminCookieOptions, adminSigningSecret, authenticatedAdmin, correctAdminCode, createAdminSession, ensureAdminOrigin } from "@/lib/admin-auth";
import { failureResponse, identityHash, privateHeaders, readSmallJson, RequestFault, serviceClient } from "@/lib/feedback-server";

export async function GET(request: Request) {
  try {
    return Response.json({ authenticated: authenticatedAdmin(request), configured: adminConfigured() }, { headers: privateHeaders });
  } catch (error) { return failureResponse(error); }
}

export async function POST(request: Request) {
  try {
    const origin = ensureAdminOrigin(request);
    const result = z.object({ code: z.string().trim().min(1).max(512) }).strict().safeParse(await readSmallJson(request, 2048));
    if (!result.success) throw new RequestFault(400, "invalid_request");
    const secret = adminSigningSecret();
    const { data, error } = await serviceClient().rpc("consume_admin_login", { p_key_hash: identityHash(request, "login", secret) });
    if (error) throw new RequestFault(503, "service_unavailable");
    if (data !== true) throw new RequestFault(429, "rate_limited");
    if (!correctAdminCode(result.data.code)) throw new RequestFault(401, "invalid_code");
    const response = NextResponse.json({ authenticated: true, configured: true }, { headers: privateHeaders });
    response.cookies.set(adminCookieName, createAdminSession(), adminCookieOptions(origin));
    return response;
  } catch (error) { return failureResponse(error); }
}

export async function DELETE(request: Request) {
  try {
    const origin = ensureAdminOrigin(request);
    const response = NextResponse.json({ authenticated: false, configured: adminConfigured() }, { headers: privateHeaders });
    response.cookies.set(adminCookieName, "", { ...adminCookieOptions(origin), maxAge: 0 });
    return response;
  } catch (error) { return failureResponse(error); }
}
