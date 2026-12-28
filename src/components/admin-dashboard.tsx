"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpRight, BarChart3,
  Check, ChevronLeft, ChevronRight, Clock3, Eye, LoaderCircle, LockKeyhole,
  LogOut, MessageSquare, RefreshCw, ShieldCheck, Users,
} from "lucide-react";

type FeedbackStatus = "new" | "in_progress" | "resolved" | "dismissed";
type FeedbackFilter = FeedbackStatus | "all";
type View = "overview" | "feedback";
type Feedback = {
  id: string; message: string; email: string | null; pagePath: string | null;
  createdAt: string; status: FeedbackStatus; adminNote: string;
};
type FeedbackPage = { items: Feedback[]; total: number; page: number; pageSize: number };
type Dashboard = {
  today: { pageviews: number; visitors: number };
  totals: { pageviews: number; feedback: number; pending: number };
  series: { date: string; pageviews: number; visitors: number }[];
  pages: { path: string; pageviews: number }[];
  startedAt: string | null;
};

const statusLabels: Record<FeedbackStatus, string> = {
  new: "待处理", in_progress: "处理中", resolved: "已解决", dismissed: "已归档",
};
const filters: { value: FeedbackFilter; label: string }[] = [
  { value: "all", label: "全部反馈" },
  ...Object.entries(statusLabels).map(([value, label]) => ({ value: value as FeedbackStatus, label })),
];
const pageNames: Record<string, string> = {
  "/": "精选", "/featured": "精选", "/timeline": "全部动态", "/sections": "分板块",
  "/ranking": "热点榜", "/sites": "校园网站", "/favorites": "我的收藏与个人设置",
  "/events": "校园活动与日历", "/feedback": "意见反馈",
};
function publicPageHref(path: "/featured" | "/feedback") {
  try {
    const site = new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "");
    if (!(["http:", "https:"].includes(site.protocol)) || site.username || site.password) return path;
    return new URL(path, site.origin).href;
  } catch { return path; }
}
const number = (value: number) => new Intl.NumberFormat("zh-CN").format(value);
const dateTime = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "时间暂不可用" : new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(date);
};
const shortDate = (value: string) => value.slice(5).replace("-", "/");

class ApiError extends Error {
  constructor(public status: number) { super(`Request failed: ${status}`); }
}

async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) throw new ApiError(response.status);
  return response.json() as Promise<T>;
}

function errorText(error: unknown, fallback: string) {
  if (error instanceof ApiError && error.status === 429) return "操作较频繁，请稍后再试。";
  if (error instanceof ApiError && error.status === 503) return "后台服务暂不可用，请稍后重试。";
  return fallback;
}

function StatusBadge({ status }: { status: FeedbackStatus }) {
  return <span className={`adm-status adm-status-${status}`}><i />{statusLabels[status]}</span>;
}

function EmptyState({ title, description, icon = "feedback" }: { title: string; description: string; icon?: "feedback" | "chart" }) {
  const Icon = icon === "chart" ? BarChart3 : MessageSquare;
  return <div className="adm-empty"><span><Icon size={23} /></span><h3>{title}</h3><p>{description}</p></div>;
}

