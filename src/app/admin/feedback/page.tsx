import type { Metadata } from "next";
import AdminDashboard from "@/components/admin-dashboard";
import "../admin.css";

export const metadata: Metadata = {
  title: "反馈管理 · 管理后台",
  robots: { index: false, follow: false },
};

export default function AdminFeedbackPage() {
  return <AdminDashboard initialView="feedback" />;
}
