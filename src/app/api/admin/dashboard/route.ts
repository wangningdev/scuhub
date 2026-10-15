import { requireAdmin } from "@/lib/admin-auth";
import { getAdminDashboard } from "@/lib/admin-data";
import { failureResponse, privateHeaders, RequestFault } from "@/lib/feedback-server";

export async function GET(request: Request) {
  try {
    requireAdmin(request);
    const days = new URL(request.url).searchParams.get("days") || "7";
    if (days !== "7" && days !== "30") throw new RequestFault(400, "invalid_request");
    return Response.json(await getAdminDashboard(Number(days) as 7 | 30), { headers: privateHeaders });
  } catch (error) { return failureResponse(error); }
}
