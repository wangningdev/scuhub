"use client";
import { useEffect, useRef, useState } from "react";
import { X, CheckCircle2 } from "lucide-react";
import type { Site } from "@/types";
export function LinkReportDialog({
  site,
  onClose,
}: {
  site: Site;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  const [reason, setReason] = useState("无法打开");
  const [detail, setDetail] = useState("");
  const [hp, setHp] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  useEffect(() => {
    const node = dialog.current;
    const previous = document.activeElement as HTMLElement | null;
    node?.showModal();
    return () => {
      node?.close();
      previous?.focus();
    };
  }, []);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (state === "sending") return;
    setState("sending");
    setError("");
    try {
      const response = await fetch("/api/link-reports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ siteId: site.id, reason, detail, hp }),
      });
      if (!response.ok) {
        setError(
          response.status === 429
            ? "今天提交的反馈较多，请明天再试。"
            : response.status === 503
              ? "反馈服务暂不可用，你填写的内容已保留，请稍后重试。"
              : "提交未成功，请检查内容后重试。",
        );
        setState("idle");
        return;
      }
      setState("sent");
    } catch {
      setError("网络连接失败，你填写的内容已保留。");
      setState("idle");
    }
  }
  return (
    <dialog
      ref={dialog}
      className="report-dialog"
      aria-labelledby="report-title"
      onClose={() => {
        // Ignore the queued cleanup event when Strict Mode has reopened the dialog.
        if (!dialog.current?.open) close.current();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) dialog.current?.close();
      }}
    >
      <div className="dialog-heading">
        <div>
          <h2 id="report-title">反馈链接问题</h2>
          <p>{site.name}</p>
        </div>
        <button
          className="icon-button"
          aria-label="关闭反馈"
          onClick={() => dialog.current?.close()}
        >
          <X size={20} />
        </button>
      </div>
      {state === "sent" ? (
        <div className="report-success" role="status">
          <CheckCircle2 size={32} />
          <h3>反馈已收到</h3>
          <p>感谢你帮助大家找到正确的校园入口。</p>
          <button
            className="primary-button"
            onClick={() => dialog.current?.close()}
          >
            完成
          </button>
        </div>
      ) : (
        <form onSubmit={submit}>
          <label>
            问题类型
            <select value={reason} onChange={(e) => setReason(e.target.value)}>
              {["无法打开", "跳转错误", "信息已过期", "其他"].map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          <label>
            补充说明 <span className="muted">（选填）</span>
            <textarea
              rows={4}
              maxLength={500}
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              placeholder="描述遇到的问题，请勿填写个人信息"
            />
          </label>
          <div className="honeypot" aria-hidden="true">
            <input
              aria-label="请留空"
              tabIndex={-1}
              autoComplete="off"
              value={hp}
              onChange={(e) => setHp(e.target.value)}
            />
          </div>
          <span className="muted">{detail.length}/500</span>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="primary-button" disabled={state === "sending"}>
            {state === "sending" ? "正在提交…" : "提交反馈"}
          </button>
        </form>
      )}
    </dialog>
  );
}
