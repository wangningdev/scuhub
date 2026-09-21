import type { MetadataRoute } from "next";
import { siteOrigin } from "@/lib/site-origin";
export default function sitemap():MetadataRoute.Sitemap{const origin=siteOrigin();return["","/timeline","/sections","/ranking","/sites"].map((path)=>({url:`${origin}${path}`,changeFrequency:path===""||path==="/timeline"?"hourly":"daily",priority:path===""||path==="/timeline"?1:.7}));}
