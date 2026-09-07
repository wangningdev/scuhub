import type { MetadataRoute } from "next";
import { categories } from "@/types";
import { siteOrigin } from "@/lib/site-origin";
export default function sitemap():MetadataRoute.Sitemap{const origin=siteOrigin();return["","/sites","/news",...categories.slice(1).map((item)=>`/category/${encodeURIComponent(item)}`)].map((path)=>({url:`${origin}${path}`,changeFrequency:path===""?"hourly":"daily",priority:path===""?1:.7}));}
