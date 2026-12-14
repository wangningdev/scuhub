import { expect, test } from "vitest";
import { sites } from "@/data/sites";
import { sources } from "@/data/sources";
import { searchSites } from "@/lib/frontend";
import { compareStudentSources, studentSourceLinks } from "@/lib/source-priority";

const expectedIds = [
  "jwc", "gs", "xgb", "career", "ygb", "competition", "tuanwei", "library-feed", "campus-events",
  "finance", "health", "mental-health", "press", "kyy", "security", "archives", "logistics",
];

test("student shortcuts and source ordering share the complete curated priority", () => {
  expect(studentSourceLinks.map(({ id }) => id)).toEqual(expectedIds);
  expect(sources.map(({ id }) => id).sort(compareStudentSources)).toEqual(expectedIds);
  expect(["unknown-z", "xgb", "unknown-a", "jwc"].sort(compareStudentSources)).toEqual([
    "jwc", "xgb", "unknown-z", "unknown-a",
  ]);
});

test("student shortcuts use public HTTPS pages and existing site IDs point to the updated services", () => {
  const linkUrls = new Map<string, string>(studentSourceLinks.map(({ id, url }) => [id, url]));
  for (const { url, name, description } of studentSourceLinks) {
    const page = new URL(url);
    expect(page.protocol).toBe("https:");
    expect(page.hostname).toMatch(/\.scu\.edu\.cn$/);
    expect(page.pathname).not.toMatch(/\/prod-api\/|\/more-datas\b/);
    expect(name).not.toBe("");
    expect(description).not.toBe("");
  }
  for (const [siteId, sourceId] of [
    ["cwc", "finance"], ["bwc", "security"], ["mental-health", "mental-health"],
  ]) {
    expect(sites.find(({ id }) => id === siteId)?.url).toBe(linkUrls.get(sourceId));
  }
  expect(sites.find(({ id }) => id === "job-calendar")?.url).toBe("https://jy.scu.edu.cn/index/index/employ.html");
  expect(linkUrls.get("jwc")).toBe("https://jwc.scu.edu.cn/tzgg.htm");
  expect(linkUrls.get("gs")).toBe("https://gs.scu.edu.cn/");
  expect(sites.find(site => site.id === "gs-training")?.url).toBe("https://gs.scu.edu.cn/pygz.htm");
  expect(sites.find(site => site.id === "career")?.url).toBe("https://jy.scu.edu.cn/index/index/jobfair.html?type=1");
  expect(sites.find(site => site.id === "pe")?.url).toBe("https://pe.scu.edu.cn/");
  expect(linkUrls.get("career")).toBe("https://jy.scu.edu.cn/index/index/newslist.html?data=MQ");
  expect(linkUrls.get("campus-events")).toBe("https://pe.scu.edu.cn/index/tzgg.htm");
  expect(studentSourceLinks.find(({ id }) => id === "campus-events")?.name).toBe("体育学院");
  expect(linkUrls.get("archives")).toBe("https://archives.scu.edu.cn/info/1101/2192.htm");
  expect(linkUrls.get("logistics")).toBe("https://hqbzb.scu.edu.cn/fwzn/xsss.htm");
  expect(linkUrls.get("health")).toBe("https://xyy.scu.edu.cn/xsyb/zxzc.htm");
});

test.each([
  ["食堂", "hq", "https://hqbzb.scu.edu.cn/"],
  ["校车", "hq", "https://hqbzb.scu.edu.cn/"],
  ["门诊", "hospital", "https://xyy.scu.edu.cn/"],
  ["校史", "archives", "https://archives.scu.edu.cn/"],
])("the general website found by %s still reaches its department homepage", (query, siteId, url) => {
  expect(searchSites(sites, query).find(({ id }) => id === siteId)?.url).toBe(url);
});