function TrendChart({ data, days }: { data: Dashboard; days: number }) {
  const peak = Math.max(1, ...data.series.flatMap((item) => [item.pageviews, item.visitors]));
  const periodViews = data.series.reduce((sum, item) => sum + item.pageviews, 0);
  return <section className="adm-card adm-trend">
    <div className="adm-card-heading"><div><h2>访问趋势</h2><p>最近 {days} 天的本站访问情况</p></div><div className="adm-legend"><span><i />浏览量</span><span><i />访客</span></div></div>
    <div className="adm-trend-total"><strong>{number(periodViews)}</strong><span>次浏览</span></div>
    {data.startedAt ? <>
      <div className="adm-chart" role="img" aria-label={`最近 ${days} 天每日浏览量和访客趋势，合计 ${periodViews} 次浏览。展开下方数据表可查看每日数据。`}>
        <div className="adm-chart-axis" aria-hidden="true"><span>{number(peak)}</span><span>{number(Math.round(peak / 2))}</span><span>0</span></div>
        <div className="adm-chart-plot">
          <div className="adm-chart-grid" aria-hidden="true"><i /><i /><i /></div>
          <div className={`adm-chart-columns adm-chart-columns-${days}`}>
            {data.series.map((item, index) => <div className="adm-chart-column" key={item.date} title={`${item.date} · 浏览量 ${item.pageviews} · 访客 ${item.visitors}`}>
              <div className="adm-chart-bars"><i style={{ height: `${(item.pageviews / peak) * 100}%` }} /><i style={{ height: `${(item.visitors / peak) * 100}%` }} /></div>
              <span>{days === 7 || index === 0 || index === data.series.length - 1 || index % 5 === 0 ? shortDate(item.date) : ""}</span>
            </div>)}
          </div>
        </div>
      </div>
      <details className="adm-chart-data"><summary>查看每日数据<ArrowDownToLine size={13} /></summary><div className="adm-table-scroll"><table><caption className="adm-sr-only">每日浏览量与访客</caption><thead><tr><th>日期</th><th>浏览量 PV</th><th>访客 UV</th></tr></thead><tbody>{data.series.map((item) => <tr key={item.date}><td>{item.date}</td><td>{number(item.pageviews)}</td><td>{number(item.visitors)}</td></tr>)}</tbody></table></div></details>
    </> : <EmptyState title="等待第一位访客" description="启用统计后，真实访问数据会显示在这里。" icon="chart" />}
    <div className="adm-card-footer"><span>累计浏览量 <b>{number(data.totals.pageviews)}</b></span><span>按北京时间统计</span></div>
  </section>;
}

