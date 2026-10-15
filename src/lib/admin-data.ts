import "server-only";
import { RequestFault, serviceClient } from "@/lib/feedback-server";

export const feedbackStatuses = ["new", "in_progress", "resolved", "dismissed"] as const;
export type FeedbackStatus = typeof feedbackStatuses[number];

export async function getAdminDashboard(days: 7 | 30) {
  const { data, error } = await serviceClient().rpc("get_admin_dashboard", { p_days: days });
  if (error || !data) throw new RequestFault(503, "service_unavailable");
  return data;
}

export async function getAdminFeedback(status: FeedbackStatus | "all", page: number) {
  const pageSize = 20;
  let query = serviceClient().from("feedback_messages").select("id,message,email,page_path,created_at,status,admin_note", { count: "exact" }).order("created_at", { ascending: false }).order("id", { ascending: false });
  if (status !== "all") query = query.eq("status", status);
  const { data, error, count } = await query.range((page - 1) * pageSize, page * pageSize - 1);
  if (error) throw new RequestFault(503, "service_unavailable");
  return { items: (data || []).map((row) => ({ id: row.id, message: row.message, email: row.email, pagePath: row.page_path, createdAt: row.created_at, status: row.status, adminNote: row.admin_note })), total: count || 0, page, pageSize };
}

export async function updateAdminFeedback(id: string, status: FeedbackStatus, adminNote: string) {
  const { data, error } = await serviceClient().from("feedback_messages").update({ status, admin_note: adminNote, updated_at: new Date().toISOString() }).eq("id", id).select("id").maybeSingle();
  if (error) throw new RequestFault(503, "service_unavailable");
  if (!data) throw new RequestFault(404, "feedback_not_found");
}
