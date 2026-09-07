import { expect, test } from "vitest";
import { parseServerSource } from "@/lib/server-crawler";

const samples = {
  jwc: `<div class="tz-list"><li><a href="info/1069/10790.htm"><div class="date"><p>09/07</p><span>2026</span></div><div class="text"><p>关于2026级本科新生选课和课表查询的通知</p></div></a></li></div>`,
  xgb: `<li class="news-list"><a href="../info/1003/5837.htm" title="关于开展2026-2027学年本科生学费减免工作的通知"><p class="date">07</p><p class="year-month">2026-09</p><p class="title">学费减免</p></a></li>`,
  ygb: `<ul class="list"><li><p>2026-05-15</p><a href="info/1007/3454.htm" title="关于做好毕业生基层就业学费补偿工作的通知">通知</a></li></ul>`,
} as const;

for (const [sourceId, html] of Object.entries(samples)) {
  test(`${sourceId}: Vercel parser keeps one canonical official notice`, () => {
    const posts = parseServerSource(sourceId as keyof typeof samples, html + html);
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toMatch(new RegExp(`^https://${sourceId}.scu.edu.cn/info/`));
    expect(posts[0].fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(posts[0].published_precision).toBe("date");
  });
}

test("Vercel parser rejects an unrecognized list", () => {
  expect(() => parseServerSource("jwc", "<html>maintenance</html>")).toThrow("list_structure_unrecognized");
});
