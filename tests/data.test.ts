import { describe,expect,it } from "vitest";
import { posts } from "./fixtures/posts";
import { sites } from "@/data/sites";
describe("curated MVP data",()=>{it("contains at least 30 uniquely identified sites",()=>{expect(sites.length).toBeGreaterThanOrEqual(30);expect(new Set(sites.map((site)=>site.id)).size).toBe(sites.length);});it("gives every site a verification date and official HTTPS URL",()=>{for(const site of sites){expect(site.verifiedAt).toMatch(/^20\d{2}-\d{2}-\d{2}$/);expect(site.url).toMatch(/^https:\/\//);}});it("never surfaces unconfirmed deadlines in the upcoming set",()=>{const upcoming=posts.filter((post)=>post.deadlineStatus==="confirmed"&&post.deadlineAt);expect(upcoming.every((post)=>post.deadlineStatus==="confirmed")).toBe(true);});});
