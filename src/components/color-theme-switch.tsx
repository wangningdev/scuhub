"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { colorThemeKey, darkColorScheme } from "@/lib/color-theme";

type Theme = "light" | "dark";
const themeChangeEvent = "scu24h:theme-change";

function getTheme(): Theme {
  const theme = document.documentElement.dataset.theme;
  if (theme === "light" || theme === "dark") return theme;
  return window.matchMedia?.(darkColorScheme).matches ? "dark" : "light";
}

function subscribeToTheme(onChange: () => void) {
  const systemScheme = window.matchMedia?.(darkColorScheme);

  function syncStoredTheme(event: StorageEvent) {
    if (event.key !== colorThemeKey && event.key !== null) return;
    const theme = event.newValue;
    if (theme === "light" || theme === "dark") {
      document.documentElement.dataset.theme = theme;
    } else {
      delete document.documentElement.dataset.theme;
    }
    onChange();
  }

  systemScheme?.addEventListener("change", onChange);
  window.addEventListener(themeChangeEvent, onChange);
  window.addEventListener("storage", syncStoredTheme);
  return () => {
    systemScheme?.removeEventListener("change", onChange);
    window.removeEventListener(themeChangeEvent, onChange);
    window.removeEventListener("storage", syncStoredTheme);
  };
}

function chooseTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(colorThemeKey, theme);
  } catch {}
  window.dispatchEvent(new Event(themeChangeEvent));
}

export function ColorThemeSwitch({ compact = false }: { compact?: boolean }) {
  const theme = useSyncExternalStore<Theme>(subscribeToTheme, getTheme, () => "light");

  if (compact) {
    const isDark = theme === "dark";
    const Icon = isDark ? Moon : Sun;
    return (
      <button
        type="button"
        className="theme-switch-pill"
        aria-label={isDark ? "切换至浅色模式" : "切换至深色模式"}
        onClick={() => chooseTheme(isDark ? "light" : "dark")}
      >
        <Icon size={14} aria-hidden="true" />
        {isDark ? "深色" : "浅色"}
      </button>
    );
  }

  return (
    <div className="theme-switch-segmented" role="group" aria-label="显示模式">
      <button type="button" aria-pressed={theme === "light"} onClick={() => chooseTheme("light")}>
        <Sun size={14} aria-hidden="true" />浅色
      </button>
      <button type="button" aria-pressed={theme === "dark"} onClick={() => chooseTheme("dark")}>
        <Moon size={14} aria-hidden="true" />深色
      </button>
    </div>
  );
}
