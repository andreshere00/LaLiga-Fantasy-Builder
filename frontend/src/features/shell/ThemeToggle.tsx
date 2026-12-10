import { t, useTranslation } from "../../i18n";
import { useEffect, useState } from "react";
import { readTheme, THEME_STORAGE_KEY, type Theme } from "../../styles/theme";

/** Shows the current theme: a sun in light, a moon in dark; a click swaps them with a turn. */
export function ThemeToggle() {
  useTranslation();
  const [theme, setTheme] = useState<Theme>(readTheme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem(THEME_STORAGE_KEY, theme); } catch { /* Preference remains in memory. */ }
  }, [theme]);
  return <button type="button" className="theme-btn" data-theme-icon={theme}
    aria-label={theme === "light" ? t("Switch to dark theme") : t("Switch to light theme")}
    onClick={() => setTheme(theme === "light" ? "dark" : "light")}>
    <svg className="theme-icon theme-icon--sun" viewBox="0 0 24 24" aria-hidden="true" focusable="false"
      fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
      <circle cx="12" cy="12" r="4" fill="currentColor" />
      <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" />
    </svg>
    <svg className="theme-icon theme-icon--moon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a8.5 8.5 0 1 0 11.1 11.1Z" />
    </svg>
  </button>;
}
