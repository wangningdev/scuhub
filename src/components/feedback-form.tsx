"use client";

import { useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, CheckCircle2, MessageSquare, Send } from "lucide-react";
import { newRequestId } from "@/lib/client-id";

export function FeedbackForm({ onReturnFeatured }: { onReturnFeatured?: (event: MouseEvent<HTMLAnchorElement>) => void } = {}) {
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [hp, setHp] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  const requestId = useRef("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (state === "sending" || message.trim().length < 5) return;
    if (!requestId.current) requestId.current = newRequestId();
    setState("sending"); setError("");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetch("/api/feedback", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: message.trim(), email: email.trim(), hp, requestId: requestId.current, pagePath: "/feedback" }),
        signal: controller.signal,
      });
      if (!response.ok) {
        setError(response.status === 429 ? "今天提交的反馈较多，请明天再试。" : response.status === 400 ? "请填写 5 至 2000 字的内容，并检查邮箱格式。" : "反馈服务暂不可用，内容已保留，请稍后重试。");
        setState("idle"); return;
      }
      setState("sent");
    } catch { setError("网络连接失败，内容已保留，请稍后重试。"); setState("idle"); }
    finally { clearTimeout(timeout); }
  }
  function edit(value: string) { setMessage(value); requestId.current = ""; }
  return <section className="feedback-page">
    <div className="feedback-heading"><span className="heading-kicker">FEEDBACK</span><h1>说说你的想法</h1><p>发现问题、想要的功能、用起来不顺手的地方，都可以告诉我，我都会看到。</p></div>
    <div className="feedback-layout">
      <section className="feedback-card">
        {state === "sent" ? <div className="feedback-sent" role="status"><CheckCircle2 size={44} /><h2>反馈已收到</h2><p>谢谢你让万事屋变得更好。你的建议已送达后台，我会认真查看。</p><div><button className="primary-button" onClick={() => { setMessage(""); setEmail(""); requestId.current = ""; setState("idle"); }}>再说一点</button><Link href="/featured" onClick={onReturnFeatured}><ArrowLeft size={15} />返回精选</Link></div></div> : <form onSubmit={submit}>
          <div className="feedback-fields"><label htmlFor="feedback-message">想说点什么？</label><div className="feedback-textarea"><textarea id="feedback-message" value={message} onChange={(event) => edit(event.target.value)} placeholder="比如：某条通知的标题不太准、想要一个新功能、手机上哪里不好点……" minLength={5} maxLength={2000} required disabled={state === "sending"} /><span aria-live="polite">{message.length} / 2000</span></div>
            <label htmlFor="feedback-email">邮箱 <span>（选填）</span></label><input id="feedback-email" type="email" autoComplete="email" maxLength={254} value={email} onChange={(event) => { setEmail(event.target.value); requestId.current = ""; }} placeholder="留下邮箱，方便我与你进一步联系" disabled={state === "sending"} />
            <div className="honeypot" aria-hidden="true"><label>请留空<input tabIndex={-1} autoComplete="off" value={hp} onChange={(event) => setHp(event.target.value)} /></label></div>
            {error && <p className="form-error" role="alert">{error}</p>}
          </div>
          <div className="feedback-submit"><p>请勿提交密码、证件号码等敏感信息。反馈内容和选填邮箱仅供站点维护者查看，用于改进网站与联系反馈人。</p><button className="primary-button" disabled={state === "sending" || message.trim().length < 5}><Send size={16} />{state === "sending" ? "正在发送…" : "发送反馈"}</button></div>
        </form>}
      </section>
      <aside className="feedback-help"><section><h2><MessageSquare size={17} />写清楚这几点，处理更快</h2><ol><li><span>01</span>出问题的页面或通知链接</li><li><span>02</span>你看到了什么，原本想做什么</li><li><span>03</span>如果是功能建议，说说使用场景</li></ol></section><section><h2>来源方</h2><p>如果你是来源方，希望更正、下架或调整展示方式，写明对应的通知链接和你的诉求即可。</p></section><Link className="feedback-return" href="/featured" onClick={onReturnFeatured}>继续浏览校园动态<ArrowUpRight size={16} /></Link></aside>
    </div>
  </section>;
}
