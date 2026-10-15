import { expect, test } from "vitest";
import { sourceUpdateLabel } from "@/lib/source-status";

const now = Date.parse("2026-10-15T10:00:00Z");
const source = { id: "gs", name: "研究生院", lastSuccessAt: null as string | null, consecutiveFailures: 0 };
test("source labels distinguish waiting, successful checks, delays, and recovery", () => {
  expect(sourceUpdateLabel(undefined, now)).toBe("等待同步");
  expect(sourceUpdateLabel(source, now)).toBe("等待同步");
  expect(sourceUpdateLabel({ ...source, consecutiveFailures: 3 }, now)).toBe("更新暂时延迟");
  expect(sourceUpdateLabel({ ...source, lastSuccessAt: "invalid" }, now)).toBe("等待同步");
  expect(sourceUpdateLabel({ ...source, lastSuccessAt: "2026-10-15T10:01:00Z" }, now)).toBe("等待同步");
  expect(sourceUpdateLabel({ ...source, lastSuccessAt: "2026-10-15T09:29:59Z" }, now)).toBe("更新暂时延迟");
  expect(sourceUpdateLabel({ ...source, lastSuccessAt: "2026-10-15T09:50:00Z", consecutiveFailures: 2 }, now)).toBe("自动更新中");
  expect(sourceUpdateLabel({ ...source, lastSuccessAt: "2026-10-15T09:50:00Z", consecutiveFailures: 3 }, now)).toBe("更新暂时延迟");
  expect(sourceUpdateLabel({ ...source, lastSuccessAt: "2026-10-15T10:00:00Z" }, now)).toBe("自动更新中");
});
