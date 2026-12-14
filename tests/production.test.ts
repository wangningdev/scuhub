import { afterEach, expect, test, vi } from "vitest";
import { mkdtemp, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isTodayPost } from "@/lib/frontend";
import { posts } from "@/data/posts";
import { sources } from "@/data/sources";
import { listDate, normalizeNoticeUrl } from "../worker/parser";
vi.mock("server-only",()=>({}));
const query=vi.hoisted(()=>vi.fn());
const rpc=vi.hoisted(()=>vi.fn().mockResolvedValue({data:[],error:null}));
vi.mock("@supabase/supabase-js",()=>({createClient:()=>({
  rpc:()=>({abortSignal:()=>rpc()}),
  from:()=>({select:()=>({eq:()=>({
    order:()=>({limit:()=>({abortSignal:()=>query()})}),
    abortSignal:()=>Promise.resolve({data:[]}),
  })})}),
})}));
afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks();});
test("cached and live feeds present the current sports name without removing stopped-source posts", async () => {
  const directory = await mkdtemp(join(tmpdir(), "scu24h-source-cache-"));
  try {
    const cache = join(directory, "feed.json");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "public");
    vi.stubEnv("PUBLIC_FEED_CACHE_PATH", cache);
    const historical = [{ sourceId: "campus-events", source: "四川大学校园活动预告" }, { sourceId: "finance", source: "旧财务名" }];
    await writeFile(cache, JSON.stringify({
      posts: historical, lastUpdatedAt: posts[0].updatedAt,
      sources: sources.map(({ id }) => ({ id, name: "旧名" })).concat({ id: "foreign", name: "其他来源" }),
    }));
    const { getPublicPosts } = await import("@/lib/posts");
    const cached = await getPublicPosts({ preferCache: true });
    expect(cached.sources.map(row => row.id)).toEqual(sources.filter(row => row.enabled).map(row => row.id));
    expect(cached.sources.find(row => row.id === "campus-events")?.name).toBe("四川大学体育学院");
    expect(cached.posts).toMatchObject([{ source: "四川大学体育学院" }, historical[1]]);
    query.mockResolvedValueOnce({ data: historical.map(post => ({ source_name: post.source, source_id: post.sourceId })) });
    expect((await getPublicPosts()).posts).toMatchObject(cached.posts);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
test("date-only notices never enter an exact 24 hour window",()=>{
  expect(isTodayPost({...posts[0],publishedPrecision:"date"},Date.parse(posts[0].publishedAt)+1000)).toBe(false);
  expect(isTodayPost({...posts[0],publishedPrecision:"datetime"},Date.parse(posts[0].publishedAt)+86400000)).toBe(true);
  expect(isTodayPost({...posts[0],publishedPrecision:"datetime"},Date.parse(posts[0].publishedAt)+86400001)).toBe(false);
});
test("each source's split dates normalize in Shanghai",()=>{
  expect(listDate("jwc","09/07 ","2026")).toBe("2026-09-06T16:00:00.000Z");
  expect(listDate("xgb","07","2026-09")).toBe("2026-09-06T16:00:00.000Z");
  expect(listDate("ygb","2026-09-07","")).toBe("2026-09-06T16:00:00.000Z");
  expect(listDate("ygb","2026-02-30","")).toBeNull();
});
test("only official same-origin detail links are accepted",()=>{
  const base="https://xgb.scu.edu.cn/index/tzgg.htm";
  expect(normalizeNoticeUrl("../info/1003/5836.htm?utm_source=x#top",base)).toBe("https://xgb.scu.edu.cn/info/1003/5836.htm");
  for(const url of ["http://xgb.scu.edu.cn/info/1003/5836.htm","https://evil.example/info/1/2.htm","javascript:alert(1)","/login","/file.pdf"]) expect(normalizeNoticeUrl(url,base)).toBeNull();
});
test("empty production database does not fall back to local samples",async()=>{
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://example.supabase.co");vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY","public");
  query.mockResolvedValue({data:[],error:null});
  const {getPublicPosts}=await import("@/lib/posts");
  expect(await getPublicPosts()).toMatchObject({posts:[],source:"supabase",lastUpdatedAt:""});
  query.mockResolvedValue({data:null,error:{message:"private error"}});
  const failed=await getPublicPosts();
  expect(failed).toMatchObject({posts:[],source:"unavailable"});
  expect(JSON.stringify(failed)).not.toContain("private error");
});
test("the last successful public feed is used when Supabase is unavailable",async()=>{
  const directory=await mkdtemp(join(tmpdir(),"scu24h-feed-"));
  const cache=join(directory,"public-feed.json");
  try {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY","public");
    vi.stubEnv("PUBLIC_FEED_CACHE_PATH",cache);
    query.mockResolvedValueOnce({data:[],error:null});
    const {getPublicPosts}=await import("@/lib/posts");
    expect(await getPublicPosts()).toMatchObject({posts:[],source:"supabase"});
    query.mockResolvedValueOnce({data:null,error:{message:"cross-border timeout"}});
    expect(await getPublicPosts()).toMatchObject({posts:[],source:"cache"});

    await writeFile(cache,"not-json","utf8");
    query.mockResolvedValueOnce({data:null,error:{message:"cross-border timeout"}});
    expect(await getPublicPosts()).toMatchObject({posts:[],source:"unavailable"});
  } finally {
    await rm(directory,{recursive:true,force:true});
  }
});

test("cache-first pages return immediately without stalled database queries and live mode remains unchanged", async () => {
  const directory = await mkdtemp(join(tmpdir(), "scu24h-cache-first-"));
  const cache = join(directory, "public-feed.json");
  try {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "public");
    vi.stubEnv("PUBLIC_FEED_CACHE_PATH", cache);
    const snapshot = { posts: [posts[0]], sources: [], lastUpdatedAt: posts[0].updatedAt, rankingAvailable: false };
    await writeFile(cache, JSON.stringify(snapshot));
    query.mockImplementation(() => new Promise(() => {}));
    const { getPublicPosts } = await import("@/lib/posts");
    expect(await getPublicPosts({ preferCache: true })).toMatchObject({ ...snapshot, source: "cache" });
    expect(query).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();

    query.mockResolvedValue({ data: [], error: null });
    expect(await getPublicPosts()).toMatchObject({ posts: [], source: "supabase" });
    expect(query).toHaveBeenCalledOnce();
    await unlink(cache);
    expect(await getPublicPosts({ preferCache: true })).toMatchObject({ posts: [], source: "supabase" });
    expect(query).toHaveBeenCalledTimes(2);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
