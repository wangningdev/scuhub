import type { PublicSource } from "@/types";

export function sourceUpdateLabel(source: PublicSource | undefined, now: number) {
  const lastSuccess = source?.lastSuccessAt ? Date.parse(source.lastSuccessAt) : NaN;
  if ((source?.consecutiveFailures ?? 0) >= 3 || (Number.isFinite(lastSuccess) && now - lastSuccess > 30 * 60_000)) return "更新暂时延迟";
  if (!Number.isFinite(lastSuccess) || lastSuccess > now) return "等待同步";
  return "自动更新中";
}
