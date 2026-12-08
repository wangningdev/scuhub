import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { afterEach, expect, test, vi } from "vitest";
import { config, proxy } from "@/proxy";

afterEach(() => vi.unstubAllEnvs());

test("Next applies the management policy only to both admin route trees", () => {
  const isMatched = (url: string) => unstable_doesMiddlewareMatch({ config, nextConfig: {}, url });
  for (const path of ["/admin", "/admin/feedback", "/admin/review", "/api/admin", "/api/admin/auth", "/api/admin/session"]) {
    expect(isMatched(path)).toBe(true);
  }
  for (const path of ["/", "/feedback", "/api/feedback", "/api/visits", "/api/health", "/administrator", "/api/administration"]) {
    expect(isMatched(path)).toBe(false);
  }
});

test("the public HTTP host is blocked even when Next uses its loopback listen address", async () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://campus.example.com");
  vi.stubEnv("ADMIN_SITE_URL", "http://localhost:33025");
  const headers = {
    host: "campus.example.com",
    "x-forwarded-host": "localhost:33025",
    "x-forwarded-proto": "https",
  };
  const page = proxy(new NextRequest("http://127.0.0.1:32024/admin/feedback", { headers }));
  const api = proxy(new NextRequest("http://127.0.0.1:32024/api/admin/session", { headers }));
  expect(page.status).toBe(403);
  expect(page.headers.get("cache-control")).toBe("no-store");
  expect(api.status).toBe(403);
  expect(await api.json()).toEqual({ error: "admin_origin_unavailable" });
});

test.each(["localhost", "127.0.0.1", "[::1]"])("explicit HTTP management through %s is allowed", (host) => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://campus.example.com");
  vi.stubEnv("ADMIN_SITE_URL", `http://${host}:33025`);
  const request = new NextRequest("http://127.0.0.1:32024/admin/feedback", { headers: { host: `${host}:33025` } });
  expect(proxy(request).headers.get("x-middleware-next")).toBe("1");
});

test("HTTPS administration uses its configured authority and denies other authorities and HTTP", () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://campus.example.com");
  vi.stubEnv("ADMIN_SITE_URL", "https://admin.example.com");
  const https = new NextRequest("https://127.0.0.1:32024/admin", { headers: { host: "admin.example.com" } });
  const http = new NextRequest("http://127.0.0.1:32024/admin", { headers: { host: "admin.example.com" } });
  const other = new NextRequest("https://127.0.0.1:32024/admin", { headers: { host: "campus.example.com" } });
  expect(proxy(https).headers.get("x-middleware-next")).toBe("1");
  expect(proxy(http).status).toBe(403);
  expect(proxy(other).status).toBe(403);
});

test("an unspecified origin falls back to local development only", () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
  vi.stubEnv("ADMIN_SITE_URL", "");
  expect(proxy(new NextRequest("http://localhost:3000/admin")).headers.get("x-middleware-next")).toBe("1");
  expect(proxy(new NextRequest("https://unconfigured.example.com/admin")).status).toBe(403);
});
