export const categories = ["全部", "教务学习", "校园办事", "科研竞赛", "生活服务", "就业实习"] as const;
export const audiences = ["all", "undergraduate", "graduate"] as const;
export const campuses = ["all", "wangjiang", "jiangan", "huaxi"] as const;
export type Category = Exclude<(typeof categories)[number], "全部">;
export type Audience = (typeof audiences)[number];
export type Campus = (typeof campuses)[number];
export type DeadlineStatus = "pending" | "confirmed" | "rejected" | null;

export interface Site { id:string; name:string; alias?:string[]; url:string; description:string; capabilities:string[]; category:Category; keywords:string[]; audience:Audience[]; campus:Campus[]; isHot:boolean; verifiedAt:string; verificationStatus?:"verified"|"needs-manual"; }
export type ContentKind = "notice" | "event";
export interface Post { id:string; title:string; url:string; source:string; sourceId:string; category:Category; audience:Audience[]; campus:Campus[]; publishedAt:string; summary?:string; sourceViewCount?:number; sourceViewCountUpdatedAt?:string; clickCount7d:number; isHot:boolean; status:"published"|"hidden"; fingerprint:string; firstSeenAt:string; updatedAt:string; deadlineAt?:string; deadlineStatus?:DeadlineStatus; deadlineText?:string; deadlineConfidence?:number; manualOverrides?:string[]; contentKind:ContentKind; topics:string[]; eventStartAt?:string; eventEndAt?:string; eventLocation?:string; eventOrganizer?:string; }
export interface Source { id:string; name:string; listUrl:string; parser:string; defaultCategory:Category; defaultAudience:Audience[]; enabled:boolean; accessStatus?:"active"|"restricted"|"pending"; accessNote?:string; lastSuccessAt?:string; consecutiveFailures:number; }
export interface RawPost { title:string; url:string; publishedAt:string; summary?:string; bodyText?:string; }
export interface Post { publishedPrecision?: "date" | "datetime"; }
export interface PublicSource { id: string; name: string; lastSuccessAt: string | null; consecutiveFailures: number }
export type PublicFeedSource = "supabase" | "cache" | "unavailable";
export interface PublicFeed {
  posts: Post[];
  sources: PublicSource[];
  lastUpdatedAt: string;
  source: PublicFeedSource;
  rankingAvailable: boolean;
  nowIso: string;
  fixedClock?: boolean;
  snapshotUnavailable?: boolean;
}
