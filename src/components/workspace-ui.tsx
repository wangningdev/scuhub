"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, type ReactNode } from "react";
import {
  BookOpen,
  Building2,
  FlaskConical,
  Coffee,
  BriefcaseBusiness,
  Search,
  X,
  Menu,
  ArrowUpRight,
  Star,
  Flag,
  ChevronRight,
  Bell,
  CalendarDays,
} from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import { currentSourceStatuses } from "@/data/sources";
import {
  categories,
  type Audience,
  type Campus,
  type Category,
  type Site,
  type Post,
  type PublicSource,
} from "@/types";
import { usePreferences } from "./preferences";
import { deadlineLabel, daysUntil, formatDate } from "@/lib/frontend";
const icons = {
  教务学习: BookOpen,
  校园办事: Building2,
  科研竞赛: FlaskConical,
  生活服务: Coffee,
  就业实习: BriefcaseBusiness,
};
export function AudienceControls() {
  const { prefs, setPrefs } = usePreferences();
  return (
    <div className="audience-controls">
      <label>
        <span className="sr-only">培养层次</span>
        <select
          value={prefs.audience}
          onChange={(e) =>
            setPrefs((p) => ({ ...p, audience: e.target.value as Audience }))
          }
        >
          <option value="all">全部同学</option>
          <option value="undergraduate">本科生</option>
          <option value="graduate">研究生</option>
        </select>
      </label>
      <label>
        <span className="sr-only">选择校区</span>
        <select
          value={prefs.campus}
          onChange={(e) =>
            setPrefs((p) => ({ ...p, campus: e.target.value as Campus }))
          }
        >
          <option value="all">全部校区</option>
          <option value="wangjiang">望江校区</option>
          <option value="jiangan">江安校区</option>
          <option value="huaxi">华西校区</option>
        </select>
      </label>
    </div>
  );
}
export function Header() {
  const path = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const nav = (
    <>
      {[
        ["/", "首页"],
        ["/sites", "校园导航"],
        ["/news", "校园通知"],
      ].map(([href, label]) => (
        <Link
          key={href}
          href={href}
          aria-current={path === href ? "page" : undefined}
          onClick={() => dialog.current?.close()}
        >
          {label}
        </Link>
      ))}
    </>
  );
  return (
    <header className="app-header">
      <div className="workspace header-inner">
        <Link href="/" className="wordmark">
          <span className="logo-mark">万</span>
          <span>
            万事屋
          </span>
          <span className="brand-caption">个人信息小站</span>
        </Link>
        <nav className="desktop-nav" aria-label="主导航">
          {nav}
        </nav>
        <div className="desktop-controls">
          <AudienceControls />
        </div>
        <button
          className="icon-button mobile-menu"
          aria-label="打开导航菜单"
          onClick={() => dialog.current?.showModal()}
        >
          <Menu size={21} />
        </button>
      </div>
      <dialog
        ref={dialog}
        className="mobile-dialog"
        aria-label="校园导航菜单"
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <div className="dialog-heading">
          <b>万事屋</b>
          <button
            className="icon-button"
            aria-label="关闭导航菜单"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        </div>
        <nav aria-label="手机导航">{nav}</nav>
        <AudienceControls />
      </dialog>
    </header>
  );
}
export function Footer() {
  const icpNumber = process.env.NEXT_PUBLIC_ICP_FILING_NUMBER?.trim();
  const policeNumber = process.env.NEXT_PUBLIC_POLICE_FILING_NUMBER?.trim();
  const policeCode = process.env.NEXT_PUBLIC_POLICE_FILING_CODE?.trim();
  return (
    <footer className="workspace footer">
      <span>
        万事屋 <span className="muted">· 个人信息小站</span>
      </span>
      <span className="footer-details">
        <span>办理事项以原网站内容为准 · 偏好仅保存在本机</span>
        {icpNumber && <a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">{icpNumber}</a>}
        {policeNumber && policeCode && <a href={`https://beian.mps.gov.cn/#/query/webSearch?code=${encodeURIComponent(policeCode)}`} target="_blank" rel="noopener noreferrer">{policeNumber}</a>}
      </span>
    </footer>
  );
}
export function SearchBox({
  value,
  onChange,
  placeholder = "搜索校园系统、通知或关键词",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="search-box">
      <Search size={21} />
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => {
          if (value.trim()) trackEvent("search_used");
        }}
      />
      {value ? (
        <button
          className="icon-button"
          aria-label="清除搜索"
          onClick={() => onChange("")}
        >
          <X size={18} />
        </button>
      ) : (
        <span className="search-hint">快速找到你需要的</span>
      )}
    </div>
  );
}
export function CategoryFilter({
  value,
  onChange,
  locked = false,
}: {
  value: string;
  onChange: (v: Category | "全部") => void;
  locked?: boolean;
}) {
  return (
    <div className="category-tabs" aria-label="分类筛选">
      {categories.map((c) =>
        locked ? (
          <Link
            key={c}
            className={value === c ? "selected" : ""}
            href={c === "全部" ? "/news" : `/category/${encodeURIComponent(c)}`}
          >
            {c}
          </Link>
        ) : (
          <button
            key={c}
            aria-pressed={value === c}
            className={value === c ? "selected" : ""}
            onClick={() => onChange(c)}
          >
            {c}
          </button>
        ),
      )}
    </div>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty-state">
      <Search size={23} />
      <p>{children}</p>
    </div>
  );
}
export function PanelTitle({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children?: ReactNode;
}) {
  return (
    <div className="panel-title">
      <h2>
        {title}
        {count !== undefined && <span className="count">{count}</span>}
      </h2>
      {children}
    </div>
  );
}
export function SiteTile({
  site,
  compact = false,
  onReport,
}: {
  site: Site;
  compact?: boolean;
  onReport: (site: Site) => void;
}) {
  const { prefs, setPrefs } = usePreferences();
  const favorite = prefs.favoriteSiteIds.includes(site.id);
  const Icon = icons[site.category];
  return (
    <article className={compact ? "site-tile compact" : "site-tile"}>
      <a
        className="site-main"
        href={site.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => trackEvent("site_click", { siteId: site.id })}
      >
        <span className={`site-icon tone-${categories.indexOf(site.category)}`}>
          <Icon size={compact ? 21 : 22} />
        </span>
        <span className="site-copy">
          <strong>{site.name}</strong>
          {!compact && (
            <>
              <span>{site.description}</span>
              <small>{new URL(site.url).hostname}</small>
            </>
          )}
        </span>
        {!compact && <ArrowUpRight className="muted" size={16} />}
      </a>
      <div className="site-actions">
        <button
          aria-label={`${favorite ? "取消收藏" : "收藏"}${site.name}`}
          aria-pressed={favorite}
          className={`icon-button ${favorite ? "favorited" : ""}`}
          onClick={() =>
            setPrefs((p) => ({
              ...p,
              favoriteSiteIds: favorite
                ? p.favoriteSiteIds.filter((id) => id !== site.id)
                : [...p.favoriteSiteIds, site.id],
            }))
          }
        >
          <Star size={15} fill={favorite ? "currentColor" : "none"} />
        </button>
        <button
          className="icon-button report-action"
          aria-label={`反馈${site.name}链接问题`}
          onClick={() => onReport(site)}
        >
          <Flag size={14} />
        </button>
      </div>
    </article>
  );
}
export function PostRow({ post, now }: { post: Post; now: number }) {
  return (
    <article className="post-row">
      <div className="post-content">
        <a href={post.url} target="_blank" rel="noopener noreferrer">
          <h3>
            {post.title}
            <ArrowUpRight size={14} />
          </h3>
        </a>
        <div className="post-meta">
          <span className="category-tag">{post.category}</span>
          <span>{post.source}</span>
          {post.deadlineStatus === "confirmed" && post.deadlineAt && (
            <span
              className={
                Date.parse(post.deadlineAt) < now ? "muted" : "deadline-inline"
              }
            >
              {Date.parse(post.deadlineAt) < now
                ? "已截止"
                : `${formatDate(post.deadlineAt)} 截止`}
            </span>
          )}
        </div>
      </div>
      <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
    </article>
  );
}
export function DeadlineList({ posts, now }: { posts: Post[]; now: number }) {
  const { prefs, setPrefs } = usePreferences();
  const unread = posts.filter(
    (p) =>
      Date.parse(p.deadlineAt!) <= now + 7 * 86400000 &&
      !prefs.dismissedDeadlineIds.includes(p.id) &&
      (prefs.followedCategories.length === 0 ||
        prefs.followedCategories.includes(p.category)),
  );
  return (
    <>
      <PanelTitle title="近期截止" count={posts.length}>
        <CalendarDays size={18} />
      </PanelTitle>
      <p className="panel-note">未来 30 天 · 已核对截止日期</p>
      {posts.length ? (
        posts.map((p) => (
          <article className="deadline-row" key={p.id}>
            <div
              className={`date-block ${daysUntil(p.deadlineAt!, now) <= 3 ? "urgent" : ""}`}
            >
              <strong>
                {new Intl.DateTimeFormat("en", {
                  timeZone: "Asia/Shanghai",
                  day: "2-digit",
                }).format(new Date(p.deadlineAt!))}
              </strong>
              <span>
                {new Intl.DateTimeFormat("zh-CN", {
                  timeZone: "Asia/Shanghai",
                  month: "numeric",
                }).format(new Date(p.deadlineAt!))}
              </span>
            </div>
            <div>
              <span className="deadline-label">
                {deadlineLabel(p.deadlineAt!, now)}
              </span>
              <a href={p.url} target="_blank" rel="noopener noreferrer">
                <h3>{p.title}</h3>
              </a>
              <small>{p.source}</small>
            </div>
          </article>
        ))
      ) : (
        <Empty>近期暂无已确认的截止事项</Empty>
      )}
      <details className="reminders">
        <summary>
          <Bell size={16} />
          我的提醒 <span className="count">{unread.length}</span>
          <ChevronRight size={15} />
        </summary>
        {unread.length ? (
          <>
            <button
              className="text-button"
              onClick={() =>
                setPrefs((p) => ({
                  ...p,
                  dismissedDeadlineIds: [
                    ...new Set([
                      ...p.dismissedDeadlineIds,
                      ...unread.map((x) => x.id),
                    ]),
                  ],
                }))
              }
            >
              全部已读
            </button>
            {unread.map((p) => (
              <div className="reminder-item" key={p.id}>
                <span>{p.title}</span>
                <button
                  className="icon-button"
                  aria-label={`忽略${p.title}`}
                  onClick={() =>
                    setPrefs((v) => ({
                      ...v,
                      dismissedDeadlineIds: [...v.dismissedDeadlineIds, p.id],
                    }))
                  }
                >
                  <X size={16} />
                </button>
              </div>
            ))}
          </>
        ) : (
          <p className="panel-note">
            暂无未读提醒。关注的事项进入 7 天内会在这里出现。
          </p>
        )}
      </details>
    </>
  );
}
export function SourceNote({sources,now}: {sources?: PublicSource[];now:number}) {
  const current = currentSourceStatuses(sources ?? []);
  if (!current.length) return null;
  return <div className="panel-note" aria-label="公开来源采集状态">{current.map(s => {
    const delayed = s.consecutiveFailures >= 3 || (!!s.lastSuccessAt && now-Date.parse(s.lastSuccessAt)>1800000);
    return <p key={s.id}>{s.name} · {!s.lastSuccessAt ? "尚未成功检查" : `最近检查 ${formatDate(s.lastSuccessAt,true)}`}{delayed ? " · 更新可能延迟" : ""}</p>;
  })}</div>;
}
export function DataNote({
  source,
  lastUpdatedAt,
}: {
  source?: string;
  lastUpdatedAt: string;
}) {
  return (
    <span className="data-note">
      <span className="status-dot" />
      {source === "unavailable" ? `信息服务暂不可用${lastUpdatedAt ? ` · 历史数据截至 ${formatDate(lastUpdatedAt,true)}` : "，请稍后重试"}` :
        source === "cache" ? `信息源连接延迟 · ${lastUpdatedAt ? `缓存截至 ${formatDate(lastUpdatedAt,true)}` : "最近一次缓存中暂无已发布通知"}` :
        !lastUpdatedAt ? "暂无已发布通知" :
        `${source === "fallback" ? "人工整理" : "通知内容更新"} · ${formatDate(lastUpdatedAt, true)}`}
    </span>
  );
}
