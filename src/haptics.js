// Short vibrations when a decision is graded, so a right answer is felt as well as heard.
// Android browsers have navigator.vibrate, which takes on/off patterns in milliseconds.
// Safari on iPhone has no vibration API, but from iOS 18 it plays its own system haptic tick when
// a switch checkbox (<input type="checkbox" switch>) is toggled through its label, so we click a
// hidden one. That gives a single fixed tick per click: a pattern becomes a few ticks in a row.
// Both only work right after a tap, which is when grades happen. Failures are silent.
let enabled = true;
try { enabled = localStorage.getItem('rangelab.haptics') !== 'off'; } catch { /* storage blocked */ }

export const hapticsOn = () => enabled;
export function setHaptics(on) {
  enabled = Boolean(on);
  try { localStorage.setItem('rangelab.haptics', enabled ? 'on' : 'off'); } catch { /* ignore */ }
}

// Android pattern (vibrate, pause, vibrate, ...) and the number of iPhone ticks for each event.
export const PATTERNS = {
  good: { vibrate: [14], ticks: 1 },
  hot: { vibrate: [16, 45, 22], ticks: 2 }, // Correct while on a streak of 5 or more
  mixed: { vibrate: [8], ticks: 1 },
  miss: { vibrate: [40, 60, 40], ticks: 2 },
  broken: { vibrate: [40, 50, 40, 50, 90], ticks: 3 }, // a miss that ends a streak
  best: { vibrate: [16, 40, 16, 40, 16, 40, 70], ticks: 3 }, // new personal best
};

/** Which pattern a graded decision gets. Mirrors the sounds in sound.js. */
export function verdictPattern({ tone, streak = 0, lostStreak = 0, newBest = false } = {}) {
  if (!tone || tone === 'ungraded') return null;
  if (tone === 'miss') return lostStreak > 1 ? 'broken' : 'miss';
  if (newBest && streak >= 3) return 'best';
  if (tone === 'mixed') return 'mixed';
  return streak >= 5 ? 'hot' : 'good';
}

const TICK_GAP_MS = 110;

const canVibrate = () => typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

const isIOS = () => typeof navigator !== 'undefined'
  && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

function iosTick() {
  const label = document.createElement('label');
  label.setAttribute('aria-hidden', 'true');
  label.style.display = 'none';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.tabIndex = -1;
  label.append(input);
  document.body.append(label);
  label.click();
  label.remove();
}

/** Play a named pattern from PATTERNS. Does nothing on desktops or when switched off. */
export function buzz(name) {
  const pattern = PATTERNS[name];
  if (!enabled || !pattern || typeof window === 'undefined') return;
  try {
    if (canVibrate()) { navigator.vibrate(pattern.vibrate); return; }
    if (!isIOS()) return;
    iosTick();
    for (let i = 1; i < pattern.ticks; i += 1) setTimeout(() => { try { iosTick(); } catch { /* ignore */ } }, i * TICK_GAP_MS);
  } catch { /* haptics are optional */ }
}

/** Whether this looks like a phone or tablet that can buzz (for showing the setting). */
export const hapticsSupported = () => typeof window !== 'undefined'
  && (isIOS() || (canVibrate() && Boolean(window.matchMedia?.('(pointer: coarse)').matches)));
