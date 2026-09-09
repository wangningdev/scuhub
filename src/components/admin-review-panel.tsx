"use client";

import { useEffect, useState } from "react";
import { CalendarClock, Check, ExternalLink, LogOut, RefreshCw, ShieldCheck, X } from "lucide-react";

type DeadlineRow = { id:string; title:string; url:string; source_name:string; published_at:string; deadline_at?:string; deadline_text?:string; deadline_confidence?:number };
type EventRow = { id:string; source_article_url:string; source_article_title:string; source_image_url?:string; raw_text:string; name:string; event_start_at?:string; event_end_at?:string; location?:string; campus:string[]; organizer?:string; event_type:string; confidence:number };
type Queue = { deadlines: DeadlineRow[]; events: EventRow[] };

function toLocalInput(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

export function AdminReviewPanel() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [configured, setConfigured] = useState(true);
  const [accessCode, setAccessCode] = useState("");
  const [queue, setQueue] = useState<Queue>({ deadlines: [], events: [] });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function loadQueue() {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/review", { cache: "no-store" });
      if (response.status === 401) { setAuthenticated(false); return; }
      if (!response.ok) throw new Error();
      setQueue(await response.json());
      setAuthenticated(true);
    } catch { setMessage("审核队列暂时无法读取，请稍后重试。"); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    void fetch("/api/admin/session", { cache: "no-store" }).then((response) => response.json()).then((state) => {
      setConfigured(state.configured !== false);
      setAuthenticated(state.authenticated === true);
      if (state.authenticated) void loadQueue();
    }).catch(() => { setAuthenticated(false); setMessage("服务暂不可用。"); });
  }, []);

  async function login(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/admin/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accessCode }) });
      if (!response.ok) { const value = await response.json(); setMessage(value.error === "rate_limited" ? "尝试次数过多，请 15 分钟后再试。" : value.error === "not_configured" ? "服务器尚未配置审核访问码。" : "访问码不正确。"); return; }
      setAccessCode(""); setAuthenticated(true); await loadQueue();
    } catch { setMessage("登录服务暂不可用。"); }
    finally { setBusy(false); }
  }

  async function logout() {
    await fetch("/api/admin/session", { method: "DELETE" });
    setAuthenticated(false); setQueue({ deadlines: [], events: [] });
  }

  async function submit(payload: Record<string, unknown>) {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/admin/review", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      if (!response.ok) throw new Error();
      setMessage("审核结果已保存。"); await loadQueue();
    } catch { setMessage("保存失败，当前候选可能已被处理，请刷新后重试。"); }
    finally { setBusy(false); }
  }

  if (authenticated === null) return <main className="admin-shell"><div className="admin-login"><RefreshCw className="spin" /><p>正在检查审核会话…</p></div></main>;
  if (!authenticated) return <main className="admin-shell"><form className="admin-login" onSubmit={login}><ShieldCheck size={34} /><h1>内容审核</h1><p>这里用于确认截止日期和校园活动，不属于公开网站功能。</p><label>管理员访问码<input type="password" value={accessCode} onChange={(event) => setAccessCode(event.target.value)} autoComplete="current-password" disabled={!configured} /></label><button disabled={busy || !configured}>进入审核台</button>{message && <p role="alert" className="admin-message">{message}</p>}</form></main>;

  return <main className="admin-shell admin-review-shell">
    <header className="admin-header"><div><span>SCU24H OPERATIONS</span><h1>内容审核台</h1><p>候选内容在确认前不会出现在公开页面。</p></div><div><button onClick={loadQueue} disabled={busy}><RefreshCw size={16} />刷新</button><button onClick={logout}><LogOut size={16} />退出</button></div></header>
    {message && <p role="status" className="admin-message">{message}</p>}
    <section className="admin-review-section"><header><h2><CalendarClock size={19} />截止日期候选</h2><span>{queue.deadlines.length} 条</span></header>{queue.deadlines.length ? queue.deadlines.map((row) => <DeadlineReview key={row.id} row={row} disabled={busy} submit={submit} />) : <p className="admin-empty">没有待审核的截止日期</p>}</section>
    <section className="admin-review-section"><header><h2>校园活动候选</h2><span>{queue.events.length} 条</span></header>{queue.events.length ? queue.events.map((row) => <EventReview key={row.id} row={row} disabled={busy} submit={submit} />) : <p className="admin-empty">没有待审核的校园活动</p>}</section>
  </main>;
}

