// Short vibrations when a decision is graded, so a right answer is felt as well as heard.
// Android browsers have navigator.vibrate, which takes on/off patterns in milliseconds.
// Safari on iPhone has no vibration API, but from iOS 18 it plays its own system haptic tick when
// a switch checkbox (<input type="checkbox" switch>) is toggled by the person's own tap (a click made
// in code no longer counts). So installTapHaptics() lays an invisible switch over each answer button:
// the tap that answers lands on the switch, which flips (and ticks) before the app's click handler
// runs and re-renders, and the click then bubbles up to the button as usual. iPhones therefore get
// one tick per answer, whatever the grade. Failures are silent.
let enabled = true;
try { enabled = localStorage.getItem('rangelab.haptics') !== 'off'; } catch { /* storage blocked */ }

export const hapticsOn = () => enabled;
export function setHaptics(on) {
  enabled = Boolean(on);
  try { localStorage.setItem('rangelab.haptics', enabled ? 'on' : 'off'); } catch { /* ignore */ }
  if (typeof document !== 'undefined') document.querySelectorAll('[data-haptic-switch]').forEach(syncSwitch);
}

// Android pattern (vibrate, pause, vibrate, ...) for each event.
export const PATTERNS = {
  good: { vibrate: [14] },
  hot: { vibrate: [16, 45, 22] }, // Correct while on a streak of 5 or more
  mixed: { vibrate: [8] },
  miss: { vibrate: [40, 60, 40] },
  broken: { vibrate: [40, 50, 40, 50, 90] }, // a miss that ends a streak
  best: { vibrate: [16, 40, 16, 40, 16, 40, 70] }, // new personal best
};

/** Which pattern a graded decision gets. Mirrors the sounds in sound.js. */
export function verdictPattern({ tone, streak = 0, lostStreak = 0, newBest = false } = {}) {
  if (!tone || tone === 'ungraded') return null;
  if (tone === 'miss') return lostStreak > 1 ? 'broken' : 'miss';
  if (newBest && streak >= 3) return 'best';
  if (tone === 'mixed') return 'mixed';
  return streak >= 5 ? 'hot' : 'good';
}

const canVibrate = () => typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

const isIOS = () => typeof navigator !== 'undefined'
  && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

/** Play a named pattern from PATTERNS on Android. iPhones tick from installTapHaptics instead. */
export function buzz(name) {
  const pattern = PATTERNS[name];
  if (!enabled || !pattern || !canVibrate()) return;
  try { navigator.vibrate(pattern.vibrate); } catch { /* haptics are optional */ }
}

// Answer buttons: table actions (training, practice, Daily) and the 50/50 picks. Only buttons whose
// clicks are handled by delegation: a control inside a submit button would take over its click.
const TAP_TARGETS = '[data-play], [data-fifty-pick]';

// Switched off, or on a disabled button, taps go straight through to the button.
function syncSwitch(input) {
  input.style.pointerEvents = enabled && !input.parentElement?.disabled ? 'auto' : 'none';
}

function addSwitch(button) {
  const existing = button.querySelector(':scope > [data-haptic-switch]');
  if (existing) { syncSwitch(existing); return; }
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.setAttribute('data-haptic-switch', '');
  input.setAttribute('aria-hidden', 'true');
  input.tabIndex = -1;
  Object.assign(input.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', margin: '0', opacity: '0', cursor: 'inherit', touchAction: 'manipulation' });
  input.style.setProperty('-webkit-tap-highlight-color', 'transparent');
  if (getComputedStyle(button).position === 'static') button.style.position = 'relative';
  button.append(input);
  syncSwitch(input);
}

/** On iPhone and iPad, give every answer button (now and after each render) a hidden haptic switch. */
export function installTapHaptics(root = typeof document !== 'undefined' ? document.body : null) {
  if (!root || !isIOS() || canVibrate() || typeof MutationObserver === 'undefined') return;
  const decorate = () => { try { root.querySelectorAll(TAP_TARGETS).forEach(addSwitch); } catch { /* optional */ } };
  decorate();
  new MutationObserver(decorate).observe(root, { childList: true, subtree: true });
}

/** Whether this looks like a phone or tablet that can buzz (for showing the setting). */
export const hapticsSupported = () => typeof window !== 'undefined'
  && (isIOS() || (canVibrate() && Boolean(window.matchMedia?.('(pointer: coarse)').matches)));
