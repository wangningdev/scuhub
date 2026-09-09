import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminCookieName, sameOrigin, verifyAdminSession } from "@/lib/admin-auth";
import { getReviewQueue, reviewDeadline, reviewEvent } from "@/lib/admin-review";

export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };
const schema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("deadline"), id: z.uuid(), action: z.enum(["confirmed", "rejected"]), deadlineAt: z.iso.datetime().optional(), deadlineText: z.string().max(500).optional() }),
  z.object({ kind: z.literal("event"), id: z.uuid(), action: z.enum(["confirmed", "rejected"]), value: z.object({ name: z.string().min(2).max(500), eventStartAt: z.iso.datetime(), eventEndAt: z.iso.datetime().optional(), location: z.string().max(500).optional(), organizer: z.string().max(300).optional(), eventType: z.string().max(100), summary: z.string().max(500).optional(), campus: z.array(z.enum(["all", "wangjiang", "jiangan", "huaxi"])).min(1).max(3) }).optional() }),
]);

function authorized(request: NextRequest) { return verifyAdminSession(request.cookies.get(adminCookieName)?.value); }

export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers });
  try { return NextResponse.json(await getReviewQueue(), { headers }); }
  catch { return NextResponse.json({ error: "review_unavailable" }, { status: 503, headers }); }
}

export async function PATCH(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "invalid_origin" }, { status: 403, headers });
  if (!authorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || (parsed.data.kind === "event" && parsed.data.action === "confirmed" && !parsed.data.value) || (parsed.data.kind === "deadline" && parsed.data.action === "confirmed" && !parsed.data.deadlineAt)) return NextResponse.json({ error: "invalid_request" }, { status: 400, headers });
  try {
    const ok = parsed.data.kind === "deadline" ? await reviewDeadline(parsed.data) : await reviewEvent(parsed.data);
    return NextResponse.json({ ok }, { status: ok ? 200 : 409, headers });
  } catch { return NextResponse.json({ error: "review_failed" }, { status: 503, headers }); }
}
