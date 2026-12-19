// The app's look: Classic (the original green felt), the default, or Modern (violet felt in
// a gold rail, gold-edged controls; styles in modern.css). The choice lives on this device
// only; someone who never picks one gets Classic.
// src/theme-boot.js applies the saved choice before the first paint; this module reads and
// changes it from Settings.
export const THEME_KEY = 'leakyaces.theme';
export const THEMES = ['classic', 'modern'];
export const DEFAULT_THEME = 'classic';
const THEME_COLORS = { classic: '#111214', modern: '#120d26' };

export const normalizeTheme = (value) => (THEMES.includes(value) ? value : DEFAULT_THEME);

export function currentTheme() {
  try { return normalizeTheme(localStorage.getItem(THEME_KEY)); } catch { return DEFAULT_THEME; }
}

export function applyTheme(theme, root = typeof document !== 'undefined' ? document.documentElement : null) {
  const t = normalizeTheme(theme);
  if (!root) return t;
  root.dataset.theme = t;
  const meta = root.ownerDocument?.querySelector?.('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEME_COLORS[t]);
  return t;
}

export function setTheme(theme) {
  const t = normalizeTheme(theme);
  try { localStorage.setItem(THEME_KEY, t); } catch { /* storage blocked: still switch for this visit */ }
  return applyTheme(t);
}
