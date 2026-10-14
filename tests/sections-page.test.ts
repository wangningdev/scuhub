import { afterEach, expect, test, vi } from "vitest";

const getPublicPosts = vi.hoisted(() => vi.fn().mockResolvedValue({ posts: [], sources: [], lastUpdatedAt: "", source: "cache", rankingAvailable: false, nowIso: "2026-10-14T10:00:00+08:00" }));
vi.mock("@/lib/posts", () => ({ getPublicPosts }));
vi.mock("@/components/campus-workspace", () => ({ CampusWorkspace: () => null }));

afterEach(() => vi.clearAllMocks());

const categoryCases: [string | string[] | undefined, string | undefined][] = [
  [undefined, undefined],
  ["%", undefined],
  [["生活服务", "教务学习"], undefined],
  ["生活服务", "生活服务"],
  ["%E7%94%9F%E6%B4%BB%E6%9C%8D%E5%8A%A1", undefined],
];

test.each(categoryCases)("sections safely handles category %j without decoding it twice", async (category, expected) => {
  const { default: SectionsPage } = await import("@/app/sections/page");
  const page = await SectionsPage({ params: Promise.resolve({}), searchParams: Promise.resolve({ category }) });
  expect(page.props.initialCategory).toBe(expected);
  expect(page.props.view).toBe("sections");
  expect(getPublicPosts).toHaveBeenCalledWith({ preferCache: true });
});
