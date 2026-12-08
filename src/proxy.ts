import { NextResponse, type NextRequest } from "next/server";
import { allowedAdminOrigin } from "@/lib/admin-origin";

const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

export function proxy(request: NextRequest) {
  if (allowedAdminOrigin(request)) return NextResponse.next({ headers });

  const options = { status: 403, headers };
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return Response.json({ error: "admin_origin_unavailable" }, options);
  }
  return new Response("Forbidden", options);
}

export const config = { matcher: ["/admin/:path*", "/api/admin/:path*"] };
