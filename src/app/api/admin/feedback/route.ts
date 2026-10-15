import { z } from "zod";
import { ensureAdminOrigin, requireAdmin } from "@/lib/admin-auth";
import { feedbackStatuses, getAdminFeedback, updateAdminFeedback } from "@/lib/admin-data";
import { failureResponse, privateHeaders, readSmallJson, RequestFault } from "@/lib/feedback-server";

export async function GET(request: Request) {
  try {
    requireAdmin(request);
    const params = new URL(request.url).searchParams;
    const result = z.object({ status: z.enum(["all", ...feedbackStatuses]), page: z.coerce.number().int().min(1).max(100_000) }).safeParse({ status: params.get("status") || "all", page: params.get("page") || "1" });
    if (!result.success) throw new RequestFault(400, "invalid_request");
    return Response.json(await getAdminFeedback(result.data.status, result.data.page), { headers: privateHeaders });
  } catch (error) { return failureResponse(error); }
}

export async function PATCH(request: Request) {
  try {
    requireAdmin(request);
    ensureAdminOrigin(request);
    const result = z.object({ id: z.string().uuid(), status: z.enum(feedbackStatuses), adminNote: z.string().trim().max(2000) }).strict().safeParse(await readSmallJson(request));
    if (!result.success) throw new RequestFault(400, "invalid_request");
    await updateAdminFeedback(result.data.id, result.data.status, result.data.adminNote);
    return Response.json({ ok: true }, { headers: privateHeaders });
  } catch (error) { return failureResponse(error); }
}
