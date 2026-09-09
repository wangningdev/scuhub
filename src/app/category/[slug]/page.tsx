import { notFound, redirect } from "next/navigation";
import { categories, type Category } from "@/types";

const valid=categories.slice(1) as readonly Category[];
export function generateStaticParams(){return valid.map((slug)=>({slug}));}
export default async function CategoryPage({params}:PageProps<"/category/[slug]">){const {slug}=await params;const decoded=decodeURIComponent(slug) as Category;if(!valid.includes(decoded))notFound();redirect(`/sections?category=${encodeURIComponent(decoded)}`)}
