"use client";

import { useDialogFocus } from "./use-dialog-focus";
import {
  Bell,
  BellRing,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Circle,
  ExternalLink,
  Eye,
  MapPin,
  Star,
  X,
} from "lucide-react";
import type { Category, Post } from "@/types";
import {
  formatAudienceLabel,
  formatEventSchedule,
  formatPublishedDisplay,
  getDeadlineUrgency,
} from "@/lib/schedule";

const sectionLabels: Record<Category, string> = {
  教务学习: "教务学习",
  校园办事: "奖助办事",
  科研竞赛: "科研竞赛",
  生活服务: "校园生活",
  就业实习: "就业发展",
};

export function PostDetailDrawer({
  post,
  returnTarget,
  nowMs,
  isFavorite,
  isRead,
  isReminded,
  onToggleFavorite,
  onToggleRead,
  onToggleReminder,
  onOpenExternal,
  onClose,
}: {
  post: Post | null;
  returnTarget: React.RefObject<HTMLElement | null>;
  nowMs: number;
  isFavorite: boolean;
  isRead: boolean;
  isReminded: boolean;
  onToggleFavorite: (id: string) => void;
  onToggleRead: (id: string) => void;
  onToggleReminder: (id: string) => void;
  onOpenExternal: (post: Post) => void;
  onClose: () => void;
}) {
  const sheetRef = useDialogFocus<HTMLElement>(Boolean(post), onClose, returnTarget);

  if (!post) return null;

  const urgency = getDeadlineUrgency(post, nowMs);
  const canRemind = Boolean(urgency && urgency.tier !== "expired");
  const isSourceTruncated = /(?:\.\.\.|…)$/.test(post.title.trim());

  return (
    <div
      className="v2-detail-layer"
      role="dialog"
      aria-modal="true"
      aria-labelledby="v2-detail-title"
    >
      <button
        type="button"
        className="v2-detail-backdrop"
        aria-hidden="true"
        tabIndex={-1}
        onClick={onClose}
      />
      <article ref={sheetRef} className="v2-detail-sheet">
        <header className="v2-detail-head">
          <div className="v2-detail-tags">
            {post.topics[0] && <span className="v2-topic-badge">{post.topics[0]}</span>}
            <span className="v2-section-chip">{sectionLabels[post.category]}</span>
            <span className="v2-audience-chip">{formatAudienceLabel(post.audience)}</span>
          </div>
          <button
            type="button"
            className="v2-icon-btn"
            aria-label="关闭通知详情"
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="v2-detail-body">
          <h2 id="v2-detail-title">{post.title}</h2>
          {isSourceTruncated && (
            <p className="v2-detail-truncation-note">
              该标题在官网列表页已被源站截断，请点击下方「查看原文」阅读完整标题与附件。
            </p>
          )}

          <div className="v2-detail-meta">
            <span>{post.source}</span>
            <span>发布：{formatPublishedDisplay(post, { includeYear: true })}</span>
            {post.sourceViewCount != null && post.sourceViewCount > 0 && (
              <span>
                <Eye size={13} aria-hidden="true" /> 官网浏览 {post.sourceViewCount.toLocaleString("zh-CN")} 次
              </span>
            )}
          </div>

          {urgency && (
            <div className={`v2-detail-callout deadline tier-${urgency.tier}`}>
              <div className="v2-detail-callout-main">
                <CalendarClock size={16} aria-hidden="true" />
                <div>
                  <strong>
                    {urgency.symbol} {urgency.label} · {urgency.analyzed.displayFull}
                  </strong>
                  {urgency.analyzed.needsVerification && (
                    <small>原文未写明具体时分，请以官网原文要求为准。</small>
                  )}
                </div>
              </div>
              {canRemind && (
                <button
                  type="button"
                  className={`v2-reminder-pill${isReminded ? " active" : ""}`}
                  aria-pressed={isReminded}
                  onClick={() => onToggleReminder(post.id)}
                >
                  {isReminded ? <BellRing size={14} aria-hidden="true" /> : <Bell size={14} aria-hidden="true" />}
                  {isReminded ? "已设提醒" : "设本地提醒"}
                </button>
              )}
            </div>
          )}

          {post.contentKind === "event" && post.eventStartAt && (
            <div className="v2-detail-callout event">
              <div className="v2-detail-callout-main">
                <CalendarDays size={16} aria-hidden="true" />
                <div>
                  <strong>活动日程 · {formatEventSchedule(post, nowMs)}</strong>
                  {(post.eventLocation || post.eventOrganizer) && (
                    <small>
                      {post.eventLocation && (
                        <>
                          <MapPin size={12} aria-hidden="true" /> {post.eventLocation}
                        </>
                      )}
                      {post.eventLocation && post.eventOrganizer ? " · " : ""}
                      {post.eventOrganizer}
                    </small>
                  )}
                </div>
              </div>
            </div>
          )}

          {post.summary ? (
            <section className="v2-detail-summary" aria-label="公开摘要">
              <h3>内容摘要</h3>
              <p>{post.summary}</p>
            </section>
          ) : (
            <p className="v2-detail-no-summary">
              该条动态暂无正文摘要，请直接前往官网原文查看完整通知与附件。
            </p>
          )}

          {post.topics.length > 0 && (
            <div className="v2-detail-topic-row">
              {post.topics.map((topic) => (
                <span key={topic} className="v2-topic-tag">
                  #{topic}
                </span>
              ))}
            </div>
          )}
        </div>

        <footer className="v2-detail-actions">
          <div className="v2-detail-secondary-actions">
            <button
              type="button"
              className={`v2-action-chip${isFavorite ? " active" : ""}`}
              aria-pressed={isFavorite}
              onClick={() => onToggleFavorite(post.id)}
            >
              <Star size={15} fill={isFavorite ? "currentColor" : "none"} aria-hidden="true" />
              {isFavorite ? "已收藏" : "收藏"}
            </button>
            <button
              type="button"
              className={`v2-action-chip${isRead ? " active-muted" : ""}`}
              aria-pressed={isRead}
              onClick={() => onToggleRead(post.id)}
            >
              {isRead ? <CheckCircle2 size={15} aria-hidden="true" /> : <Circle size={15} aria-hidden="true" />}
              {isRead ? "标为未读" : "标为已读"}
            </button>
          </div>
          <a
            className="primary-button v2-detail-open-btn"
            href={post.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onOpenExternal(post)}
          >
            前往官网查看原文
            <ExternalLink size={15} aria-hidden="true" />
          </a>
        </footer>
      </article>
    </div>
  );
}
