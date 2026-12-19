/**
 * @module hand-gate
 * My game only reports on a player's own play once there are enough hands to trust it.
 * Either path unlocks it: enough uploaded hands, or enough full hands played in the app on
 * Random deals (Playable deals skip the hands you would fold, so they skew every frequency).
 */
import { icon } from './ui.js';

/** Hands needed before leaks and other reads of your own play are shown. */
export const UNLOCK_HANDS = 300;
/** A progress note shows on the table after every this many counted hands. */
export const NUDGE_EVERY = 25;

const fmt = (n) => Number(n ?? 0).toLocaleString();
const plural = (n) => (n === 1 ? 'hand' : 'hands');

/** Where the player stands. `played` counts Random full hands; `uploaded` counts imported hands. */
export function handGate({ uploaded = 0, played = 0 } = {}, need = UNLOCK_HANDS) {
  const up = Math.max(0, Math.floor(uploaded) || 0);
  const app = Math.max(0, Math.floor(played) || 0);
  return {
    need,
    uploaded: up,
    played: app,
    unlocked: up >= need || app >= need,
    remaining: Math.max(0, need - app),
    uploadRemaining: Math.max(0, need - up),
  };
}

/** Counted full hands: a Random deal in the full-hand room that was played to the end. */
export function countsTowardUnlock({ room, dealMode, stopAfter } = {}) {
  return room === 'hand' && dealMode === 'random' && !stopAfter;
}

/**
 * The note shown on the table after a counted hand, or '' when it isn't time for one.
 * Shows on the first hand, every NUDGE_EVERY hands, and once when the target is reached.
 */
export function unlockNudge(played, need = UNLOCK_HANDS) {
  if (played === need) return `${fmt(need)} hands played. Your leaks are unlocked in My game.`;
  if (played > need || played < 1) return '';
  if (played !== 1 && played % NUDGE_EVERY) return '';
  const left = need - played;
  return `${fmt(played)} / ${fmt(need)} hands · ${fmt(left)} more to unlock your leaks`;
}

/** Shown in place of leaks, the score chart and other reads of your own play until unlocked. */
export function renderLockedLeaks(gate) {
  const pct = Math.min(100, Math.round((gate.played / gate.need) * 100));
  const upPct = Math.min(100, Math.round((gate.uploaded / gate.need) * 100));
  const lead = gate.played
    ? `Play ${fmt(gate.remaining)} more ${plural(gate.remaining)} to unlock your leaks.`
    : `Play ${fmt(gate.need)} hands to unlock your leaks.`;
  return `<section class="panel leaks-panel leaks-locked" aria-labelledby="leaks-locked-title">
    <span class="leaks-locked-icon" aria-hidden="true">${icon('lock', 22)}</span>
    <h2 id="leaks-locked-title">${lead}</h2>
    <p>A few dozen hands can make anyone look like a nit or a maniac. After ${fmt(gate.need)} hands your stats settle enough to name real leaks, so we wait until then.</p>
    <div class="leaks-progress" role="progressbar" aria-label="Hands played toward unlocking" aria-valuemin="0" aria-valuemax="${gate.need}" aria-valuenow="${Math.min(gate.played, gate.need)}">
      <div class="leaks-progress-bar"><span style="width:${pct}%"></span></div>
      <small>${fmt(Math.min(gate.played, gate.need))} / ${fmt(gate.need)} full hands played on Random deals</small>
    </div>
    ${gate.uploaded ? `<div class="leaks-progress" role="progressbar" aria-label="Hands uploaded toward unlocking" aria-valuemin="0" aria-valuemax="${gate.need}" aria-valuenow="${Math.min(gate.uploaded, gate.need)}">
      <div class="leaks-progress-bar"><span style="width:${upPct}%"></span></div>
      <small>${fmt(gate.uploaded)} / ${fmt(gate.need)} hands uploaded · ${fmt(gate.uploadRemaining)} more unlock it too</small>
    </div>` : ''}
    <div class="leaks-empty-actions">
      <button type="button" class="button button-primary" data-leaks-command="play-unlock">${icon('hand', 16)} Play hands</button>
      <button type="button" class="button button-muted" data-leaks-command="import">${icon('upload', 16)} Upload ${fmt(gate.need)}+ hands</button>
    </div>
    <p class="account-note">Hands count in the Full hand tab on Random deals. Playable deals skip the hands you’d fold, so they don’t count.</p>
  </section>`;
}
