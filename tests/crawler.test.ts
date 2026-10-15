import { readFileSync } from "node:fs";
import { describe,expect,it } from "vitest";
import { canonicalizeUrl, classifyPost, duplicateHint, extractDeadline, fingerprintUrl, inferAudience, parseSourceHtml } from "@/lib/crawler";

function fixture(name:string){return readFileSync(new URL(`./fixtures/${name}`,import.meta.url),"utf8");}
describe("source parsers",()=>{for(const source of ["jwc","xgb","ygb"]){for(const variant of ["normal","variant"]){it(`parses ${source} ${variant}`,()=>{const posts=parseSourceHtml(source,fixture(`${source}-${variant}.html`),`https://${source}.scu.edu.cn/tzgg.htm`,new Date("2026-09-03"));expect(posts.length).toBeGreaterThan(0);expect(posts[0].url).toMatch(/^https:\/\//);expect(posts[0].publishedAt).toMatch(/^2026-/);});}}});
describe("normalization and classification",()=>{it("normalizes and fingerprints canonical URLs",()=>{const url=canonicalizeUrl("/news/a/?utm_source=x#top","https://jwc.scu.edu.cn/");expect(url).toBe("https://jwc.scu.edu.cn/news/a");expect(fingerprintUrl(url)).toHaveLength(64);});it("creates source-independent duplicate hints",()=>{expect(duplicateHint("  同一 通知 ","2026-09-03T01:00:00Z")).toBe(duplicateHint("同一 通知","2026-09-03T20:00:00Z"));});it("uses transparent category and audience rules",()=>{expect(classifyPost("秋季校园招聘双选会","校园办事")).toBe("就业实习");expect(inferAudience("研究生奖学金通知",["all"])).toEqual(["graduate"]);});});
describe("automatic deadline extraction", () => {
  const publication = "2026-09-08T09:00:00+08:00";
  it.each([
    ["申请办理截止时间：2026年9月15日24:00，请及时提交。", "2026-09-15T16:00:00.000Z"],
    ["报名时间：2026年10月14日—11月9日07:00点前；", "2026-11-08T23:00:00.000Z"],
    ["申报时间为：2026年9月23日－2026年10月23日18时。", "2026-10-23T10:00:00.000Z"],
    ["报名时间：9月20日12:00--9月28日17:00", "2026-09-28T09:00:00.000Z"],
    ["截止时间为2026年10月14日18时。", "2026-10-14T10:00:00.000Z"],
    ["截止时间：2026年10月9日下午4:00", "2026-10-09T08:00:00.000Z"],
    ["截止日期2026年10月7日晚23点59分前", "2026-10-07T15:59:00.000Z"],
    ["报名时间：即日起至2026年10月8日24：00（学院审核截止日期10月9日12:00）。", "2026-10-08T16:00:00.000Z"],
    ["10月15日18时截止，10月20日开展评审。", "2026-10-15T10:00:00.000Z"],
    ["请于10月15日18时前提交申请。", "2026-10-15T10:00:00.000Z"],
    ["申报时间：每年10月，截止10月31日。", "2026-10-31T15:59:59.000Z"],
  ])("uses the actual cutoff in %s", (text, expected) => {
    expect(extractDeadline(text, publication)?.deadlineAt).toBe(expected);
  });
  it.each([
    "活动将于2026年9月15日举行。",
    "报名时间：2026年9月15日起，结束日期另行通知。",
    "截止时间：2026年2月30日。",
    "截止时间：2026年9月31日。",
    "截止时间：2026年10月15日24:01。",
    "截止后将于2026年10月15日公布结果。",
    "年龄不超过35周岁（截止2026年12月31日）。",
    "统计截至2026年10月15日。",
    "截止时间：去年9月15日。",
  ])("omits uncertain or irrelevant dates in %s", (text) => {
    expect(extractDeadline(text, publication)).toBeNull();
  });
  it("uses Shanghai's publication year and supports a December to January window", () => {
    expect(extractDeadline("截止1月5日18时", "2025-12-31T16:30:00Z")?.deadlineAt).toBe("2026-01-05T10:00:00.000Z");
    expect(extractDeadline("报名时间：12月20日至1月5日18时", "2026-12-01T08:00:00+08:00")?.deadlineAt).toBe("2027-01-05T10:00:00.000Z");
  });
  it("still uses the end of a window when registration began before publication", () => {
    expect(extractDeadline("报名时间：2026年9月1日至9月20日18时", "2026-09-08T09:00:00+08:00")?.deadlineAt).toBe("2026-09-20T10:00:00.000Z");
  });
});
