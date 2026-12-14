import { expect, test, vi } from "vitest";
import { sources } from "@/data/sources";
import { crawlServerSource, extractEventCandidatesFromOcr, extractHtmlBody, fetchNoticeDeadline, fetchOfficialPublication, fetchServerSource, parseOfficialPublication, parseServerSource, parseVisibleViewCounter, shouldRecognizeCampusEventImages, summarizeBody, enabledSourceIds, serverSourceConfig } from "@/lib/server-crawler";

test("library Vue article JSON is read as content without running script code", () => {
  const data = { engineInstanceId: 12827113, title: "培训报名", content: "<p>图书馆培训面向全校学生开放，请于2026年10月20日18时前完成报名。</p>" };
  expect(extractHtmlBody(`<nav>无关截止时间11月1日</nav><script>new Vue({\ndata: ${JSON.stringify(data)},\nmethods: { alert() { throw Error('must not execute'); } }\n})</script>`)).toBe("图书馆培训面向全校学生开放，请于2026年10月20日18时前完成报名。");
});

test("an unreadable PDF or image body never authorizes clearing a stored deadline", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response('<article><iframe src="/notice.pdf"></iframe></article>', { headers: { "content-type": "text/html" } })));
  try {
    await expect(fetchNoticeDeadline("library-feed", { title: "公开通知", url: "https://lib.scu.edu.cn/engine2/d/1", published_at: "2026-10-01T00:00:00+08:00", published_precision: "date", fingerprint: "a".repeat(64) })).rejects.toThrow("deadline_source_unavailable");
  } finally { vi.unstubAllGlobals(); }
});
const samples = {
  jwc: `<div class="tz-list"><li><a href="info/1069/10790.htm"><div class="date"><p>09/07</p><span>2026</span></div><div class="text"><p>关于2026级本科新生选课和课表查询的通知</p></div></a></li></div>`,
  xgb: `<li class="news-list"><a href="../info/1003/5837.htm" title="关于开展2026-2027学年本科生学费减免工作的通知"><p class="date">07</p><p class="year-month">2026-09</p><p class="title">学费减免</p></a></li>`,
  ygb: `<ul class="list"><li><p>2026-05-15</p><a href="info/1007/3454.htm" title="关于做好毕业生基层就业学费补偿工作的通知">通知</a></li></ul>`,
  gs: `<div class="notlic fr"><div class="hd"><ul><li><span class="fr gay">2026-10-10</span><a href="info/1092/6459.htm" title="研究生转专业公示（2026-2027学年秋季学期）">[通知公告]研究生转专业公示（2026-2027学年秋季学期）</a></li></ul></div></div>`,
  tuanwei: `<main class="innerbox"><ul><li class="hvr-underline-from-left"><time>2026年10月13日</time><a href="../info/1004/28674.htm" title="关于认真做好四川大学2026年江安校区西园围合团委委员会成员选聘工作的通知">关于认真做好四川大学2026年江安校区西园围合团委委员会成员选聘工作的通知</a></li></ul></main>`,
} as const;

test("competition deadline keeps the official API's exact cutoff", async () => {
  const cutoff = "2026-10-15T10:30:00.000Z";
  const request = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ data: { competitionDesc: "报名截止时间2026年10月16日", enrollEnd: Date.parse(cutoff) / 1000 } }), { headers: { "content-type": "application/json" } }));
  try {
    const notice = await fetchNoticeDeadline("competition", { title: "竞赛报名", url: "https://xkjs.scu.edu.cn/home/competition/detail?competitionId=471", published_at: "2026-10-01T00:00:00+08:00", published_precision: "date", fingerprint: "a".repeat(64) });
    expect(notice.deadline_at).toBe(cutoff);
    expect(notice.deadline_checked).toBe(true);
    expect(request).toHaveBeenCalledWith("https://xkjs.scu.edu.cn/prod-api/home/notice/detail?competitionId=471", expect.anything());
  } finally { request.mockRestore(); }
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

