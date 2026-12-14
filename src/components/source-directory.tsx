"use client";

import { ChevronDown, ExternalLink } from "lucide-react";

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
            共 {sources.length} 个官网入口，含通知栏目与便民服务。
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
            {expanded ? "收起其余入口" : `展开其余 ${remainingCount} 个入口`}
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
