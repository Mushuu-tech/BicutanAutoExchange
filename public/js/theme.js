/**
 * Bicutan Auto Exchange — Shared Light / Dark Theme Controller
 * Persists user preference in localStorage across Website, Admin Portal, and Feedback Page.
 */
(function () {
  "use strict";

  const THEME_KEY = "bae_theme_v1";

  const SUN_SVG =
    '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
  const MOON_SVG =
    '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';

  function getSavedTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === "light" || saved === "dark") return saved;
    } catch {
      // ignore
    }
    return "dark";
  }

  function applyTheme(theme) {
    const t = theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", t);
    try {
      localStorage.setItem(THEME_KEY, t);
    } catch {
      // ignore
    }
    updateToggleButtons(t);
  }

  function updateToggleButtons(theme) {
    document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
      const isLight = theme === "light";
      btn.innerHTML = isLight ? MOON_SVG : SUN_SVG;
      btn.setAttribute("aria-label", isLight ? "Switch to Dark Mode" : "Switch to Light Mode");
      btn.setAttribute("title", isLight ? "Switch to Dark Mode" : "Switch to Light Mode");
    });
  }

  // Apply immediately before paint
  const initialTheme = getSavedTheme();
  document.documentElement.setAttribute("data-theme", initialTheme);

  document.addEventListener("DOMContentLoaded", () => {
    updateToggleButtons(document.documentElement.getAttribute("data-theme") || "dark");
    document.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-theme-toggle]");
      if (!btn) return;
      const current = document.documentElement.getAttribute("data-theme") || "dark";
      applyTheme(current === "light" ? "dark" : "light");
    });
  });

  window.BAE_THEME = { applyTheme, getSavedTheme };
})();
