import type { Metadata } from "next";
import AdminDashboard from "@/components/admin-dashboard";
import "./admin.css";

export const metadata: Metadata = {
  title: "网站概览 · 管理后台",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <AdminDashboard />;
}
