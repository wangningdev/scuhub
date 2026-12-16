import { z } from "zod";
import { normalizeVisitPath } from "@/lib/visit-paths";
import { ensureSameOrigin, failureResponse, identityHash, isRobot, privateHeaders, publicVisitPaths, readSmallJson, RequestFault, serviceClient } from "@/lib/feedback-server";

const schema = z.object({
  path: z.string().transform(normalizeVisitPath).pipe(z.enum(publicVisitPaths)),
  eventId: z.string().uuid(),
}).strict();

export async function POST(request: Request) {
  try {
    ensureSameOrigin(request);
    const result = schema.safeParse(await readSmallJson(request, 1024));
    if (!result.success) throw new RequestFault(400, "invalid_request");
    if (isRobot(request) || process.env.SCU24H_LOCAL_SNAPSHOT_FILE?.trim()) {
      return new Response(null, { status: 204, headers: privateHeaders });
    }
    const { error } = await serviceClient().rpc("record_site_visit", { p_event_id: result.data.eventId, p_path: result.data.path, p_visitor_hash: identityHash(request, "visit") });
    if (error) throw new RequestFault(503, "service_unavailable");
    return new Response(null, { status: 204, headers: privateHeaders });
  } catch (error) { return failureResponse(error); }
}