test("graduate-school adapter reads the announcement tab without collecting unrelated homepage links", () => {
  const title = "研究生转专业公示（2026-2027学年秋季学期）";
  const item = (url: string, date: string, text: string) => `<li><span class="fr gay">${date}</span><a href="${url}" title="${text}">[通知公告]${text}</a></li>`;
  const input = `<div class="notlic fr"><div class="hd"><ul>${item("info/1092/6459.htm", "2026-10-10", title)}${item("https://jwc.scu.edu.cn/info/1069/10829.htm", "2026-09-14", "关于英语四六级考试报名的通知")}${item("info/1092/6461.htm", "2026-02-30", "无效日期通知")}</ul><ul style="display:none">${item("info/1023/6460.htm", "2026-10-11", "其他栏目通知")}</ul></div></div>`;
  const posts = parseServerSource("gs", input);
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({ title, url: "https://gs.scu.edu.cn/info/1092/6459.htm", published_at: "2026-10-09T16:00:00.000Z", published_precision: "date" });
  expect(parseOfficialPublication("gs", '<meta name="PubDate" content="2026-10-10 09:30">')).toEqual({ publishedAt: "2026-10-10T01:30:00.000Z", precision: "datetime" });
});

test("graduate school list fetch rejects a same-host redirect to the training page", async () => {
  const request = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 302, headers: { location: "/pygz.htm" } }));
  try {
    await expect(fetchServerSource("gs")).rejects.toThrow("blocked_redirect");
    expect(request).toHaveBeenCalledOnce();
    expect(request.mock.calls[0][0]).toBe("https://gs.scu.edu.cn/");
  } finally { request.mockRestore(); }
});

test("youth-league adapter validates Chinese list dates and official detail publication times", () => {
  const item = (url: string, date: string) => `<li class="hvr-underline-from-left"><time>${date}</time><a href="${url}" title="关于开展校园志愿服务招募工作的通知">关于开展校园志愿服务招募工作的通知</a></li>`;
  const input = `<main class="innerbox"><ul>${item("../info/1004/28674.htm", "2026年10月13日")}${item("../info/1004/28675.htm", "2026年9月8日")}${item("../info/1004/28676.htm", "2026年2月30日")}${item("https://evil.example/info/1004/28677.htm", "2026年10月13日")}</ul></main>`;
  const posts = parseServerSource("tuanwei", input);
  expect(posts).toHaveLength(2);
  expect(posts[0]).toMatchObject({ url: "https://tuanwei.scu.edu.cn/info/1004/28674.htm", published_at: "2026-10-12T16:00:00.000Z" });
  expect(posts[1].published_at).toBe("2026-09-07T16:00:00.000Z");
  expect(parseOfficialPublication("tuanwei", '<meta name="PubDate" content="2026-10-13 20:22">')).toEqual({ publishedAt: "2026-10-13T12:22:00.000Z", precision: "datetime" });
});

test("new sources are registered with working adapters and reject access-verification pages", () => {
  expect(enabledSourceIds).toHaveLength(11);
  expect(sources.filter((source) => source.enabled).map((source) => source.id).sort()).toEqual([...enabledSourceIds].sort());
  for (const id of ["gs", "tuanwei"] as const) {
    expect(sources.find((source) => source.id === id)).toMatchObject({ listUrl: serverSourceConfig[id].url, parser: id, enabled: true });
    expect(() => parseServerSource(id, '<html><body>访问验证<script>challenge()</script></body></html>')).toThrow("list_structure_unrecognized");
  }
});

