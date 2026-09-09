import type { MetadataRoute } from "next";
import { siteOrigin } from "@/lib/site-origin";
export default function sitemap():MetadataRoute.Sitemap{const origin=siteOrigin();return["","/sections","/ranking","/sites"].map((path)=>({url:`${origin}${path}`,changeFrequency:path===""?"hourly":"daily",priority:path===""?1:.7}));}
