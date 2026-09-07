import { Miniflare } from "miniflare";
import { buildSync } from "esbuild";

// Manual maintenance only: executes the same Worker in a local, loopback-only runtime.
const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Missing server-side database configuration");
const script=buildSync({stdin:{contents:`import worker from './worker/index'; export default {async fetch(r,env){await worker.scheduled({cron:await r.text()},env);return new Response('ok')}}`,resolveDir:process.cwd()},bundle:true,write:false,platform:"browser",format:"esm"}).outputFiles[0].text;
const runtime=new Miniflare({host:"127.0.0.1",workers:[{config:{name:"manual-crawler",type:"worker",compatibilityDate:"2026-09-07",manifest:{mainModule:"index.js",modules:{"index.js":{type:"esm",contents:script}}},env:{
  SUPABASE_URL:{type:"json",value:url},SUPABASE_SERVICE_ROLE_KEY:{type:"json",value:key},PUBLISH_NOTICES:{type:"json",value:process.env.PUBLISH_NOTICES ?? "false"},
}}}]});
let failed=false;
try {
  for (const cron of ["0,10,20,30,40,50 * * * *","3,13,23,33,43,53 * * * *","6,16,26,36,46,56 * * * *"]) {
    try { const result=await runtime.dispatchFetch("http://localhost/",{method:"POST",body:cron}); if(!result.ok) failed=true; }
    catch { failed=true; }
  }
} finally { await runtime.dispose(); }
if(failed) process.exitCode=1;
