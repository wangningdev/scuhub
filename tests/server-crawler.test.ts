import { expect, test } from "vitest";
import { extractEventCandidatesFromOcr, extractHtmlBody, parseOfficialPublication, parseServerSource, parseVisibleViewCounter, summarizeBody } from "@/lib/server-crawler";

const samples = {
  jwc: `<div class="tz-list"><li><a href="info/1069/10790.htm"><div class="date"><p>09/07</p><span>2026</span></div><div class="text"><p>关于2026级本科新生选课和课表查询的通知</p></div></a></li></div>`,
  xgb: `<li class="news-list"><a href="../info/1003/5837.htm" title="关于开展2026-2027学年本科生学费减免工作的通知"><p class="date">07</p><p class="year-month">2026-09</p><p class="title">学费减免</p></a></li>`,
  ygb: `<ul class="list"><li><p>2026-05-15</p><a href="info/1007/3454.htm" title="关于做好毕业生基层就业学费补偿工作的通知">通知</a></li></ul>`,
} as const;

test.each([
  ["press", "press.scu.edu.cn", "关于本科生教材领取工作的通知"],
  ["security", "bwc.scu.edu.cn", "关于校外来访人员进校时段公告"],
  ["archives", "archives.scu.edu.cn", "关于毕业生档案转递工作的通知"],
  ["mental-health", "xljkjyzx.scu.edu.cn", "新学期心理咨询服务预约通知"],
] as const)("%s discovers only local service notices without inventing a publication year", (id, host, title) => {
  const row = (href: string, text: string) => `<ul class="list_con"><li><div class="article_list"><a href="${href}" title="${text}">${text}</a></div></li></ul>`;
  const valid = row(`https://${host}/info/1004/1000.htm`, title);
  const input = valid + valid + row("https://evil.example/info/1004/1000.htm", title) + row(`https://${host}/info/1004/1001.htm`, `${title}采购公告`);
  expect(parseServerSource(id, input)).toHaveLength(1);
  expect(parseServerSource(id, input)[0].published_at).toBe("");
  expect(parseOfficialPublication(id, '<meta name="PubDate" content="2025-12-11 17:06">')).toEqual({ publishedAt: "2025-12-11T09:06:00.000Z", precision: "datetime" });
  expect(() => parseServerSource(id, "<html>maintenance</html>")).toThrow("list_structure_unrecognized");
  expect(parseServerSource(id, row(`https://${host}/info/1004/1001.htm`, "项目采购公告"))).toEqual([]);
});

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

test("competition JSON adapter creates official detail links and keeps exact time", () => {
  const posts = parseServerSource("competition", JSON.stringify({ code: 0, data: { records: [{ competitionId: 471, name: "全国高校商业精英挑战赛创新创业竞赛校赛", publishTime: "2026-07-15 18:12:47" }] } }));
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({ url: "https://xkjs.scu.edu.cn/home/competition/detail?competitionId=471", published_precision: "datetime" });
});

test("summary cleaner returns a concise first useful information sentence", () => {
  const summary = summarizeBody("附件下载 联系人张老师。为做好本学年奖助学金评定工作，现面向符合条件的在校学生开放申请，请各学院按要求完成材料审核与报送。具体安排及资格条件请查看通知正文，并在规定时间内完成申请。");
  expect(summary?.length).toBeGreaterThanOrEqual(60);
  expect(summary?.length).toBeLessThanOrEqual(100);
});

test("generic HTML adapters support alternate date layouts", () => {
  const career = parseServerSource("career", `<ul><li><a href="/index/index/newsdetail.html?data=1">2026-09-04 四川大学秋季双选会报名通知</a></li></ul>`);
  const kyy = parseServerSource("kyy", `<ul><li><a href="../info/1458/14368.htm"><div><h2>04</h2><h3>2026.09</h3></div><p>关于征集科技领域重大项目需求的通知</p></a></li></ul>`);
  expect(career[0].url).toContain("jy.scu.edu.cn");
  expect(kyy[0].url).toContain("kyy.scu.edu.cn/info/");
});

test("student-value source adapters filter administrative noise", () => {
  const health = parseServerSource("health", `<ul><li><a href="../info/1093/2561.htm">关于缴纳2027年大学生医疗保险费的通知 2026-08-28</a></li></ul>`);
  expect(health).toHaveLength(1);
  const logistics = parseServerSource("logistics", `<ul><li><a href="../info/1024/13035.htm">四川大学后勤保障部工作人员招聘公告 2026-07-21</a></li></ul>`);
  expect(logistics).toHaveLength(0);
  const events = parseServerSource("campus-events", `<ul><li><a href="../info/1061/5432.htm"><span>04</span><span>2026.09</span>学术讲座及校园活动文化预告（9月7日-9月20日）</a></li></ul>`);
  expect(events).toHaveLength(1);
  expect(events[0].published_at).toBe("2026-09-03T16:00:00.000Z");
});

test("official detail publication metadata overrides dates mentioned in the content", () => {
  expect(parseOfficialPublication("campus-events", `<meta name="PubDate" content="2026-07-03 16:08"><main>活动时间：2026年7月12日</main>`)).toEqual({
    publishedAt: "2026-07-03T08:08:00.000Z",
    precision: "datetime",
  });
  expect(parseOfficialPublication("career", `<div class="news-content-tit">发布日期：2026-09-02 丨 正文活动时间：2026-09-20</div>`)).toEqual({
    publishedAt: "2026-09-01T16:00:00.000Z",
    precision: "date",
  });
});

test("detail body extraction handles Visual SiteBuilder containers and tables", () => {
  const text = extractHtmlBody(`<nav>菜单</nav><div id="vsb_content"><table><tr><td>各位同学：</td></tr><tr><td>请在2026年9月20日前完成大学生医保缴费，具体流程请查看官网通知。</td></tr></table></div><footer>版权</footer>`);
  expect(text).toContain("医保缴费");
  expect(text).not.toContain("菜单");
  expect(summarizeBody(text)).toBeTruthy();
});

test("OCR event text only creates private review candidates", () => {
  const notice = parseServerSource("campus-events", `<li><a href="../info/1061/5432.htm"><span>04</span><span>2026.09</span>学术讲座及校园活动文化预告（9月7日-9月20日）</a></li>`)[0];
  const candidates = extractEventCandidatesFromOcr("人工智能与学术规范讲座\n时间：9月12日 19:00-20:30\n地点：望江校区文理图书馆\n主办：四川大学图书馆", notice, "https://pe.scu.edu.cn/a.png");
  expect(candidates).toHaveLength(1);
  expect(candidates[0]).toMatchObject({ name: "人工智能与学术规范讲座", campus: ["wangjiang"], event_type: "学术讲座" });
});

test("adapters reject empty lists and malicious cross-domain detail links", () => {
  expect(() => parseServerSource("competition", JSON.stringify({ code: 0, data: { records: [] } }))).toThrow("no_valid_notices");
  expect(() => parseServerSource("career", `<a href="https://evil.example/notice">2026-09-04 四川大学秋季双选会报名通知</a>`)).toThrow("no_valid_notices");
});

test("reads only view counters visibly exposed by the official detail page", () => {
  expect(parseVisibleViewCounter(`<h3><span>浏览次数：</span>23</h3>`).inline).toBe(23);
  expect(parseVisibleViewCounter(`<div>访问量：[<script>_showDynClicks("wbnews", 1447955078, 3454)</script>]</div>`)).toMatchObject({ owner: "1447955078", clickId: "3454" });
  expect(parseVisibleViewCounter(`<script>const hidden = 99999</script><p>正文</p>`).inline).toBeUndefined();
});
