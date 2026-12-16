import type { Metadata } from "next";
import { CampusWorkspace } from "@/components/campus-workspace";
import { sites } from "@/data/sites";
import { getPublicPosts } from "@/lib/posts";

export const metadata:Metadata={ title:"校园网址导航", description:"四川大学常用网站与校内系统统一导航。" };
export const dynamic = "force-dynamic";
export default async function SitesPage(){const feed=await getPublicPosts();return <CampusWorkspace view="sites" initialFeed={feed} allSites={sites}/>}
