import { afterEach, expect, test, vi } from "vitest";
import { automaticEventDecision, publishAutomaticEvents, rebuildAutomaticEventCandidates, type StoredEventCandidate } from "@/lib/automatic-events";
import { extractEventCandidatesFromOcr } from "@/lib/crawler/events";

const mocks = vi.hoisted(() => ({ read: vi.fn(), rpc: vi.fn(), write: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({
  from: () => ({ select: () => ({ eq: () => ({ in: () => ({ order: () => ({ limit: () => ({ abortSignal: mocks.read }) }) }) }) }) }),
  rpc: (...args: unknown[]) => { mocks.rpc(...args); return { abortSignal: mocks.write }; },
}) }));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
const notice = { title: "校园活动预告", url: "https://tuanwei.scu.edu.cn/info/1004/5467.htm", published_at: "2026-09-18T09:27:00Z", published_precision: "date" as const, fingerprint: "f".repeat(64) };
function candidate(text = "人工智能与学术规范讲座\n时间：10月20日19:00-20:30\n地点：望江校区文理图书馆\n主办：四川大学图书馆"): StoredEventCandidate {
  return { ...extractEventCandidatesFromOcr(text, notice)[0], id: "event-id", source_id: "tuanwei" };
}
test("automatically publishes a named event with verified timing and location", async () => {
  const row = candidate();
  expect(automaticEventDecision(row)).toMatchObject({ name: "人工智能与学术规范讲座", eventStartAt: "2026-10-20T11:00:00.000Z", location: "望江校区文理图书馆" });
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
  mocks.read.mockResolvedValue({ data: [row], error: null });
  mocks.write.mockResolvedValue({ data: true, error: null });
  expect(await publishAutomaticEvents()).toEqual({ checked: 1, published: 1, omitted: 0 });
  expect(mocks.rpc).toHaveBeenCalledWith("review_event_candidate", expect.objectContaining({ p_action: "confirmed", p_value: expect.objectContaining({ eventType: "讲座活动" }) }));
});
test("rejects headings, gibberish, mismatched evidence and a foreign source URL", () => {
  const row = candidate();
  for (const name of ["二、校园文化活动", "二 、 校园文化活动", "AAALNRV", "EN 4 7 MAp _7 二 一二人人", "秀作品展(周一闭馆,9.28正常", "不存在的讲座名称"]) expect(automaticEventDecision({ ...row, name })).toBeNull();
  expect(automaticEventDecision({ ...row, source_article_url: "https://evil.example/event" })).toBeNull();
  expect(automaticEventDecision({ ...row, source_id: "finance", source_article_url: "https://scufd.scu.edu.cn/info/1017/4696.htm" })).toBeNull();
  const stopped = { ...row, source_id: "campus-events", source_article_url: "https://pe.scu.edu.cn/info/1061/5467.htm" };
  expect(automaticEventDecision(stopped)).toBeNull();
  expect(rebuildAutomaticEventCandidates([stopped])).toEqual([]);
});
test("does not publish a legacy alias alongside its rebuilt canonical event", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
  mocks.read.mockResolvedValue({ data: [{ ...candidate(), fingerprint: "0".repeat(64) }], error: null });
  expect(await publishAutomaticEvents()).toEqual({ checked: 1, published: 0, omitted: 1 });
  expect(mocks.rpc).not.toHaveBeenCalled();
});
test("extracts a cross-year exhibition range and retains its actual ending date", () => {
  const row = candidate("故宫文物南迁纪念展\n时间：9月18日-2027年1月17日\n9:00-17:00\n地点：望江校区博物馆");
  expect(automaticEventDecision(row)).toMatchObject({ eventStartAt: "2026-09-18T01:00:00.000Z", eventEndAt: "2027-01-17T09:00:00.000Z" });
});
test("recognizes an OCR exhibition with the date and title split across lines", () => {
  const row = candidate("9月18日-2027年1月17\n故宫文物南迁纪念展日9:00-17:00(周一闭馆)\n博物馆负1层临展1厅(望江校区)博物馆");
  expect(automaticEventDecision(row)).toMatchObject({ name: "故宫文物南迁纪念展", eventEndAt: "2027-01-17T09:00:00.000Z", location: "望江校区博物馆" });
});
test("rebuilds a real exhibition from legacy evidence while discarding its old gibberish title", () => {
  const row = candidate("9月18日-2027年1月17\n故宫文物南迁纪念展日9:00-17:00(周一闭馆)\n博物馆负1层临展1厅(望江校区)博物馆");
  const rebuilt = rebuildAutomaticEventCandidates([{ ...row, name: "DANUACAANIUVEDLAATARAN" }]);
  expect(rebuilt).toHaveLength(1);
  expect(rebuilt[0].value.name).toBe("故宫文物南迁纪念展");
});
test("does not turn the date window of an article into an event", () => {
  const article = { ...notice, title: "校园活动预告（9月7日-9月20日）" };
  const rows = extractEventCandidatesFromOcr("校园艺术与文化交流\n2026年9月7日-2026年9月20日\n地点：江安校区青春广场", article);
  expect(rows).toEqual([]);
});
test("does not copy the speaker or organizer into an OCR venue", () => {
  const row = candidate("多模态社交媒体数据分析\n9月21日10:00-12:00|江安校区文科楼二区621会议室程明明。|历史文化学院");
  expect(automaticEventDecision(row)?.location).toBe("江安校区文科楼二区621会议室");
});
test.each(["时间：2月30日19:00", "时间：10月20日19:65", "时间：10月20日", "时间：10月20日20:00-19:00"])("does not invent timing for %s", (timing) => {
  expect(extractEventCandidatesFromOcr(`校园音乐讲座\n${timing}\n地点：望江校区图书馆`, notice)).toEqual([]);
});
