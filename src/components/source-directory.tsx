"use client";

import Link from "next/link";
import { ChevronDown, ChevronRight, ExternalLink } from "lucide-react";

export interface StudentSourceLinkItem {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly description: string;
}

export type RestrictedSourceStatus = "pending" | "restricted";

export function restrictedSourceHint(status: RestrictedSourceStatus) {
  return status === "pending" ? "官网可能要求访问验证" : "服务器直连受限";
}

export function FeaturedSourcesPanel({
  sources,
  totalCount,
  restrictedStatuses,
  allSourcesHref = "/sites",
  onOpenDirectory,
}: {
  sources: readonly StudentSourceLinkItem[];
  totalCount: number;
  restrictedStatuses: ReadonlyMap<string, RestrictedSourceStatus>;
  allSourcesHref?: string;
  onOpenDirectory: (event: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  if (!sources.length) return null;
  return (
    <section className="featured-sources" aria-label="常用官方来源">
      <header className="featured-sources-header">
        <div className="featured-sources-title">
          <h2>常用来源</h2>
          <small>按学生常用顺序 · 官网直达</small>
        </div>
        <Link
          className="featured-sources-more"
          href={allSourcesHref}
          onClick={onOpenDirectory}
        >
          全部 {totalCount} 个来源
          <ChevronRight size={14} aria-hidden="true" />
        </Link>
      </header>
      <ol className="featured-sources-grid">
        {sources.map((source) => {
          const accessStatus = restrictedStatuses.get(source.id);
          return (
            <li key={source.id}>
              <a
                className="featured-source-link"
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span className="featured-source-head">
                  <strong>{source.name}</strong>
                  <ExternalLink size={13} aria-hidden="true" />
                </span>
                <span className="featured-source-desc">{source.description}</span>
                {accessStatus && (
                  <span className="source-access-note">
                    {restrictedSourceHint(accessStatus)}
                  </span>
                )}
              </a>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function SourceDirectoryPanel({
  sources,
  restrictedStatuses,
  expanded,
  onToggleExpanded,
  defaultVisibleCount = 5,
}: {
  sources: readonly StudentSourceLinkItem[];
  restrictedStatuses: ReadonlyMap<string, RestrictedSourceStatus>;
  expanded: boolean;
  onToggleExpanded: () => void;
  defaultVisibleCount?: number;
}) {
  if (!sources.length) return null;
  const hasMore = sources.length > defaultVisibleCount;
  const visibleSources = expanded
    ? sources
    : sources.slice(0, defaultVisibleCount);
  const remainingCount = Math.max(0, sources.length - defaultVisibleCount);

  return (
    <section
      className="source-directory"
      id="source-directory"
      aria-label="官方来源目录"
    >
      <header className="source-directory-header">
        <div>
          <h2>官方来源目录</h2>
          <p>
            按学生常用顺序整理全部 {sources.length} 个公开通知来源，直达学校官网实用页面。
          </p>
        </div>
        {hasMore && (
          <button
            type="button"
            className="source-directory-toggle"
            aria-expanded={expanded}
            aria-controls="source-directory-list"
            onClick={onToggleExpanded}
          >
            {expanded ? "收起其余来源" : `展开其余 ${remainingCount} 个来源`}
            <ChevronDown
              size={15}
              className={expanded ? "rotated" : undefined}
              aria-hidden="true"
            />
          </button>
        )}
      </header>
      <ol id="source-directory-list" className="source-directory-list">
        {visibleSources.map((source) => {
          const accessStatus = restrictedStatuses.get(source.id);
          return (
            <li key={source.id}>
              <a
                className="source-directory-item"
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <div className="source-directory-copy">
                  <div className="source-directory-name-row">
                    <strong>{source.name}</strong>
                    {accessStatus && (
                      <span className="source-access-note">
                        {restrictedSourceHint(accessStatus)}
                      </span>
                    )}
                  </div>
                  <p>{source.description}</p>
                </div>
                <span className="source-directory-action">
                  官网直达
                  <ExternalLink size={14} aria-hidden="true" />
                </span>
              </a>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
