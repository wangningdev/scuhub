import { describe, it, expect } from "vitest";
import {
  parsePreferences,
  searchPosts,
  isTodayPost,
  daysUntil,
  deadlineLabel,
  upcomingPosts,
  exactSiteMatches,
  formatDate,
  formatDeadline,
} from "@/lib/frontend";
import { posts } from "./fixtures/posts";
import { sites } from "@/data/sites";
describe("frontend state and filtering", () => {
  it("keeps calendar-day counts and the precision actually present in the official deadline", () => {
    expect(deadlineLabel("2026-10-29T18:00:00+08:00", Date.parse("2026-10-15T23:45:00+08:00"))).toBe("还剩 14 天");
    expect(formatDeadline({ deadlineAt: "2026-10-18T23:59:59+08:00", deadlineText: "学生须于10月18日前提交申请" }, false)).toBe("10/18");
    expect(formatDeadline({ deadlineAt: "2026-10-29T18:00:00+08:00", deadlineText: "10月29日18：00前报送作品" }, false)).toBe("10/29 18:00");
  });
  it("marks a passed cutoff as expired even on the same Shanghai calendar date", () => {
    expect(deadlineLabel("2026-10-15T12:00:00+08:00", Date.parse("2026-10-15T13:00:00+08:00"))).toBe("已截止");
    expect(deadlineLabel("2026-10-15T18:00:00+08:00", Date.parse("2026-10-15T13:00:00+08:00"))).toBe("今天截止");
  });
  it("keeps empty and invalid dates safe while preserving Shanghai date formatting", () => {
    expect(formatDate("")).toBe("时间待更新");
    expect(formatDate("invalid", true)).toBe("时间待更新");
    expect(formatDate(Number.NaN)).toBe("时间待更新");
    expect(formatDate("2026-09-07T16:00:00.000Z")).toBe("09/08");
  });
  it("retains existing favorites and sanitizes damaged preferences", () => {
    expect(parsePreferences("{broken").favoriteSiteIds).toEqual([]);
    expect(
      parsePreferences(
        JSON.stringify({
          favoriteSiteIds: ["library", false, "library", "gs"],
          audience: "invalid",
          campus: null,
        }),
      ),
    ).toMatchObject({
      favoriteSiteIds: ["library", "gs"],
      audience: "all",
      campus: "all",
    });
  });
  it("migrates an existing audience into completed onboarding", () => {
    expect(parsePreferences(JSON.stringify({ audience: "graduate", favoriteSiteIds: ["library"] }))).toMatchObject({ audience: "graduate", onboardingComplete: true, favoriteSiteIds: ["library"] });
  });
  it("opens only one normalized exact site name or alias", () => {
    expect(exactSiteMatches(sites, "  图书馆官网 ").map((site) => site.id)).toEqual(["library"]);
    expect(exactSiteMatches(sites, "招聘")).toEqual([]);
  });
  it("finds old notices without the 24-hour constraint", () => {
    const result = searchPosts(posts, "回执");
    expect(result.length).toBeGreaterThan(0);
    expect(
      isTodayPost(result[0], Date.parse("2026-09-07T10:00:00+08:00")),
    ).toBe(false);
  });
  it("handles 24 hour and future boundaries", () => {
    const p = { ...posts[0], publishedAt: "2026-09-06T12:00:00+08:00" };
    expect(isTodayPost(p, Date.parse("2026-09-07T12:00:00+08:00"))).toBe(true);
    expect(isTodayPost(p, Date.parse("2026-09-07T12:00:01+08:00"))).toBe(false);
    expect(isTodayPost(p, Date.parse("2026-09-06T11:59:59+08:00"))).toBe(false);
  });
  it("uses Shanghai calendar dates for today and tomorrow", () => {
    expect(
      daysUntil(
        "2026-09-07T23:59:00+08:00",
        Date.parse("2026-09-07T00:01:00+08:00"),
      ),
    ).toBe(0);
    expect(
      daysUntil(
        "2026-09-08T00:01:00+08:00",
        Date.parse("2026-09-07T23:59:00+08:00"),
      ),
    ).toBe(1);
  });
  it("excludes expired and unconfirmed deadlines without changing source records", () => {
    const original = JSON.stringify(posts);
    expect(upcomingPosts(posts, Date.parse("2026-10-01")).length).toBe(0);
    expect(
      upcomingPosts(
        posts.map((p) => ({ ...p, deadlineStatus: "pending" })),
        Date.parse("2026-09-07"),
      ).length,
    ).toBe(0);
    expect(JSON.stringify(posts)).toBe(original);
  });
});
