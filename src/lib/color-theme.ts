export const colorThemeKey = "scu24h.theme";
export const darkColorScheme = "(prefers-color-scheme: dark)";

export const restoreColorTheme = `
  try {
    const theme = localStorage.getItem(${JSON.stringify(colorThemeKey)});
    if (theme === "light" || theme === "dark") {
      document.documentElement.dataset.theme = theme;
      document.documentElement.style.colorScheme = theme;
    }
  } catch {}
`;
