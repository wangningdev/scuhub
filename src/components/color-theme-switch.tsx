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

function applyThemeAtomically(theme: Theme | null) {
  const root = document.documentElement;
  root.dataset.themeSwitching = "1";
  if (theme) {
    root.dataset.theme = theme;
  } else {
    delete root.dataset.theme;
  }
  root.style.colorScheme = getTheme();
  void root.offsetHeight;
  if (typeof window.requestAnimationFrame === "function") {
    window.requestAnimationFrame(() => {
      delete root.dataset.themeSwitching;
    });
  } else {
    delete root.dataset.themeSwitching;
  }
}

function subscribeToTheme(onChange: () => void) {
  const systemScheme = window.matchMedia?.(darkColorScheme);
  const root = document.documentElement;

  function syncSystemTheme() {
    if (root.dataset.theme === "light" || root.dataset.theme === "dark") return;
    applyThemeAtomically(null);
    onChange();
  }

  function syncStoredTheme(event: StorageEvent) {
    if (event.key !== colorThemeKey && event.key !== null) return;
    const theme = event.newValue;
    if (theme === "light" || theme === "dark") {
      applyThemeAtomically(theme);
    } else {
      applyThemeAtomically(null);
    }
    onChange();
  }

  root.style.colorScheme = getTheme();
  systemScheme?.addEventListener("change", syncSystemTheme);
  window.addEventListener(themeChangeEvent, onChange);
  window.addEventListener("storage", syncStoredTheme);
  return () => {
    systemScheme?.removeEventListener("change", syncSystemTheme);
    window.removeEventListener(themeChangeEvent, onChange);
    window.removeEventListener("storage", syncStoredTheme);
  };
}

function chooseTheme(theme: Theme) {
  applyThemeAtomically(theme);
  try {
    localStorage.setItem(colorThemeKey, theme);
  } catch {}
  window.dispatchEvent(new Event(themeChangeEvent));
}

export function ColorThemeSwitch({ compact = false }: { compact?: boolean }) {
  const theme = useSyncExternalStore<Theme | null>(subscribeToTheme, getTheme, () => null);
  if (theme) return <AppearanceControl compact={compact} theme={theme} />;

  // Until hydration, let the same CSS that paints the page choose the accessible control.
  return (
    <>
      <div className="theme-preview-light"><AppearanceControl compact={compact} theme="light" /></div>
      <div className="theme-preview-dark"><AppearanceControl compact={compact} theme="dark" /></div>
    </>
  );
}

function AppearanceControl({ compact, theme }: { compact: boolean; theme: Theme }) {
  if (compact) {
    const isDark = theme === "dark";
    const Icon = isDark ? Sun : Moon;
    return (
      <button
        type="button"
        className="theme-switch-pill"
        data-theme-icon={isDark ? "sun" : "moon"}
        aria-label={isDark ? "切换至浅色模式" : "切换至深色模式"}
        title={isDark ? "切换至浅色模式" : "切换至深色模式"}
        onClick={() => chooseTheme(isDark ? "light" : "dark")}
      >
        <Icon size={16} aria-hidden="true" />
        <span className="theme-pill-label">{isDark ? "浅色" : "深色"}</span>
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