function DeadlineReview({ row, disabled, submit }: { row:DeadlineRow; disabled:boolean; submit:(value:Record<string,unknown>)=>Promise<void> }) {
  const [deadlineAt, setDeadlineAt] = useState(toLocalInput(row.deadline_at));
  const [deadlineText, setDeadlineText] = useState(row.deadline_text ?? "");
  return <article className="admin-review-card"><div className="admin-card-title"><div><span>{row.source_name}</span><h3>{row.title}</h3></div><a href={row.url} target="_blank" rel="noopener noreferrer" aria-label="查看官网原文"><ExternalLink size={17} /></a></div><blockquote>{row.deadline_text || "未保留上下文"}</blockquote><div className="admin-fields"><label>确认截止时间<input type="datetime-local" value={deadlineAt} onChange={(event) => setDeadlineAt(event.target.value)} /></label><label>公开说明<input value={deadlineText} onChange={(event) => setDeadlineText(event.target.value)} maxLength={500} /></label></div><div className="admin-actions"><small>识别置信度 {Math.round((row.deadline_confidence ?? 0) * 100)}%</small><button className="reject" disabled={disabled} onClick={() => submit({ kind:"deadline", id:row.id, action:"rejected" })}><X size={16} />驳回</button><button disabled={disabled || !deadlineAt} onClick={() => submit({ kind:"deadline", id:row.id, action:"confirmed", deadlineAt:new Date(deadlineAt).toISOString(), deadlineText })}><Check size={16} />确认公开</button></div></article>;
}

function EventReview({ row, disabled, submit }: { row:EventRow; disabled:boolean; submit:(value:Record<string,unknown>)=>Promise<void> }) {
  const [name, setName] = useState(row.name); const [start, setStart] = useState(toLocalInput(row.event_start_at)); const [end, setEnd] = useState(toLocalInput(row.event_end_at)); const [location, setLocation] = useState(row.location ?? ""); const [organizer, setOrganizer] = useState(row.organizer ?? ""); const [eventType, setEventType] = useState(row.event_type);
  return <article className="admin-review-card"><div className="admin-card-title"><div><span>{row.source_article_title}</span><h3>{name}</h3></div><a href={row.source_article_url} target="_blank" rel="noopener noreferrer" aria-label="查看官网原文"><ExternalLink size={17} /></a></div>{row.source_image_url && <a className="admin-source-image" href={row.source_image_url} target="_blank" rel="noopener noreferrer">查看识别原图</a>}<div className="admin-fields event-fields"><label>活动名称<input value={name} onChange={(event) => setName(event.target.value)} /></label><label>开始时间<input type="datetime-local" value={start} onChange={(event) => setStart(event.target.value)} /></label><label>结束时间<input type="datetime-local" value={end} onChange={(event) => setEnd(event.target.value)} /></label><label>地点<input value={location} onChange={(event) => setLocation(event.target.value)} /></label><label>主办方<input value={organizer} onChange={(event) => setOrganizer(event.target.value)} /></label><label>活动类型<select value={eventType} onChange={(event) => setEventType(event.target.value)}><option>学术讲座</option><option>体育比赛</option><option>文艺活动</option><option>校园活动</option></select></label></div><details><summary>查看 OCR 上下文</summary><pre>{row.raw_text}</pre></details><div className="admin-actions"><small>识别置信度 {Math.round(row.confidence * 100)}%</small><button className="reject" disabled={disabled} onClick={() => submit({ kind:"event", id:row.id, action:"rejected" })}><X size={16} />驳回</button><button disabled={disabled || !name || !start} onClick={() => submit({ kind:"event", id:row.id, action:"confirmed", value:{ name,eventStartAt:new Date(start).toISOString(),...(end?{eventEndAt:new Date(end).toISOString()}:{}),location,organizer,eventType,campus:row.campus?.length?row.campus:["all"] } })}><Check size={16} />确认公开</button></div></article>;
}
