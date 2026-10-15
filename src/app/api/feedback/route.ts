import { z } from "zod";
import { ensureSameOrigin, failureResponse, identityHash, localPagePath, privateHeaders, readSmallJson, RequestFault, serviceClient } from "@/lib/feedback-server";

const schema = z.object({
  message: z.string().trim().min(5).max(2000),
  email: z.union([z.literal(""), z.string().trim().max(254).email()]).optional(),
  hp: z.string().max(100).optional().default(""),
  requestId: z.string().uuid(),
  pagePath: z.string().refine(localPagePath).optional(),
}).strict();

export async function POST(request: Request) {
  try {
    ensureSameOrigin(request);
    const result = schema.safeParse(await readSmallJson(request));
    if (!result.success) throw new RequestFault(400, "invalid_request");
    const input = result.data;
    if (input.hp) return Response.json({ ok: true }, { status: 201, headers: privateHeaders });
    const { data, error } = await serviceClient().rpc("submit_feedback", { p_request_id: input.requestId, p_message: input.message, p_email: input.email || null, p_page_path: input.pagePath || null, p_ip_day_hash: identityHash(request, "feedback") });
    if (error || (data !== "accepted" && data !== "rate_limited")) throw new RequestFault(503, "service_unavailable");
    if (data === "rate_limited") throw new RequestFault(429, "rate_limited");
    return Response.json({ ok: true }, { status: 201, headers: privateHeaders });
  } catch (error) { return failureResponse(error); }
}
