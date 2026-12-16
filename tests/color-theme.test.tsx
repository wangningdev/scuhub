// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { ColorThemeSwitch } from "@/components/color-theme-switch";
import { colorThemeKey, darkColorScheme, restoreColorTheme } from "@/lib/color-theme";

const root = document.documentElement;
const controls = <><ColorThemeSwitch compact /><ColorThemeSwitch /></>;

function systemTheme(initial: "dark" | "light") {
  const media = Object.assign(new EventTarget(), { media: darkColorScheme, matches: initial === "dark" });
  vi.stubGlobal("matchMedia", (query: string) => {
    expect(query).toBe(darkColorScheme);
    return media;
  });
  return (next: "dark" | "light") => act(() => {
    media.matches = next === "dark";
    media.dispatchEvent(new Event("change"));
  });
}

function expectTheme(theme: "dark" | "light") {
  const dark = theme === "dark";
  const action = dark ? "切换至浅色模式" : "切换至深色模式";
  const button = screen.getByRole("button", { name: action });
  expect(button.dataset.themeIcon).toBe(dark ? "sun" : "moon");
  expect(button.title).toBe(action);
  expect(screen.getByRole("button", { name: dark ? "深色" : "浅色" }).getAttribute("aria-pressed")).toBe("true");
  expect(root.style.colorScheme).toBe(theme);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  delete root.dataset.theme;
  delete root.dataset.themeSwitching;
  root.style.colorScheme = "";
  history.replaceState({}, "", "/");
});

test.each([null, "system", "invalid"])("bootstrap leaves %s to the system CSS without saving a choice", (value) => {
  if (value) localStorage.setItem(colorThemeKey, value);
  window.eval(restoreColorTheme);
  expect(root.dataset.theme).toBeUndefined();
  expect(root.style.colorScheme).toBe("");
  expect(localStorage.getItem(colorThemeKey)).toBe(value);
});

test.each(["dark", "light"] as const)("first %s visit hydrates with the OS and follows subsequent changes", (initial) => {
  const change = systemTheme(initial);
  window.eval(restoreColorTheme);
  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = renderToString(controls);
  expect(container.querySelector(".theme-preview-dark .theme-switch-pill")?.getAttribute("aria-label")).toBe("切换至浅色模式");
  expect(container.querySelector(".theme-preview-light .theme-switch-pill")?.getAttribute("aria-label")).toBe("切换至深色模式");
  render(controls, { container, hydrate: true });
  expectTheme(initial);
  const other = initial === "dark" ? "light" : "dark";
  change(other);
  expectTheme(other);
  change(initial);
  expectTheme(initial);
  expect(root.dataset.theme).toBeUndefined();
  expect(localStorage.getItem(colorThemeKey)).toBeNull();
});

test.each(["dark", "light"] as const)("explicit choice overrides system %s across navigation and reload", (system) => {
  const change = systemTheme(system);
  const choice = system === "dark" ? "light" : "dark";
  const page = render(controls);
  fireEvent.click(screen.getByRole("button", { name: /切换至/ }));
  expectTheme(choice);
  expect(localStorage.getItem(colorThemeKey)).toBe(choice);
  change(choice);
  change(system);
  expectTheme(choice);
  page.unmount();
  history.pushState({}, "", "/calendar");
  const calendar = render(controls);
  expectTheme(choice);
  calendar.unmount();
  delete root.dataset.theme;
  root.style.colorScheme = "";
  window.eval(restoreColorTheme);
  expect(root.dataset.theme).toBe(choice);
  expect(root.style.colorScheme).toBe(choice);
  render(controls);
  expectTheme(choice);
});

test("clearing the preference in another tab resumes system tracking even if the color is unchanged", () => {
  const change = systemTheme("dark");
  render(controls);
  fireEvent.click(screen.getByRole("button", { name: "深色" }));
  localStorage.removeItem(colorThemeKey);
  fireEvent(window, new StorageEvent("storage", { key: colorThemeKey, newValue: null }));
  expect(root.dataset.theme).toBeUndefined();
  expectTheme("dark");
  change("light");
  expectTheme("light");
});

test("an unavailable storage API still permits OS tracking and in-page overrides", () => {
  const change = systemTheme("dark");
  const deny = () => { throw new DOMException("Denied", "SecurityError"); };
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(deny);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(deny);
  window.eval(restoreColorTheme);
  render(controls);
  expectTheme("dark");
  fireEvent.click(screen.getByRole("button", { name: "切换至浅色模式" }));
  change("light");
  change("dark");
  expectTheme("light");
});