test("the active collection catalog matches all requested URLs and retains the complete stopped set", () => {
  const expectedUrls = {
    jwc: "https://jwc.scu.edu.cn/tzgg.htm",
    gs: "https://gs.scu.edu.cn/",
    xgb: "https://xgb.scu.edu.cn/index/tzgg.htm",
    ygb: "https://ygb.scu.edu.cn/tzgg.htm",
    career: "https://jy.scu.edu.cn/index/index/newslist.html?data=MQ",
    tuanwei: "https://tuanwei.scu.edu.cn/index/gg.htm",
    kyy: "https://kyy.scu.edu.cn/index/kyxm_tzgg.htm",
    "campus-events": "https://pe.scu.edu.cn/index/tzgg.htm",
    "library-feed": "https://lib.scu.edu.cn/engine2/general/more?appId=12172124&websiteId=949080&wfwfid=23112&pageId=2299562&typeId=32063411&currentBranch=0",
    health: "https://xyy.scu.edu.cn/xsyb/zxzc.htm",
    competition: "https://xkjs.scu.edu.cn/prod-api/home/notice/list?pageNum=1&pageSize=30",
  } as const;
  expect(Object.keys(expectedUrls).sort()).toEqual([...enabledSourceIds].sort());
  expect(Object.keys(serverSourceConfig).sort()).toEqual(Object.keys(expectedUrls).sort());
  for (const [id, url] of Object.entries(expectedUrls)) {
    expect(serverSourceConfig[id as keyof typeof serverSourceConfig].url).toBe(url);
    expect(sources.find((source) => source.id === id)).toMatchObject({ listUrl: url, enabled: true });
  }
  expect(Object.fromEntries(sources.filter(source => !source.enabled).map(source => [source.id, source.listUrl]))).toEqual({
    "mental-health": "https://xljkjyzx.scu.edu.cn/homePageList.jsp?urltype=tree.TreeTempUrl&wbtreeid=1102",
    press: "https://press.scu.edu.cn/tzgg.htm",
    logistics: "https://hqbzb.scu.edu.cn/tzgg/zytz.htm",
    security: "https://bwc.scu.edu.cn/tzgg.htm",
    archives: "https://archives.scu.edu.cn/zxxx.htm",
    finance: "https://scufd.scu.edu.cn/xwgg.htm",
  });
  expect(sources.find((source) => source.id === "finance")).toMatchObject({
    name: "四川大学财务处学生服务", listUrl: "https://scufd.scu.edu.cn/xwgg.htm", enabled: false,
  });
});

test.each(["mental-health", "press", "logistics", "security", "archives", "finance"] as const)(
  "%s has no crawler, publication, parser, or deadline request path",
  async (sourceId) => {
    const request = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("unexpected request"));
    const id = sourceId as keyof typeof serverSourceConfig;
    expect(() => parseServerSource(id, "<html></html>")).toThrow("source_disabled");
    await expect(fetchServerSource(id)).rejects.toThrow("source_disabled");
    await expect(crawlServerSource(id)).rejects.toThrow("source_disabled");
    await expect(fetchOfficialPublication(id, `https://${sourceId}.scu.edu.cn/info/1/1.htm`)).rejects.toThrow("source_disabled");
    await expect(fetchNoticeDeadline(id, {
      title: "旧通知", url: `https://${sourceId}.scu.edu.cn/info/1/1.htm`, published_at: "2026-01-01T00:00:00Z",
      published_precision: "date", fingerprint: "a".repeat(64),
    })).rejects.toThrow("source_disabled");
    expect(request).not.toHaveBeenCalled();
    request.mockRestore();
  },
);

test("competition JSON adapter creates official detail links and keeps exact time", () => {
  const posts = parseServerSource("competition", JSON.stringify({ code: 0, data: { records: [{ competitionId: 471, name: "全国高校商业精英挑战赛创新创业竞赛校赛", publishTime: "2026-07-15 18:12:47" }] } }));
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({ url: "https://xkjs.scu.edu.cn/home/competition/detail?competitionId=471", published_precision: "datetime" });
});

