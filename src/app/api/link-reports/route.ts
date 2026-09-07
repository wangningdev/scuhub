import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { sites } from "@/data/sites";

const schema=z.object({siteId:z.string().min(1).max(80),reason:z.enum(["无法打开","跳转错误","信息已过期","其他"]),detail:z.string().max(500).optional().default(""),hp:z.string().max(100).optional().default("")}).strict();

export async function POST(request:Request){
  let input:z.infer<typeof schema>;
  try{input=schema.parse(await request.json());}catch{return Response.json({error:"invalid_request"},{status:400});}
  if(input.hp)return Response.json({ok:true},{status:201});
  if(!sites.some((site)=>site.id===input.siteId))return Response.json({error:"unknown_site"},{status:400});
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;const key=process.env.SUPABASE_SERVICE_ROLE_KEY;const salt=process.env.LINK_REPORT_SALT;
  if(!url||!key||!salt)return Response.json({error:"service_unavailable"},{status:503});
  const ip=request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()||request.headers.get("x-real-ip")||"unknown";
  const day=new Date().toISOString().slice(0,10);const ipDayHash=createHash("sha256").update(`${salt}|${day}|${ip}`).digest("hex");
  const client=createClient(url,key,{auth:{persistSession:false}});
  const {count,error:countError}=await client.from("link_reports").select("id",{count:"exact",head:true}).eq("ip_day_hash",ipDayHash);
  if(countError)return Response.json({error:"service_unavailable"},{status:503});
  if((count??0)>=5)return Response.json({error:"rate_limited"},{status:429});
  const {error}=await client.from("link_reports").insert({site_id:input.siteId,reason:input.reason,detail:input.detail||null,ip_day_hash:ipDayHash,status:"pending"});
  if(error)return Response.json({error:"service_unavailable"},{status:503});
  return Response.json({ok:true},{status:201});
}
