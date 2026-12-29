import { afterEach, describe, expect, test, vi } from "vitest";
import { readFile, stat } from "node:fs/promises";
import { deadlineLabel, daysUntil, formatDeadline } from "@/lib/frontend";
import { posts as samplePosts } from "./fixtures/posts";
import {
  analyzeDeadline,
  buildShanghaiMonthGrid,
  evaluateSourceHealth,
  eventIntersectsShanghaiDate,
  filterPostsUnified,
  formatAudienceLabel,
  formatEventSchedule,
  formatPublishedDisplay,
  formatRelativeTimeSafe,
  getDeadlineUrgency,
  selectConfirmedDeadlines,
  selectWindowEvents,
  shanghaiDateKey,
} from "@/lib/schedule";
import type { Post } from "@/types";

vi.mock("server-only", () => ({}));
const createClient = vi.hoisted(() => vi.fn());
vi.mock("@supabase/supabase-js", () => ({ createClient }));
vi.mock("node:fs/promises", async (importOriginal) => ({
  ...await importOriginal<typeof import("node:fs/promises")>(),
  stat: vi.fn(),
  readFile: vi.fn(),
}));

const basePost: Post = {
  ...samplePosts[0],
  id: "base",
  title: "示例通知",
  sourceId: "jwc",
  source: "四川大学教务处",
  category: "教务学习",
  audience: ["undergraduate"],
  campus: ["all"],
  publishedAt: "2026-12-14T08:00:00+08:00",
  publishedPrecision: "datetime",
  contentKind: "notice",
  topics: [],
  deadlineAt: undefined,
  deadlineStatus: null,
  deadlineText: undefined,
  eventStartAt: undefined,
  eventEndAt: undefined,
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("Asia/Shanghai timezone, precision and clock skew rules", () => {
  test("computes Shanghai calendar dates from instant timestamps rather than slicing ISO prefixes", () => {
    expect(shanghaiDateKey("2026-12-14T16:30:00.000Z")).toBe("2026-12-15");
    expect(shanghaiDateKey("2026-12-31T16:00:00.000Z")).toBe("2027-01-01");
    expect(shanghaiDateKey("invalid")).toBe("");
  });

  test("publishedPrecision === 'date' always hides hours and minutes even when ISO carries non-zero time", () => {
    const withNonZeroUtc = {
      publishedAt: "2026-12-14T09:42:15+08:00",
      publishedPrecision: "date" as const,
    };
    expect(formatPublishedDisplay(withNonZeroUtc)).toBe("12/14");
    expect(formatPublishedDisplay(withNonZeroUtc, { includeYear: true })).toBe("2026/12/14");
    expect(formatPublishedDisplay(withNonZeroUtc, { compact: true })).toBe("12/14");

    const exactDatetime = {
      publishedAt: "2026-12-14T09:42:15+08:00",
      publishedPrecision: "datetime" as const,
    };
    expect(formatPublishedDisplay(exactDatetime)).toBe("12/14 09:42");
    expect(formatPublishedDisplay(exactDatetime, { compact: true })).toBe("09:42");
  });

  test("relative sync time clamps clock skew and never produces negative output", () => {
    const now = Date.parse("2026-12-15T01:24:00+08:00");
    // Server lastUpdatedAt is 35 seconds ahead of client/nowIso
    expect(formatRelativeTimeSafe("2026-12-15T01:24:35+08:00", now)).toBe("刚刚");
    expect(formatRelativeTimeSafe("2026-12-15T01:24:35+08:00", now)).not.toContain("-");
    expect(formatRelativeTimeSafe("2026-12-15T01:10:00+08:00", now)).toBe("14 分钟前");
  });
});

describe("Confirmed deadline rules and two-midnight disambiguation", () => {
  const now = Date.parse("2026-12-15T01:24:00+08:00");

  test("day-end 23:59:59 placeholder displays date only and never fabricates '全天截止'", () => {
    const analyzed = analyzeDeadline({
      title: "关于开展2025级辅修专业修读申请的通知",
      deadlineStatus: "confirmed",
      deadlineAt: "2026-12-16T15:59:59+00:00",
      deadlineText: "申请时间:2026年12月9日~2026年12月16日",
    });
    expect(analyzed).toMatchObject({
      calendarDateKey: "2026-12-16",
      precision: "date_only",
      displayDateTime: "12/16",
      displayWithSuffix: "12/16 截止",
      needsVerification: false,
    });
    expect(analyzed?.displayWithSuffix).not.toContain("全天");
    expect(analyzed?.displayFull).not.toContain("全天");
  });

  test("distinguishes 12月17日24:00 (belongs to Dec 17) vs 12月22日00:00 (belongs to Dec 22) vs ambiguous midnight", () => {
    const midnight24 = analyzeDeadline({
      title: "关于选派本科生参加访学项目的通知",
      deadlineStatus: "confirmed",
      deadlineAt: "2026-12-17T16:00:00+00:00", // 2026-12-18 00:00:00+08:00
      deadlineText: "校内报名时间:即日起至2026年12月17日24:00(学院审核截止日期为12月18日12:00)",
    });
    expect(midnight24).toMatchObject({
      calendarDateKey: "2026-12-17",
      precision: "midnight_24",
      displayDateTime: "12/17 24:00",
      displayWithSuffix: "12/17 24:00 截止",
      needsVerification: false,
    });

    const midnight00 = analyzeDeadline({
      title: "全国大学生水利创新设计大赛校赛",
      deadlineStatus: "confirmed",
      deadlineAt: "2026-12-21T16:00:00+00:00", // 2026-12-22 00:00:00+08:00
      deadlineText: "报名截止时间 2026/12/22 00:00:00",
    });
    expect(midnight00).toMatchObject({
      calendarDateKey: "2026-12-22",
      precision: "midnight_00",
      displayDateTime: "12/22 00:00",
      displayWithSuffix: "12/22 00:00 截止",
      needsVerification: false,
    });

    const ambiguous = analyzeDeadline({
      title: "某截止通知",
      deadlineStatus: "confirmed",
      deadlineAt: "2026-12-20T16:00:00+00:00", // 2026-12-21 00:00:00+08:00
      deadlineText: "请在截止前完成提交",
    });
    expect(ambiguous).toMatchObject({
      calendarDateKey: "2026-12-21",
      precision: "ambiguous_midnight",
      displayWithSuffix: "12/21 截止",
      needsVerification: true,
    });
    expect(ambiguous?.displayFull).toContain("核对原文");
    expect(ambiguous?.displayWithSuffix).not.toContain("全天");
  });

  test("strictly excludes deadlineAt === now and non-confirmed deadlines", () => {
    const exactNow: Post = {
      ...basePost,
      id: "exact-now",
      deadlineStatus: "confirmed",
      deadlineAt: "2026-12-15T01:24:00+08:00",
    };
    const pending: Post = {
      ...basePost,
      id: "pending",
      deadlineStatus: "pending",
      deadlineAt: "2026-12-16T18:00:00+08:00",
    };
    const valid: Post = {
      ...basePost,
      id: "valid",
      deadlineStatus: "confirmed",
      deadlineAt: "2026-12-16T18:00:00+08:00",
    };
    expect(selectConfirmedDeadlines([exactNow, pending, valid], now, 14).map((p) => p.id)).toEqual(["valid"]);
    expect(getDeadlineUrgency(exactNow, now)?.tier).toBe("expired");
    expect(getDeadlineUrgency(valid, now)).toMatchObject({ tier: "urgent", symbol: "▲", label: "明天截止" });
  });

  test("counts Shanghai days from the printed midnight and expires at the absolute instant", () => {
    const late = { ...basePost, deadlineStatus: "confirmed" as const, deadlineAt: "2026-12-17T16:00:00Z", deadlineText: "12月17日 24:00" };
    const early = { ...late, deadlineAt: "2026-12-21T16:00:00Z", deadlineText: "12月22日 00:00" };
    const evening = Date.parse("2026-12-17T21:00:00+08:00");
    expect(getDeadlineUrgency(late, now)).toMatchObject({ daysRemaining: 2, label: "还剩 2 天", tier: "soon" });
    expect(getDeadlineUrgency(late, evening)).toMatchObject({ daysRemaining: 0, label: "今天截止", tier: "urgent" });
    expect(daysUntil(late, now)).toBe(2);
    expect(deadlineLabel(late, evening)).toBe("今天截止");
    expect(formatDeadline(late, false)).toBe("12/17 24:00");
    expect(getDeadlineUrgency(early, Date.parse(early.deadlineAt) - 1)).toMatchObject({ label: "明天截止", analyzed: { calendarDateKey: "2026-12-22" } });
    for (const post of [late, early]) {
      const instant = Date.parse(post.deadlineAt);
      expect(selectConfirmedDeadlines([post], instant - 1)).toEqual([post]);
      expect(selectConfirmedDeadlines([post], instant)).toEqual([]);
      expect(getDeadlineUrgency(post, instant)?.tier).toBe("expired");
    }
  });

  test("14 inclusive natural dates end on Dec 28 even for the 24:00 notation", () => {
    const last = { ...basePost, id: "last", deadlineStatus: "confirmed" as const, deadlineAt: "2026-12-29T00:00:00+08:00", deadlineText: "12月28日24:00" };
    const following = { ...last, id: "next", deadlineText: "12月29日00:00" };
    const evening = { ...following, id: "pm", deadlineAt: "2026-12-29T18:00:00+08:00" };
    expect(selectConfirmedDeadlines([last, following, evening], now)).toEqual([last]);
    expect(selectConfirmedDeadlines([last, following, evening], now, 0)).toHaveLength(3);
  });
});

describe("Strict event separation and half-open [start, end) calendar intervals", () => {
  test("never counts topic-only '讲座活动' notices as calendar events and respects half-open midnight end", () => {
    const lectureNotice: Post = {
      ...basePost,
      id: "lecture-notice",
      contentKind: "notice",
      topics: ["讲座活动"],
      publishedAt: "2026-12-15T09:00:00+08:00",
    };
    const midnightEndEvent: Post = {
      ...basePost,
      id: "midnight-end",
      contentKind: "event",
      eventStartAt: "2026-12-15T14:00:00+08:00",
      eventEndAt: "2026-12-16T00:00:00+08:00",
    };
    const startOnlyEvent: Post = {
      ...basePost,
      id: "start-only",
      contentKind: "event",
      eventStartAt: "2026-12-18T19:00:00+08:00",
      eventEndAt: undefined,
    };

    expect(eventIntersectsShanghaiDate(lectureNotice, "2026-12-15")).toBe(false);
    expect(eventIntersectsShanghaiDate(midnightEndEvent, "2026-12-15")).toBe(true);
    // Ends strictly at 00:00:00+08:00 of Dec 16 -> half-open [start, end) does NOT spill into Dec 16
    expect(eventIntersectsShanghaiDate(midnightEndEvent, "2026-12-16")).toBe(false);
    expect(eventIntersectsShanghaiDate(startOnlyEvent, "2026-12-18")).toBe(true);
    expect(eventIntersectsShanghaiDate(startOnlyEvent, "2026-12-19")).toBe(false);

    // Start-only event displays only start time without inventing duration
    expect(formatEventSchedule(startOnlyEvent)).toBe("12/18 19:00");

    const now = Date.parse("2026-12-15T01:24:00+08:00");
    expect(selectWindowEvents([lectureNotice, midnightEndEvent, startOnlyEvent], now, 14).map((p) => p.id)).toEqual([
      "midnight-end",
      "start-only",
    ]);

    // Calendar grid does not pad unscheduled notices using publishedAt
    const grid = buildShanghaiMonthGrid(2026, 12, [lectureNotice, midnightEndEvent], now);
    const dec15 = grid.find((c) => c.dateKey === "2026-12-15")!;
    expect(dec15.deadlines).toHaveLength(0);
    expect(dec15.events.map((p) => p.id)).toEqual(["midnight-end"]);
  });
});

describe("Audience deduplication, unknown audience, and source health", () => {
  test("deduplicates by id, handles dual-audience and unknown audience accurately", () => {
    const now = Date.parse("2026-12-15T01:24:00+08:00");
    const dual: Post = { ...basePost, id: "dual", audience: ["undergraduate", "graduate"] };
    const ugOnly: Post = { ...basePost, id: "ug", audience: ["undergraduate"] };
    const gradOnly: Post = { ...basePost, id: "grad", audience: ["graduate"] };
    const unknownAud: Post = { ...basePost, id: "unknown", audience: [] };

    expect(formatAudienceLabel(unknownAud.audience)).toBe("未注明");
    expect(formatAudienceLabel(dual.audience)).toBe("本研通用");

    const list = [dual, dual, ugOnly, gradOnly, unknownAud];
    expect(filterPostsUnified(list, { audience: "all", nowMs: now }).map((p) => p.id).sort()).toEqual([
      "dual",
      "grad",
      "ug",
      "unknown",
    ]);
    expect(filterPostsUnified(list, { audience: "undergraduate", nowMs: now }).map((p) => p.id).sort()).toEqual([
      "dual",
      "ug",
    ]);
    expect(filterPostsUnified(list, { audience: "graduate", nowMs: now }).map((p) => p.id).sort()).toEqual([
      "dual",
      "grad",
    ]);
  });

  test("per-source health combines lastSuccessAt and consecutiveFailures", () => {
    const now = Date.parse("2026-12-15T01:24:00+08:00");
    expect(
      evaluateSourceHealth(
        { id: "gs", name: "研究生院", lastSuccessAt: "2026-12-11T02:31:00Z", consecutiveFailures: 0 },
        now,
      ).status,
    ).toBe("stale");
    expect(
      evaluateSourceHealth(
        { id: "career", name: "就业指导中心", lastSuccessAt: "2026-12-11T01:31:20Z", consecutiveFailures: 4 },
        now,
      ).status,
    ).toBe("error");
    expect(
      evaluateSourceHealth(
        { id: "jwc", name: "教务处", lastSuccessAt: "2026-12-14T17:23:43Z", consecutiveFailures: 0 },
        now,
      ).status,
    ).toBe("ok");
  });
});

describe("Read-only local snapshot loader", () => {
  const now = "2026-12-15T01:24:00+08:00";
  const data = JSON.stringify({ posts: [basePost], sources: [{ id: "jwc", name: "教务处" }], lastUpdatedAt: basePost.updatedAt, rankingAvailable: true, source: "supabase" });

  function mockFiles() {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://mock.invalid");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "mock");
    vi.stubEnv("PUBLIC_FEED_CACHE_PATH", "cache.json");
    vi.stubEnv("SCU24H_LOCAL_SNAPSHOT_FILE", "sample.json");
    vi.stubEnv("SCU24H_LOCAL_SNAPSHOT_NOW_ISO", now);
    vi.mocked(stat).mockResolvedValue({ isFile: () => true, size: 1024 } as Awaited<ReturnType<typeof stat>>);
    vi.mocked(readFile).mockResolvedValue(data);
  }

  test("loads the explicit local snapshot and enables the replay clock only with a valid override", async () => {
    mockFiles();
    const { getPublicPosts } = await import("@/lib/posts");
    const feed = await getPublicPosts();
    expect(feed).toMatchObject({ posts: [{ id: "base" }], rankingAvailable: true, fixedClock: true, nowIso: now });
    expect(feed.sources).toHaveLength(1);
    vi.stubEnv("SCU24H_LOCAL_SNAPSHOT_NOW_ISO", "invalid");
    expect((await getPublicPosts()).fixedClock).toBe(false);
    expect(createClient).not.toHaveBeenCalled();
  });

  test.each(["missing", "unreadable", "corrupt", "invalid shape"])("%s explicit snapshot never reads the cache or calls the remote", async (scenario) => {
    mockFiles();
    if (scenario === "missing") vi.mocked(stat).mockRejectedValueOnce(new Error("ENOENT"));
    if (scenario === "unreadable") vi.mocked(readFile).mockRejectedValueOnce(new Error("EACCES"));
    if (scenario === "corrupt") vi.mocked(readFile).mockResolvedValueOnce("{");
    if (scenario === "invalid shape") vi.mocked(readFile).mockResolvedValueOnce("{}");
    const { getPublicPosts } = await import("@/lib/posts");
    expect(await getPublicPosts({ preferCache: true })).toMatchObject({ posts: [], source: "unavailable", snapshotUnavailable: true });
    expect(createClient).not.toHaveBeenCalled();
    expect(vi.mocked(stat).mock.calls.filter(([path]) => path === "cache.json")).toHaveLength(0);
    expect(vi.mocked(readFile).mock.calls.filter(([path]) => path === "cache.json")).toHaveLength(0);
  });

  test.each([undefined, "  "])("snapshot path %s preserves remote to cache to unavailable behavior and live time", async (path) => {
    mockFiles();
    vi.stubEnv("SCU24H_LOCAL_SNAPSHOT_FILE", path);
    createClient.mockImplementation(() => { throw Error("offline"); });
    const { getPublicPosts } = await import("@/lib/posts");
    const cached = await getPublicPosts();
    expect(createClient).toHaveBeenCalledOnce();
    expect(readFile).toHaveBeenCalledWith("cache.json", "utf8");
    expect(cached.source).toBe("cache");
    expect(cached.fixedClock).toBeFalsy();
    expect(cached.nowIso).not.toEqual(now);
    vi.mocked(stat).mockRejectedValueOnce(new Error("ENOENT"));
    expect((await getPublicPosts()).source).toBe("unavailable");
  });
});