test("library adapter reads only the official service-notice feed", () => {
  const row = {
    id: 75246863,
    title: "新学期，图书馆“焕新”了！空间、资源、智慧服务全面升级",
    publishTime: "2026-08-29 18:53:49",
    typeId: "32063411",
    accessBaseNum: 105,
    "4": { value: "新学期如约而至，图书馆完成馆舍环境维护和部分空间改造，并持续扩充学术资源，为师生提供更便利的学习与科研服务。" },
  };
  const raw = JSON.stringify({ data: { datas: { datas: [row, row, { ...row, id: 1, typeId: "32063416", title: "校园转载" }] } }, _scu24h: { appId: 12172124, engineInstanceId: 12827113 } });
  const posts = parseServerSource("library-feed", raw);
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({
    url: "https://lib.scu.edu.cn/engine2/d/75246863/12827113/0/12172124?t=32063411&p=1",
    published_at: "2026-08-29T10:53:49.000Z",
    published_precision: "datetime",
    source_view_count: 105,
  });
  expect(posts[0].summary).toContain("馆舍环境维护");
  expect(() => parseServerSource("library-feed", JSON.stringify({ data: { datas: { datas: [] } }, _scu24h: { appId: 12172124, engineInstanceId: 12827113 } }))).toThrow("no_valid_notices");
  expect(() => parseServerSource("library-feed", JSON.stringify({ data: { datas: { datas: [row] } }, _scu24h: { appId: "https://evil.example", engineInstanceId: 12827113 } }))).toThrow("list_structure_unrecognized");
});

