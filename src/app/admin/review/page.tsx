import type { Metadata } from "next";
import { AdminReviewPanel } from "@/components/admin-review-panel";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "内容审核", robots: { index: false, follow: false } };

export default function AdminReviewPage() { return <AdminReviewPanel />; }
