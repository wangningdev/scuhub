import type { MetadataRoute } from "next";
import { siteOrigin } from "@/lib/site-origin";
export default function sitemap():MetadataRoute.Sitemap{const origin=siteOrigin();return["","/featured","/timeline","/sections","/ranking","/events","/sites","/feedback"].map((path)=>({url:`${origin}${path}`,changeFrequency:["","/featured","/timeline","/events"].includes(path)?"hourly":"daily",priority:["","/featured","/timeline"].includes(path)?1:.7}));}
