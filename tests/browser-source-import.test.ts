import { expect, test } from "vitest";
import { parseBrowserList, prepareBrowserSourceImport } from "@/lib/browser-source-import";

const now = new Date("2026-10-14T03:00:00.000Z");
const title = "研究生转专业公示（2026-2027学年秋季学期）";
const url = "https://gs.scu.edu.cn/info/1092/6459.htm";
const item = (href = "info/1092/6459.htm") => `<li><span class="fr gay">2026-10-10</span><a href="${href}" title="${title}">[通知公告]${title}</a></li>`;
const list = (items = item()) => `<div class="notlic fr"><div class="hd"><ul>${items}</ul></div></div>`;
const detail = (date = "2026-10-10 09:30") => `<meta name="PubDate" content="${date}"><div class="v_news_content">经学生本人申请，转出转入学院同意，研究生院审核，现将研究生转专业结果予以公示，请及时查看通知。地点为望江校区。</div>`;
const source = (listHtml = list(), details: unknown[] = [{ url, html: detail() }]) => ({ id: "gs", listUrl: "https://gs.scu.edu.cn/", listHtml, details });
const snapshot = (sources: unknown[] = [source()], capturedAt = "2026-10-14T02:59:00.000Z") => ({ capturedAt, sources });

test.each(["https://gs.scu.edu.cn/pygz.htm", "https://gs.scu.edu.cn/info/1092/6459.htm", undefined])(
  "local browser and manual snapshots reject a non-announcement list %s", listUrl => {
    expect(() => parseBrowserList("gs", listUrl, list())).toThrow("browser_source_invalid_list_gs");
    expect(() => prepareBrowserSourceImport(snapshot([{ ...source(), listUrl }]), now)).toThrow("browser_source_invalid_list_gs");
  },
);

test("public browser imports keep exact official publication and existing classification without inventing overrides", () => {
  const result = prepareBrowserSourceImport(snapshot(), now);
  expect(result.sources[0]).toMatchObject({ id: "gs", skipped: 0 });
  expect(result.sources[0].notices[0]).toMatchObject({ url, title, published_at: "2026-10-10T01:30:00.000Z", published_precision: "datetime", category: "教务学习", audience: ["graduate"], campus: ["wangjiang"], content_kind: "notice" });
  expect(result.sources[0].notices[0].summary).toContain("研究生转专业");
  expect(result.sources[0].notices[0]).not.toHaveProperty("manualOverrides");
  expect(result.sources[0].notices[0]).not.toHaveProperty("deadline_status");
});

test("youth-league browser snapshots use the registered announcement adapter", () => {
  const tuanweiUrl = "https://tuanwei.scu.edu.cn/info/1004/28674.htm";
  const listHtml = '<main class="innerbox"><ul><li class="hvr-underline-from-left"><time>2026年10月13日</time><a href="../info/1004/28674.htm" title="关于开展江安校区志愿服务活动的通知">志愿服务通知</a></li></ul></main>';
  const html = '<meta name="PubDate" content="2026-10-13 20:22"><article id="vsb_content">现面向江安校区本科生和研究生招募校园志愿服务活动参加人员，详细时间安排和报名要求请查看本文。</article>';
  const result = prepareBrowserSourceImport(snapshot([{ id: "tuanwei", listHtml, details: [{ url: tuanweiUrl, html }] }]), now);
  expect(result.sources[0].notices[0]).toMatchObject({ url: tuanweiUrl, published_at: "2026-10-13T12:22:00.000Z", audience: ["undergraduate", "graduate"], campus: ["jiangan"] });
});

test.each(["2026-10-14T02:30:00.000Z", "2026-10-14T03:00:01.000Z"])("browser snapshots outside the current 30-minute window are rejected: %s", (capturedAt) => {
  expect(() => prepareBrowserSourceImport(snapshot(undefined, capturedAt), now)).toThrow("browser_snapshot_expired");
});

test.each(["2026-02-30T02:59:00.000Z", "not a timestamp", "2026-10-14"])("browser snapshot timestamps must be valid explicit UTC dates: %s", (capturedAt) => {
  expect(() => prepareBrowserSourceImport(snapshot(undefined, capturedAt), now)).toThrow("browser_snapshot_invalid_time");
});

