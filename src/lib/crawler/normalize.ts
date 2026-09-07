import { createHash } from "node:crypto";

export function normalizeTitle(value:string){return value.replace(/[\s\u00a0]+/g," ").replace(/\s*(查看详情|详情|>)\s*$/g,"").trim();}
export function canonicalizeUrl(value:string,base?:string){const url=new URL(value,base);url.hash="";for(const key of [...url.searchParams.keys()])if(/^utm_|^(from|spm|source)$/i.test(key))url.searchParams.delete(key);url.pathname=url.pathname.replace(/\/{2,}/g,"/");if(url.pathname!=="/")url.pathname=url.pathname.replace(/\/$/,"");return url.toString();}
export function fingerprintUrl(value:string){return createHash("sha256").update(canonicalizeUrl(value)).digest("hex");}
export function duplicateHint(title:string,publishedAt:string){return createHash("sha256").update(`${normalizeTitle(title).toLowerCase()}|${publishedAt.slice(0,10)}`).digest("hex");}
