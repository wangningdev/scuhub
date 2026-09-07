import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { sources } from "../src/data/sources";
import { canonicalizeUrl, classifyPost, duplicateHint, extractDeadline, fingerprintUrl, inferAudience, parseSourceHtml } from "../src/lib/crawler";
import type { RawPost, Source } from "../src/types";

const supabaseUrl=process.env.NEXT_PUBLIC_SUPABASE_URL;const serviceKey=process.env.SUPABASE_SERVICE_ROLE_KEY;
if(!supabaseUrl||!serviceKey)throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
const client=createClient(supabaseUrl,serviceKey,{auth:{persistSession:false}});
const agent="SCU24H-Public-Notice-Aggregator/1.0 (+https://github.com/; public pages only)";

async function fetchText(url:string,retries=2){let last:unknown;for(let attempt=0;attempt<=retries;attempt++){try{const response=await fetch(url,{headers:{"user-agent":agent,"accept":"text/html,application/xhtml+xml"},signal:AbortSignal.timeout(15_000),redirect:"follow"});if(!response.ok)throw new Error(`HTTP ${response.status}`);return await response.text();}catch(error){last=error;if(attempt<retries)await new Promise((resolve)=>setTimeout(resolve,500*(attempt+1)));}}throw last;}

async function upsertPost(db:SupabaseClient,source:Source,raw:RawPost){
  const url=canonicalizeUrl(raw.url,source.listUrl);const fingerprint=fingerprintUrl(url);
  const {data:existing}=await db.from("posts").select("*").eq("fingerprint",fingerprint).maybeSingle();
  let deadline=null;try{const html=await fetchText(url,0);deadline=extractDeadline(html.replace(/<[^>]+>/g," "),raw.publishedAt);}catch{}
  const manual=new Set<string>((existing?.manual_overrides as string[]|undefined)??[]);
  const payload:Record<string,unknown>={title:raw.title,url,source_id:source.id,source_name:source.name,published_at:raw.publishedAt,fingerprint,duplicate_hint:duplicateHint(raw.title,raw.publishedAt),updated_at:new Date().toISOString()};
  if(!manual.has("summary"))payload.summary=raw.summary??null;
  if(!manual.has("category"))payload.category=classifyPost(raw.title,source.defaultCategory);
  if(!manual.has("audience"))payload.audience=inferAudience(raw.title,source.defaultAudience);
  if(!manual.has("campus"))payload.campus=["all"];
  if(deadline&&!existing?.deadline_at&&!manual.has("deadlineAt")){payload.deadline_at=deadline.deadlineAt;payload.deadline_text=deadline.deadlineText;payload.deadline_confidence=deadline.confidence;payload.deadline_status="pending";}
  if(existing){const {error}=await db.from("posts").update(payload).eq("id",existing.id);if(error)throw error;}else{const {error}=await db.from("posts").insert({...payload,status:"published",is_hot:false,first_seen_at:new Date().toISOString(),manual_overrides:[]});if(error)throw error;}
}

async function crawlSource(source:Source){const started=new Date().toISOString();let discovered=0;try{const html=await fetchText(source.listUrl);const rows=parseSourceHtml(source.id,html,source.listUrl);if(!rows.length)throw new Error("Parser returned no posts");for(const row of rows)await upsertPost(client,source,row);discovered=rows.length;await client.from("sources").upsert({id:source.id,name:source.name,list_url:source.listUrl,parser:source.parser,default_category:source.defaultCategory,default_audience:source.defaultAudience,enabled:true,last_success_at:new Date().toISOString(),consecutive_failures:0},{onConflict:"id"});await client.from("crawl_runs").insert({source_id:source.id,started_at:started,finished_at:new Date().toISOString(),status:"success",discovered_count:discovered});return `${source.id}: ${discovered}`;}catch(error){const {data}=await client.from("sources").select("consecutive_failures").eq("id",source.id).maybeSingle();await client.from("sources").upsert({id:source.id,name:source.name,list_url:source.listUrl,parser:source.parser,default_category:source.defaultCategory,default_audience:source.defaultAudience,enabled:true,consecutive_failures:Number(data?.consecutive_failures??0)+1},{onConflict:"id"});await client.from("crawl_runs").insert({source_id:source.id,started_at:started,finished_at:new Date().toISOString(),status:"failed",discovered_count:discovered,error_message:error instanceof Error?error.message:String(error)});throw error;}}

async function main(){const enabled=sources.filter((source)=>source.enabled);const results=await Promise.allSettled(enabled.map(crawlSource));for(const [index,result] of results.entries()){const source=enabled[index];if(result.status==="fulfilled")console.log(result.value);else console.error(`${source.id}:`,result.reason);}if(results.some((result)=>result.status==="rejected"))process.exitCode=1;}
void main();