test("library loads service notifications through the official form POST with the list's instance", async () => {
  const request = vi.spyOn(globalThis, "fetch")
    .mockRejectedValue(new Error("unexpected request"))
    .mockResolvedValueOnce(new Response(`<script>var appId = 12172124; var engineInstanceId = 12827113; var sign = "${"a".repeat(32)}";</script>`, { headers: { "content-type": "text/html" } }))
    .mockResolvedValueOnce(Response.json({ data: { datas: { datas: [{
      id: 75246863, title: "关于图书馆延长开放时间的通知", publishTime: "2026-08-29 18:53:49", typeId: "32063411",
    }] } } }));
  try {
    const raw = await fetchServerSource("library-feed");
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[0][0]).toBe(serverSourceConfig["library-feed"].url);
    const [url, init] = request.mock.calls[1];
    expect(url).toBe("https://lib.scu.edu.cn/engine2/general/12172124/type/more-datas");
    expect(init?.method).toBe("POST");
    expect(Object.fromEntries(init?.body as URLSearchParams)).toMatchObject({
      typeId: "32063411", pageNum: "1", pageSize: "30", engineInstanceId: "12827113", sign: "a".repeat(32),
    });
    expect(parseServerSource("library-feed", raw)[0].url).toBe("https://lib.scu.edu.cn/engine2/d/75246863/12827113/0/12172124?t=32063411&p=1");
  } finally { request.mockRestore(); }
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

test("health and sports adapters read the original dated notices", () => {
  const health = parseServerSource("health", `<ul><li><a href="../info/1093/2561.htm">关于缴纳2027年大学生医疗保险费的通知 2026-08-28</a></li></ul>`);
  expect(health).toHaveLength(1);
  const events = parseServerSource("campus-events", `<ul><li><a href="../info/1061/5432.htm"><span>04</span><span>2026.09</span>学术讲座及校园活动文化预告（9月7日-9月20日）</a></li></ul>`);
  expect(events).toHaveLength(1);
  expect(events[0].published_at).toBe("2026-09-03T16:00:00.000Z");
});

test("sports announcements retain mixed notices and select poster OCR by title", () => {
  const mixed = [
    `<li><a href="../info/1061/7001.htm">关于体育场馆开放安排的通知 2026-12-12</a></li>`,
    `<li><a href="../info/1061/7002.htm">学术讲座及校园文化活动预告（12月15日-12月28日） 2026-12-11</a></li>`,
    `<li><a href="../info/1061/7003.htm">关于开展体育课程选课工作的通知 2026-12-10</a></li>`,
  ].join("");
  const notices = parseServerSource("campus-events", mixed);
  expect(notices).toHaveLength(3);
  expect(notices[0].title).toContain("体育场馆开放安排");
  expect(notices[0].content_kind).toBeUndefined();
  expect(shouldRecognizeCampusEventImages("campus-events", notices[0].title)).toBe(false);
  expect(shouldRecognizeCampusEventImages("campus-events", notices[1].title)).toBe(true);
  expect(shouldRecognizeCampusEventImages("campus-events", "【活动预告】迎新体育文化周")).toBe(true);
  expect(shouldRecognizeCampusEventImages("kyy", notices[1].title)).toBe(false);
});

test("health policy list does not apply additional keyword filters", () => {
  const html = `<ul>
    <li><a href="../info/1093/2561.htm">学生参保政策和待遇说明 2026-12-10</a></li>
    <li><a href="../info/1093/2562.htm">关于更新校医院办事流程的通知 2026-12-09</a></li>
    <li><a href="../info/1093/2563.htm" title="政策解读"><h3>政策解读</h3><font>2026-12-08</font><p>摘要包含 2027-01-01</p></a></li>
    <li><a href="zxzc/1.htm">翻页链接 2026-12-07</a></li>
  </ul>`;
  const policy = parseServerSource("health", html);
  expect(policy).toHaveLength(3);
  expect(policy[2]).toMatchObject({ title: "政策解读", published_at: "2026-12-07T16:00:00.000Z" });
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

test("OCR event text creates structured candidates for automatic validation", () => {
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

test.each([
  ["gs", 412],
  ["career", 401],
  ["career", 403],
  ["career", 404],
  ["career", 483],
  ["competition", 483],
] as const)("%s stops repeating a rejected HTTP %i request", async (sourceId, status) => {
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("Access restricted", { status }));
  try {
    await expect(fetchServerSource(sourceId)).rejects.toThrow(`source_http_${status}`);
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    request.mockRestore();
  }
});

test.each([408, 429, 502, 503])("source collection recovers after a transient HTTP %i response", async (status) => {
  const content = "<html><body>Official notices</body></html>";
  const request = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(new Response("Temporarily unavailable", { status }))
    .mockResolvedValueOnce(new Response(content, { headers: { "Content-Type": "text/html" } }));
  try {
    await expect(fetchServerSource("career")).resolves.toBe(content);
    expect(request).toHaveBeenCalledTimes(2);
  } finally {
    request.mockRestore();
  }
});

test("youth-league verification response is an access restriction rather than a changed notice list", async () => {
  const request = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(
    '<html><body><script src="/access-check.js"></script></body></html>',
    { status: 202, headers: { "Content-Type": "text/html" } },
  ));
  try {
    await expect(fetchServerSource("tuanwei")).rejects.toThrow("source_access_verification");
    expect(request).toHaveBeenCalledTimes(1);
  } finally { request.mockRestore(); }
});

test("a 202 response containing actual public content remains parseable", async () => {
  const content = '<html><body><main>公开通知列表</main><script src="/site.js"></script></body></html>';
  const request = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(content,
    { status: 202, headers: { "Content-Type": "text/html" } },
  ));
  try {
    await expect(fetchServerSource("tuanwei")).resolves.toBe(content);
    expect(request).toHaveBeenCalledTimes(1);
  } finally { request.mockRestore(); }
});

test("transient failures wait before retrying instead of immediately repeating requests", async () => {
  vi.useFakeTimers();
  const content = "<html><body>Official notices</body></html>";
  const request = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(new Response("Bad gateway", { status: 502 }))
    .mockResolvedValueOnce(new Response(content, { headers: { "Content-Type": "text/html" } }));
  try {
    const result = fetchServerSource("career");
    await vi.advanceTimersByTimeAsync(499);
    expect(request).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toBe(content);
    expect(request).toHaveBeenCalledTimes(2);
  } finally {
    request.mockRestore();
    vi.useRealTimers();
  }
});

test.each([408, 429, 502, 503])("source collection retains three attempts for persistent HTTP %i failures", async (status) => {
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("Temporarily unavailable", { status }));
  try {
    await expect(fetchServerSource("career")).rejects.toThrow(`source_http_${status}`);
    expect(request).toHaveBeenCalledTimes(3);
  } finally {
    request.mockRestore();
  }
});

test.each([
  [new DOMException("Timed out", "TimeoutError"), "source_timeout"],
  [new TypeError("Network unavailable"), "source_unavailable"],
] as const)("source collection retains three attempts for %s", async (error, code) => {
  const request = vi.spyOn(globalThis, "fetch").mockRejectedValue(error);
  try {
    await expect(fetchServerSource("career")).rejects.toThrow(code);
    expect(request).toHaveBeenCalledTimes(3);
  } finally {
    request.mockRestore();
  }
});
