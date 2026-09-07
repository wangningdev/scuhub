import { parseList, sourceConfig, type SourceId } from "./parser";
interface Env { SUPABASE_URL: string; SUPABASE_SERVICE_ROLE_KEY: string; PUBLISH_NOTICES: string }

async function rpc(env: Env, name: string, args: Record<string, unknown>) {
  const headers: Record<string,string> = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, "Content-Type":"application/json" };
  if (env.SUPABASE_SERVICE_ROLE_KEY.startsWith("eyJ")) headers.Authorization = `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`;
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`,{method:"POST",headers,body:JSON.stringify(args),signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw new Error(`database_${response.status}`);
  return response.json();
}
async function readSource(id: SourceId) {
  for (let attempt=0; attempt<3; attempt++) {
    try {
      const signal = AbortSignal.timeout(15000);
      let url: string = sourceConfig[id].url;
      for (let redirects=0; redirects<=3; redirects++) {
        const response=await fetch(url,{signal,redirect:"manual",headers:{"User-Agent":"SCU24H-Public-Notice-Aggregator/1.0"}});
        if (response.status>=300 && response.status<400) {
          const location=response.headers.get("location");
          await response.body?.cancel();
          if (!location) throw new Error("invalid_redirect");
          const target=new URL(location,url);
          if (target.origin!==new URL(sourceConfig[id].url).origin || target.username || target.password) throw new Error("blocked_redirect");
          url=target.href;
          continue;
        }
        if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) {
          await response.body?.cancel();
          throw new Error(`source_http_${response.status}`);
        }
        return await parseList(id,response);
      }
      throw new Error("too_many_redirects");
    } catch (error) { if (attempt===2) throw error; }
  }
  throw new Error("source_unavailable");
}
export async function crawl(id: SourceId, env: Env) {
  const token=await rpc(env,"acquire_crawl",{p_source_id:id});
  if (!token) return;
  try {
    const posts=await readSource(id);
    await rpc(env,"finish_crawl",{p_source_id:id,p_token:token,p_posts:posts,p_publish:env.PUBLISH_NOTICES==="true"});
    console.log(JSON.stringify({source:id,status:"success",count:posts.length,finishedAt:new Date().toISOString()}));
  } catch (error) {
    // Never log response bodies, URLs with credentials, or tokens.
    const code=error instanceof Error && /^[a-z_]+(?:_\d+)?$/.test(error.message) ? error.message : "crawl_failed";
    await rpc(env,"finish_crawl",{p_source_id:id,p_token:token,p_posts:[],p_error:code});
    console.error(JSON.stringify({source:id,status:"failed",code}));
    throw new Error(code);
  }
}
const worker = {
  async scheduled(event: {cron:string}, env: Env) {
    const id: SourceId | undefined = event.cron.startsWith("0,") ? "jwc" : event.cron.startsWith("3,") ? "xgb" : event.cron.startsWith("6,") ? "ygb" : undefined;
    if (!id) throw new Error("unknown_schedule");
    await crawl(id,env);
  },
};
export default worker;
