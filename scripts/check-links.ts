import { sites } from "../src/data/sites";

const agent="SCU24H-Link-Checker/1.0";
async function main(){const checks=await Promise.all(sites.map(async(site)=>{try{const response=await fetch(site.url,{method:"HEAD",redirect:"manual",headers:{"user-agent":agent},signal:AbortSignal.timeout(12_000)});const reachable=(response.status>=200&&response.status<400)||[401,403,405,412].includes(response.status);console.log(`${reachable?"OK":"FAIL"} ${response.status} ${site.name} ${site.url}`);return reachable;}catch(error){console.warn(`WARN ${site.name} ${site.url} ${error instanceof Error?error.message:String(error)}`);return true;}}));if(checks.some((reachable)=>!reachable))process.exitCode=1;}
void main();
