import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import tailwind from "@tailwindcss/postcss";
import postcss from "postcss";
import { expect, test } from "vitest";

test.each(["globals.css", "admin/admin.css"])("%s compiles matching manual and system dark rules", async (file) => {
  const from = resolve("src/app", file);
  const result = await postcss([tailwind({ optimize: true })]).process(readFileSync(from, "utf8"), { from });
  const manual: string[] = [];
  const system: string[] = [];
  postcss.parse(result.css).walkRules((rule) => {
    const parent = rule.parent;
    const prefersDark = parent?.type === "atrule" && parent.params === "(prefers-color-scheme:dark)";
    for (const selector of rule.selectors) {
      if (!prefersDark && !selector.includes("[data-theme=")) continue;
      const prefix = prefersDark ? ":root:not([data-theme=light])" : ":root[data-theme=dark]";
      expect(selector.startsWith(prefix), selector).toBe(true);
      const declarations = rule.nodes.map((node) => node.toString()).join(";");
      (prefersDark ? system : manual).push(`${selector.slice(prefix.length)}{${declarations}}`);
    }
  });
  expect(manual.length).toBeGreaterThan(0);
  expect(system).toEqual(manual);
});

test("responsive shell and header inherit the canvas and dividers from the root palette", () => {
  const sheet = postcss.parse(readFileSync("src/app/v2.css", "utf8"));
  sheet.walkDecls(/^--(canvas-parchment|divider-soft|hairline)$/, (declaration) => {
    throw new Error(`Component overrides the theme: ${declaration.parent}`);
  });
});
