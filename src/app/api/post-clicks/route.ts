import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

const schema = z.object({ postId: z.string().uuid() }).strict();

function shanghaiDay() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export async function POST(request: Request) {
  let input: z.infer<typeof schema>;
  try {
    input = schema.parse(await request.json());
  } catch {
    return Response.json({ error: "invalid_request" }, { status: 400 });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const salt = process.env.CLICK_HASH_SALT || process.env.LINK_REPORT_SALT;
  if (!url || !key || !salt) return Response.json({ error: "service_unavailable" }, { status: 503 });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
  const userAgent = request.headers.get("user-agent") || "unknown";
  const visitorDayHash = createHash("sha256").update(`${salt}|${shanghaiDay()}|${ip}|${userAgent}`).digest("hex");
  const client = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await client.rpc("record_post_click", { p_post_id: input.postId, p_visitor_day_hash: visitorDayHash });
  if (error) return Response.json({ error: "service_unavailable" }, { status: 503 });
  if (data !== true) return Response.json({ error: "post_not_found" }, { status: 404 });
  return new Response(null, { status: 204 });
}