export default function AdminDashboard({ initialView = "overview" }: { initialView?: View }) {
  const sessionEpoch = useRef(0);
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [configured, setConfigured] = useState(true);
  const [authAttempt, setAuthAttempt] = useState(0);
  const [authError, setAuthError] = useState("");
  const [code, setCode] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [days, setDays] = useState<7 | 30>(7);
  const [refresh, setRefresh] = useState(0);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [recent, setRecent] = useState<Feedback[]>([]);
  const [recentFailed, setRecentFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [filter, setFilter] = useState<FeedbackFilter>("all");
  const [page, setPage] = useState(1);
  const [feedbackPage, setFeedbackPage] = useState<FeedbackPage | null>(null);
  const [selected, setSelected] = useState<Feedback | null>(null);
  const [editStatus, setEditStatus] = useState<FeedbackStatus>("new");
  const [editNote, setEditNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [saveError, setSaveError] = useState("");

  const selectFeedback = useCallback((item: Feedback | null) => {
    setSelected(item);
    setEditStatus(item?.status ?? "new");
    setEditNote(item?.adminNote ?? "");
    setSaveMessage("");
    setSaveError("");
  }, []);

  const clearPrivateData = useCallback(() => {
    sessionEpoch.current += 1;
    setDashboard(null);
    setRecent([]);
    setRecentFailed(false);
    setFeedbackPage(null);
    setLastUpdated(null);
    setLoadError("");
    selectFeedback(null);
  }, [selectFeedback]);

  function prepareLoad() { setLoading(true); setLoadError(""); }
  function refreshData() { prepareLoad(); setRefresh((value) => value + 1); }

  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/admin/auth", { cache: "no-store", signal: abort.signal })
      .then(readJson<{ authenticated: boolean; configured: boolean }>)
      .then((result) => { if (!abort.signal.aborted) { setAuthenticated(result.authenticated); setConfigured(result.configured); } })
      .catch((error) => {
        if (abort.signal.aborted) return;
        setAuthenticated(false);
        setAuthError(errorText(error, "暂时无法连接后台，请重试。"));
      });
    return () => abort.abort();
  }, [authAttempt]);

  const request = useCallback(async <T,>(url: string, init?: RequestInit): Promise<T> => {
    const epoch = sessionEpoch.current;
    const response = await fetch(url, { cache: "no-store", ...init });
    if (epoch !== sessionEpoch.current) throw new ApiError(401);
    if (response.status === 401) {
      setAuthenticated(false);
      clearPrivateData();
      setAuthError("登录已过期，请重新输入访问码。");
    }
    const result = await readJson<T>(response);
    if (epoch !== sessionEpoch.current) throw new ApiError(401);
    return result;
  }, [clearPrivateData]);

  useEffect(() => {
    if (!authenticated || initialView !== "overview") return;
    const epoch = sessionEpoch.current;
    const abort = new AbortController();
    let active = true;
    Promise.resolve().then(() => Promise.allSettled([
      request<Dashboard>(`/api/admin/dashboard?days=${days}`, { signal: abort.signal }),
      request<FeedbackPage>("/api/admin/feedback?status=all&page=1", { signal: abort.signal }),
    ])).then(([summary, feedback]) => {
      if (!active || epoch !== sessionEpoch.current) return;
      if (summary.status === "fulfilled") { setDashboard(summary.value); setLastUpdated(new Date().toISOString()); }
      else setLoadError(errorText(summary.reason, "访问统计加载失败，请重试。"));
      setRecent(feedback.status === "fulfilled" ? feedback.value.items.slice(0, 4) : []);
      setRecentFailed(feedback.status === "rejected");
      setLoading(false);
    });
    return () => { active = false; abort.abort(); };
  }, [authenticated, days, initialView, refresh, request]);

  useEffect(() => {
    if (!authenticated || initialView !== "feedback") return;
    const epoch = sessionEpoch.current;
    const abort = new AbortController();
    let active = true;
    Promise.resolve().then(() => request<FeedbackPage>(`/api/admin/feedback?status=${filter}&page=${page}`, { signal: abort.signal }))
      .then((result) => {
        if (!active || epoch !== sessionEpoch.current) return;
        const lastPage = Math.max(1, Math.ceil(result.total / result.pageSize));
        if (page > lastPage) { setPage(lastPage); return; }
        setFeedbackPage(result);
        setLastUpdated(new Date().toISOString());
        selectFeedback(result.items[0] ?? null);
      })
      .catch((error) => { if (active && epoch === sessionEpoch.current) setLoadError(errorText(error, "反馈加载失败，请重试。")); })
      .finally(() => { if (active && epoch === sessionEpoch.current) setLoading(false); });
    return () => { active = false; abort.abort(); };
  }, [authenticated, filter, initialView, page, refresh, request, selectFeedback]);

  async function login(event: FormEvent) {
    event.preventDefault();
    if (!code.trim() || loggingIn || !configured) return;
    setLoggingIn(true);
    setAuthError("");
    try {
      await fetch("/api/admin/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: code.trim() }) }).then(readJson);
      clearPrivateData();
      setCode("");
      prepareLoad();
      setAuthenticated(true);
    } catch (error) {
      setAuthError(error instanceof ApiError && error.status === 401 ? "访问码不正确，请检查后重试。" : errorText(error, "登录失败，请稍后重试。"));
    } finally { setLoggingIn(false); }
  }

  async function logout() {
    setLoggingOut(true);
    try {
      await request("/api/admin/auth", { method: "DELETE" });
      clearPrivateData(); setAuthenticated(false); setAuthError("");
    } catch (error) { setLoadError(errorText(error, "退出失败，请重试。")); }
    finally { setLoggingOut(false); }
  }

  async function saveFeedback(event: FormEvent) {
    event.preventDefault();
    if (!selected || saving || loading) return;
    const epoch = sessionEpoch.current;
    setSaving(true); setSaveError(""); setSaveMessage("");
    try {
      await request("/api/admin/feedback", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: selected.id, status: editStatus, adminNote: editNote.trim() }),
      });
      if (epoch !== sessionEpoch.current) return;
      const updated = { ...selected, status: editStatus, adminNote: editNote.trim() };
      setSelected(updated);
      setEditNote(updated.adminNote);
      setFeedbackPage((current) => current ? { ...current, items: current.items.map((item) => item.id === updated.id ? updated : item) } : null);
      setSaveMessage("处理结果已保存。");
      if (filter !== "all" && editStatus !== filter) refreshData();
    } catch (error) { if (epoch === sessionEpoch.current) setSaveError(errorText(error, "保存失败，内容已保留，请重试。")); }
    finally { setSaving(false); }
  }

  if (!authenticated) return <main className="adm-auth-shell">
    <Link className="adm-auth-back" href={publicPageHref("/featured")}><ArrowLeft size={16} />返回万事屋</Link>
    <section className="adm-auth-card" aria-labelledby="adm-login-title">
      <span className="adm-brand-mark brand-icon" role="img" aria-label="万事屋" /><span className="adm-eyebrow">WANSHIWU · ADMIN</span>
      <h1 id="adm-login-title">网站管理后台</h1><p>查看网站访问情况，认真处理每一条建议。</p>
      {authenticated === null ? <div className="adm-auth-check" role="status"><LoaderCircle className="adm-spin" size={21} />正在检查登录状态…</div> : <form onSubmit={login}>
        <label htmlFor="adm-access-code">管理员访问码</label><div className="adm-password"><LockKeyhole size={17} /><input id="adm-access-code" type="password" autoComplete="current-password" value={code} onChange={(event) => setCode(event.target.value)} placeholder="输入管理员访问码" required disabled={!configured || loggingIn} /></div>
        {!configured && <p className="adm-alert" role="alert">后台访问码尚未配置，请在服务器设置管理员访问码后重试。</p>}
        {authError && <p className="adm-alert" role="alert">{authError}</p>}
        <button className="adm-button adm-button-primary adm-login-button" type="submit" disabled={!configured || !code.trim() || loggingIn}>{loggingIn ? <LoaderCircle className="adm-spin" size={16} /> : <ShieldCheck size={16} />}{loggingIn ? "正在登录…" : "进入后台"}<ArrowRight size={16} /></button>
        {authError && <button className="adm-text-button adm-auth-retry" type="button" onClick={() => { setAuthError(""); setAuthenticated(null); setAuthAttempt((value) => value + 1); }}>重新检查连接</button>}
      </form>}
      <div className="adm-auth-footer"><ShieldCheck size={14} />仅管理员可查看统计与反馈</div>
    </section>
    <p className="adm-auth-caption">万事屋 · 把校园信息整理得更好</p>
  </main>;

  const title = initialView === "overview" ? "网站概览" : "反馈管理";
  const totalPages = Math.max(1, Math.ceil((feedbackPage?.total ?? 0) / (feedbackPage?.pageSize ?? 20)));

  return <div className="adm-workspace">
    <aside className="adm-sidebar">
      <Link className="adm-brand" href="/admin"><span className="adm-brand-mark brand-icon" aria-hidden="true" /><span><strong className="brand-horizontal"><span className="sr-only">万事屋</span></strong><small>网站管理后台</small></span></Link>
      <span className="adm-nav-label">工作空间</span><nav aria-label="后台导航"><Link className={initialView === "overview" ? "adm-nav-active" : ""} href="/admin" aria-current={initialView === "overview" ? "page" : undefined}><BarChart3 size={18} />网站概览</Link><Link className={initialView === "feedback" ? "adm-nav-active" : ""} href="/admin/feedback" aria-current={initialView === "feedback" ? "page" : undefined}><MessageSquare size={18} />反馈管理{dashboard?.totals.pending ? <b>{number(dashboard.totals.pending)}</b> : null}</Link></nav>
      <div className="adm-sidebar-bottom"><div className="adm-auto-note"><ShieldCheck size={17} /><div><strong>信息自动更新</strong><p>截止日期与活动由系统自动判断，无需人工审核。</p></div></div><Link href={publicPageHref("/feedback")}><MessageSquare size={16} />查看反馈入口<ArrowUpRight size={14} /></Link><Link href={publicPageHref("/featured")}><ArrowLeft size={16} />返回网站<ArrowUpRight size={14} /></Link><button onClick={logout} disabled={loggingOut}><LogOut size={16} />{loggingOut ? "正在退出…" : "退出登录"}</button></div>
    </aside>
    <div className="adm-main">
      <header className="adm-topbar"><div><span className="adm-breadcrumb">管理后台</span><span>/</span><strong>{title}</strong></div><span className="adm-admin-identity"><ShieldCheck size={15} />管理员</span></header>
      <main className="adm-content">
        <div className="adm-page-heading"><div><span className="adm-eyebrow">{initialView === "overview" ? "OVERVIEW" : "FEEDBACK"}</span><h1>{title}</h1><p>{initialView === "overview" ? "了解真实访问，听见校园用户的声音。" : "每一条建议，都是让万事屋更好用的起点。"}</p></div><div className="adm-heading-actions">{initialView === "overview" && <div className="adm-range" aria-label="统计时间范围"><button aria-pressed={days === 7} onClick={() => { if (days !== 7) { prepareLoad(); setDays(7); } }}>最近 7 天</button><button aria-pressed={days === 30} onClick={() => { if (days !== 30) { prepareLoad(); setDays(30); } }}>最近 30 天</button></div>}<button className="adm-button adm-button-light" disabled={loading} onClick={refreshData}><RefreshCw className={loading ? "adm-spin" : ""} size={15} /><span>刷新</span></button></div></div>
        {loadError && <div className="adm-alert adm-load-alert" role="alert"><span>{loadError}</span><button onClick={refreshData}>重新加载</button></div>}
        {loading && <div className="adm-loading" role="status"><LoaderCircle className="adm-spin" size={17} />正在加载{initialView === "overview" ? "访问统计" : "反馈"}…</div>}
        {initialView === "overview" && dashboard && <>
          <div className="adm-metrics">
            {[{ label: "今日浏览量", value: dashboard.today.pageviews, note: "本站页面浏览次数 · PV", icon: Eye }, { label: "今日访客", value: dashboard.today.visitors, note: "当日去重访客 · UV", icon: Users }, { label: "收到反馈", value: dashboard.totals.feedback, note: "累计收到的用户建议", icon: MessageSquare }, { label: "待跟进反馈", value: dashboard.totals.pending, note: "待处理与处理中的建议", icon: Clock3 }].map(({ label, value, note, icon: Icon }) => <section className="adm-metric" key={label}><div><span>{label}</span><Icon size={17} /></div><strong>{number(value)}</strong><p>{note}</p></section>)}
          </div>
          <div className="adm-overview-grid"><TrendChart data={dashboard} days={days} /><section className="adm-card adm-top-pages"><div className="adm-card-heading"><div><h2>热门页面</h2><p>最近 {days} 天 · 按本站浏览量排序</p></div><ArrowUpRight size={19} /></div>{dashboard.pages.length ? <ol>{dashboard.pages.map((item, index) => <li key={item.path}><span className="adm-page-index">{String(index + 1).padStart(2, "0")}</span><div><strong>{pageNames[item.path] ?? item.path}</strong><span>{item.path}</span><i style={{ width: `${Math.max(2, item.pageviews / Math.max(1, dashboard.pages[0].pageviews) * 100)}%` }} /></div><b>{number(item.pageviews)}</b></li>)}</ol> : <EmptyState title="还没有访问记录" description="有人访问网站后，这里会出现热门页面。" icon="chart" />}<div className="adm-card-footer">官网通知的原站阅读量不计入本站统计</div></section></div>
          <section className="adm-card adm-recent"><div className="adm-card-heading"><div><h2>最近反馈</h2><p>来自用户的建议和问题</p></div><Link className="adm-text-button" href="/admin/feedback">管理全部<ArrowRight size={15} /></Link></div>{recentFailed ? <p className="adm-section-error">最近反馈暂时未能加载，请刷新重试。</p> : recent.length ? <div className="adm-recent-list">{recent.map((item) => <Link href="/admin/feedback" key={item.id}><span className="adm-feedback-avatar"><MessageSquare size={17} /></span><div><p>{item.message}</p><span>{dateTime(item.createdAt)}<i />{item.email ? "已留联系方式" : "匿名反馈"}</span></div><StatusBadge status={item.status} /><ArrowUpRight size={16} /></Link>)}</div> : <EmptyState title="暂时没有反馈" description="用户通过网站反馈入口提交后，会显示在这里。" />}</section>
          <div className="adm-stats-note"><ShieldCheck size={14} /><p>统计从{dashboard.startedAt ? ` ${new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai" }).format(new Date(dashboard.startedAt))} ` : "启用后"}开始，不补造历史数据。访客按日去重，仅用于了解网站使用情况。</p></div>
        </>}
        {initialView === "feedback" && <>
          <div className="adm-filter-row"><div className="adm-filter-tabs" aria-label="反馈状态筛选">{filters.map((item) => <button key={item.value} disabled={saving} aria-pressed={filter === item.value} onClick={() => { if (filter !== item.value) { prepareLoad(); setFilter(item.value); setPage(1); selectFeedback(null); } }}>{item.label}</button>)}</div><span>{feedbackPage ? `共 ${number(feedbackPage.total)} 条` : ""}</span></div>
          <div className={`adm-feedback-layout${selected ? " adm-has-selection" : ""}`}>
            <section className="adm-card adm-feedback-inbox" aria-label="反馈列表">{feedbackPage?.items.length ? <><div className="adm-inbox-heading"><h2>用户反馈</h2><span>最新提交优先</span></div><div className="adm-inbox-list">{feedbackPage.items.map((item) => <button className={selected?.id === item.id ? "adm-feedback-selected" : ""} key={item.id} disabled={saving || loading} onClick={() => selectFeedback(item)} aria-pressed={selected?.id === item.id}><div><StatusBadge status={item.status} /><time dateTime={item.createdAt}>{dateTime(item.createdAt)}</time></div><p>{item.message}</p><span>{item.email ?? "未留邮箱"}</span></button>)}</div><div className="adm-pagination"><span>第 {page} / {totalPages} 页</span><div><button aria-label="上一页反馈" disabled={page <= 1 || loading || saving} onClick={() => { prepareLoad(); setPage((value) => value - 1); }}><ChevronLeft size={17} /></button><button aria-label="下一页反馈" disabled={page >= totalPages || loading || saving} onClick={() => { prepareLoad(); setPage((value) => value + 1); }}><ChevronRight size={17} /></button></div></div></> : !loading && !loadError ? <EmptyState title={filter === "all" ? "还没有收到反馈" : "这个状态下暂无反馈"} description={filter === "all" ? "用户提交建议后，就可以在这里查看与跟进。" : "可以切换其他状态查看。"} /> : null}</section>
            <section className="adm-card adm-feedback-detail" aria-label="反馈详情">{selected ? <><div className="adm-detail-heading"><div><span className="adm-eyebrow">FEEDBACK DETAIL</span><h2>反馈详情</h2></div><StatusBadge status={selected.status} /></div><dl className="adm-detail-meta"><div><dt>提交时间</dt><dd>{dateTime(selected.createdAt)}</dd></div><div><dt>联系邮箱</dt><dd>{selected.email ?? "未提供"}</dd></div><div><dt>来源页面</dt><dd>{selected.pagePath ?? "未记录"}</dd></div></dl><div className="adm-feedback-message"><h3>用户说</h3><p>{selected.message}</p></div><form className="adm-processing-form" onSubmit={saveFeedback}><h3>处理记录</h3><label htmlFor="adm-feedback-status">处理状态</label><select id="adm-feedback-status" value={editStatus} disabled={saving} onChange={(event) => setEditStatus(event.target.value as FeedbackStatus)}>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><label htmlFor="adm-feedback-note">内部备注<span>仅后台可见</span></label><textarea id="adm-feedback-note" maxLength={2000} rows={4} value={editNote} disabled={saving} onChange={(event) => setEditNote(event.target.value)} placeholder="记录排查结果、后续安排或处理说明…" /><span className="adm-note-count">{editNote.length} / 2000</span>{saveError && <p className="adm-alert" role="alert">{saveError}</p>}{saveMessage && <p className="adm-save-success" role="status"><Check size={15} />{saveMessage}</p>}<div className="adm-save-row"><span>保存处理记录不会发送邮件</span><button className="adm-button adm-button-primary" type="submit" disabled={saving || (editStatus === selected.status && editNote.trim() === selected.adminNote)}>{saving && <LoaderCircle className="adm-spin" size={15} />}{saving ? "正在保存…" : "保存处理结果"}</button></div></form></> : <EmptyState title="选择一条反馈" description="在左侧查看用户建议，并记录处理结果。" />}</section>
          </div>
        </>}
        <footer className="adm-footer"><span>万事屋 · 网站管理后台</span><span>{lastUpdated ? `数据更新于 ${dateTime(lastUpdated)}` : "真实数据 · 安全访问"}</span></footer>
      </main>
    </div>
  </div>;
}
