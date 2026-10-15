import { expect, test } from "vitest";
import { GET, PATCH } from "@/app/api/admin/review/route";
import { POST } from "@/app/api/admin/session/route";

test("manual review and access-code login remain closed while policy is automatic", async () => {
  expect(await (await GET()).json()).toEqual({ mode: "automatic" });
  expect((await PATCH()).status).toBe(410);
  expect((await POST()).status).toBe(410);
});
