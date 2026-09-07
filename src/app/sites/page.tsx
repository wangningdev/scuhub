import type { Metadata } from "next";
import { SimpleHeader } from "@/components/simple-header";
import { SiteDirectory } from "@/components/site-directory";
import { sites } from "@/data/sites";

export const metadata:Metadata={ title:"校园网址导航", description:"四川大学常用网站与校内系统统一导航。" };
export default function SitesPage(){return <main className="min-h-screen"><SimpleHeader title="校园网址导航" description={`共收录 ${sites.length} 个官方入口，可按分类、人群和校区筛选。需要登录的系统只提供跳转，不读取任何个人数据。`}/><SiteDirectory sites={sites}/></main>}
