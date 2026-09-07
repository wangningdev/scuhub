import type { MetadataRoute } from "next";
import { categories } from "@/types";
export default function sitemap():MetadataRoute.Sitemap{const origin=process.env.NEXT_PUBLIC_SITE_URL??"http://localhost:3000";return["","/sites","/news",...categories.slice(1).map((item)=>`/category/${encodeURIComponent(item)}`)].map((path)=>({url:`${origin}${path}`,lastModified:new Date(),changeFrequency:path===""?"hourly":"daily",priority:path===""?1:.7}));}
