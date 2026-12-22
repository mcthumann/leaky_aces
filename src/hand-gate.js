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

const progressBar = (label, n, need, text) => `<div class="leaks-progress" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="${need}" aria-valuenow="${Math.min(n, need)}">
      <div class="leaks-progress-bar"><span style="width:${Math.min(100, Math.round((n / need) * 100))}%"></span></div>
      <small>${text}</small>
    </div>`;

/**
 * Shown in place of leaks, the score chart and other reads of your own play until unlocked.
 * `review` says whether one uploaded hand can be studied now: `{ state: 'checking'|'ready'|'none', count }`.
 * One hand never needs a sample: it teaches a price, not a pattern.
 */
export function renderLockedLeaks(gate, review = null) {
  const { need, uploaded, played } = gate;
  const lead = uploaded ? `${fmt(uploaded)} imported · ${fmt(gate.uploadRemaining)} to go`
    : played ? `${fmt(played)} played · ${fmt(gate.remaining)} to go` : `Your patterns show up at ${fmt(need)} hands`;
  const state = uploaded ? review?.state ?? 'none' : null;
  const now = state === 'checking' ? '<p role="status">Looking for a hand to review…</p>'
    : state === 'ready' ? `<p>You don’t have to wait to learn something. ${review.count === 1 ? 'One hand is' : `${fmt(review.count)} hands are`} ready to review.</p>`
      : state === 'none' ? '<p>None of these hands had a decision we can check yet. Cash hands with hole cards and full action work best.</p>' : '';
  return `<section class="panel leaks-panel leaks-locked" aria-labelledby="leaks-locked-title">
    <span class="leaks-locked-icon" aria-hidden="true">${icon('lock', 22)}</span>
    <h2 id="leaks-locked-title">${lead}</h2>
    ${now}
    <p>A few dozen hands can make anyone look like a nit or a maniac. My game names your leaks after <b>${fmt(need)} imported hands</b> or <b>${fmt(need)} completed Random full hands</b>. The two counts stay separate.</p>
    ${uploaded ? progressBar('Hands imported', uploaded, need, `${fmt(Math.min(uploaded, need))} / ${fmt(need)} imported`) : ''}
    ${played || !uploaded ? progressBar('Random full hands completed', played, need, `${fmt(Math.min(played, need))} / ${fmt(need)} Random full hands`) : ''}
    <div class="leaks-empty-actions">
      ${state === 'ready' ? `<button type="button" class="button button-primary" data-leaks-command="review-one">${icon('hand', 16)} Review one hand</button>` : ''}
      <button type="button" class="button ${state === 'ready' ? 'button-muted' : 'button-primary'}" data-leaks-command="import">${icon('upload', 16)} ${uploaded ? 'Add more hands' : 'Import hands'}</button>
      <button type="button" class="button button-muted" data-leaks-command="play-unlock">${icon('hand', 16)} Play Random hands</button>
      <button type="button" class="button button-muted" data-mode="coach">Practice with Coach</button>
      ${uploaded ? '' : '<button type="button" class="button button-ghost" data-command="load-sample-hands">Try a sample hand</button>'}
    </div>
    <p class="account-note">Playable deals skip the hands you’d fold, so they don’t count.</p>
  </section>`;
}
