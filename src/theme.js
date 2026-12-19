// The app's look: Classic (the original green felt), the default, or Neon (violet felt in
// a gold rail, gold-edged controls; styles in neon.css). The choice lives on this device
// only; someone who never picks one gets Classic. Neon was first called Modern, so a saved
// 'modern' still means Neon.
// src/theme-boot.js applies the saved choice before the first paint; this module reads and
// changes it from Settings.
export const THEME_KEY = 'leakyaces.theme';
export const THEMES = ['classic', 'neon'];
export const THEME_LABELS = Object.freeze({ classic: 'Classic', neon: 'Neon' });
export const DEFAULT_THEME = 'classic';
const THEME_COLORS = { classic: '#111214', neon: '#120d26' };

export const normalizeTheme = (value) => (value === 'modern' ? 'neon' : THEMES.includes(value) ? value : DEFAULT_THEME);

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