test("browser snapshot imports accept only the explicitly supported sources", () => {
  expect(() => prepareBrowserSourceImport(snapshot([{ ...source(), id: "jwc" }]), now)).toThrow("browser_snapshot_invalid_source");
  expect(() => prepareBrowserSourceImport(snapshot([source(), source()]), now)).toThrow("browser_snapshot_duplicate_source");
});

test.each(["mental-health", "press", "logistics", "security", "archives", "finance"])(
  "manual snapshot import rejects stopped source %s before persistence",
  (id) => {
    expect(() => prepareBrowserSourceImport(snapshot([{ ...source(), id }]), now)).toThrow("browser_snapshot_invalid_source");
  },
);

test("career browser snapshots require a matching official detail and publication date", () => {
  const careerUrl = "https://jy.scu.edu.cn/index/index/newsdetail.html?data=MQ";
  const listHtml = `<ul><li><a href="${careerUrl}">2026-10-10 四川大学秋季双选会报名通知</a></li></ul>`;
  const html = '<div class="news-content-tit">发布日期：2026-10-10</div><article>请有意参加秋季双选会的同学按官网要求完成报名，并认真核对活动安排和参加条件。</article>';
  const result = prepareBrowserSourceImport(snapshot([{ id: "career", listHtml, details: [{ url: careerUrl, html }] }]), now);
  expect(result.sources[0].notices[0]).toMatchObject({ url: careerUrl, published_at: "2026-10-09T16:00:00.000Z", category: "就业实习" });
});

test.each([
  "https://evil.example/index/index/newsdetail.html?data=MQ",
  "https://jy.scu.edu.cn/index/index/newsdetail.html?data=MQ&redirect=evil",
  "https://jy.scu.edu.cn/index/index/newsdetail.html?data=MQ&data=Mg",
  "https://jy.scu.edu.cn/index/index/newsdetail.html?data=MQ#content",
])("career browser snapshots reject noncanonical details: %s", (careerUrl) => {
  const listHtml = '<ul><li><a href="/index/index/newsdetail.html?data=MQ">2026-10-10 四川大学秋季双选会报名通知</a></li></ul>';
  expect(() => prepareBrowserSourceImport(snapshot([{ id: "career", listHtml, details: [{ url: careerUrl, html: detail() }] }]), now)).toThrow("browser_source_no_valid_notices_career");
});

test("an article missing its matching official detail is skipped while valid articles remain", () => {
  const result = prepareBrowserSourceImport(snapshot([source(list(item() + item("info/1092/6460.htm")))]), now);
  expect(result.sources[0].notices).toHaveLength(1);
  expect(result.sources[0].skipped).toBe(1);
});

test.each([
  { details: [{ url: "https://evil.example/info/1092/6459.htm", html: detail() }] },
  { details: [{ url: "https://user:password@gs.scu.edu.cn/info/1092/6459.htm", html: detail() }] },
  { details: [{ url, html: detail("2026-02-30 09:30") }] },
  { details: [{ url, html: detail("2026-10-15 09:30") }] },
  { details: [{ url, html: '<meta name="PubDate" content="2026-10-10 09:30"><div class="v_news_content"><img src="/notice.jpg"></div>' }] },
  { details: [{ url: `${url}?alternate=1`, html: detail() }] },
  { details: [{ url, html: '<div class="v_news_content">访问验证</div>' }] },
  { details: [{ url, html: detail() }, { url, html: detail() }] },
  { details: [] },
])("a source with no verified matching details cannot be imported", ({ details }) => {
  expect(() => prepareBrowserSourceImport(snapshot([source(list(), details)]), now)).toThrow("browser_source_no_valid_notices_gs");
});

test("access verification pages cannot be mistaken for an empty successful feed", () => {
  expect(() => prepareBrowserSourceImport(snapshot([source('<html><script>challenge()</script></html>')]), now)).toThrow("browser_source_invalid_list_gs");
});
