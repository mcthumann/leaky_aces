/**
 * @module daily-ui
 * HTML renderers for the Daily puzzle tab (`?room=daily`).
 * Play view: the normal table with a compact header (progress, date arrows, sound).
 * Results view: your score, sharing, puzzle review, then the leaderboard.
 */
import { icon, safe } from './ui.js';
import { boardListHtml } from './leaderboards-ui.js';
import {
  DAILY_COUNT,
  DAILY_EPOCH,
  MAX_DAILY_POINTS,
  MAX_PUZZLE_POINTS,
  shiftUtcDate,
} from './daily-puzzles.js';

const round2 = (n) => Math.round(n * 100) / 100;
const toneClass = (score) => (!score ? 'is-pending'
  : score.grade === 'perfect' ? 'is-perfect'
    : score.grade === 'size-miss' ? 'is-size-miss'
      : score.grade === 'close' ? 'is-close' : 'is-miss');

function formatDatePretty(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function sizedLabel(size, spot) {
  const total = round2((spot?.heroCommitted ?? 0) + size);
  const verb = spot?.street === 'preflop' || (spot?.toCall ?? 0) > 0 ? 'Raise' : 'Bet';
  return `${verb} ${total} BB`;
}

function formatActionChoice(choice, spot) {
  if (!choice) return '—';
  if (choice.sizeGraded && choice.chosenSize != null) return sizedLabel(choice.chosenSize, spot);
  return choice.actionLabel || choice.actionId || '—';
}

function formatBestChoice(choice, spot) {
  if (!choice) return '—';
  if (['raise', 'bet-small', 'bet-large'].includes(choice.bestActionId) && choice.bestSize != null) return sizedLabel(choice.bestSize, spot);
  return choice.bestActionLabel || choice.bestActionId || '—';
}

/** Header for the Daily tab: progress pips and score, then date arrows and sound, in the normal header slot. */
export function renderDailyHeader({ dailySet, today, run, activeIndex, view, soundToggleHtml = '' }) {
  const isToday = dailySet.date === today;
  const entries = run?.entries ?? [];
  const totalPts = entries.reduce((sum, e) => sum + (e?.score?.points ?? 0), 0);
  const isComplete = entries.filter(Boolean).length >= DAILY_COUNT;

  const pips = dailySet.puzzles.map((puzzle, idx) => {
    const entry = entries[idx];
    const isCurrent = view === 'play' && idx === activeIndex;
    const tone = entry ? toneClass(entry.score) : isCurrent ? 'is-current' : 'is-pending';
    const clickable = Boolean(entry) || idx === activeIndex;
    const label = `Puzzle ${idx + 1}${entry ? `: ${entry.score.points} pts` : isCurrent ? ', current' : ''}`;
    return `<button type="button" class="daily-pip ${tone}" ${clickable ? `data-daily-jump="${idx}"` : 'disabled'} title="${safe(label)}" aria-label="${safe(label)}">${idx + 1}</button>`;
  }).join('');

  const dateLabel = isToday ? `Daily #${dailySet.number}` : `#${dailySet.number} · ${formatDatePretty(dailySet.date)}`;
  return `<header class="room-header daily-header">
    <h1>Daily #${dailySet.number}</h1>
    <div class="heading-actions">
      <div class="daily-progress" role="group" aria-label="Puzzle progress">
        ${view === 'summary' && isToday ? '' : `<span class="daily-day ${isToday ? '' : 'is-archive'}" title="${isToday ? 'Today’s ranked puzzles' : 'Past puzzles: practice only, not ranked'}">${safe(dateLabel)}${isToday ? '' : ' <em>practice</em>'}</span>`}
        ${pips}
        <span class="daily-live-score" title="Points so far"><strong>${totalPts}</strong><small>/${MAX_DAILY_POINTS}</small></span>
      </div>
      <button type="button" class="button button-muted icon-only daily-nav-btn is-prev" data-daily-date="${safe(shiftUtcDate(dailySet.date, -1))}" ${dailySet.date > DAILY_EPOCH ? '' : 'disabled'} title="Previous day" aria-label="Previous day">${icon('chevron', 16)}</button>
      <button type="button" class="button button-muted icon-only daily-nav-btn" data-daily-date="${safe(isToday ? shiftUtcDate(dailySet.date, 1) : today)}" ${isToday ? 'disabled' : ''} title="${isToday ? 'Next day' : 'Back to today'}" aria-label="${isToday ? 'Next day' : 'Back to today'}">${icon('chevron', 16)}</button>
      ${isComplete && view !== 'summary' ? '<button type="button" class="button button-primary daily-results-btn" data-command="daily-show-summary">Results</button>' : ''}
      <button type="button" class="button button-muted icon-only daily-board-btn" data-command="open-boards" data-board-tab="daily" title="Leaderboards" aria-label="Leaderboards">${icon('trophy', 16)}</button>
      ${soundToggleHtml}
    </div>
  </header>`;
}

/** One-line score shown at the top of the analysis popup after a Daily answer. */
export function renderDailyReviewBanner({ puzzle, index, entry }) {
  if (!entry) return '';
  const { score } = entry;
  const spot = puzzle.spot;
  const chosen = formatActionChoice(entry, spot);
  const best = formatBestChoice(entry, spot);
  return `<span class="daily-review-banner ${toneClass(score)}" aria-label="Puzzle ${index + 1} score">
    <strong class="daily-rev-pts">+${score.points}<small>/${MAX_PUZZLE_POINTS}</small></strong>
    ${chosen !== best ? `<span class="daily-rev-best">Best: <b>${safe(best)}</b></span>` : ''}
  </span>`;
}

/** When tomorrow's set opens, in the player's own time zone. */
export function nextDailyTime(date, timeZone) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone });
}

/** The hand that lost the most points, or -1 when every hand scored full marks. */
export function costliestDaily(entries = []) {
  let worst = -1;
  entries.forEach((entry, i) => {
    const points = entry?.score?.points;
    if (points == null || points >= MAX_PUZZLE_POINTS) return;
    if (worst < 0 || points < entries[worst].score.points) worst = i;
  });
  return worst;
}

function leaderboardHtml({ leaderboard, account }) {
  const canSignIn = Boolean(account?.provider && account.provider !== 'guest' && (account.email || account.google));
  const mine = leaderboard?.status === 'ready' ? leaderboard.mine : null;
  const rank = mine?.rank ? `<p class="daily-board-rank">You’re <strong>#${mine.rank}</strong> of ${leaderboard.total ?? leaderboard.rows.length}</p>` : '';
  return `${rank}${boardListHtml(leaderboard, { canSignIn })}`;
}

/** Results page: your score, sharing, each puzzle’s answer and the leaderboard. */
export function renderDailyScorecard({
  dailySet,
  today,
  run,
  summary,
  shareCopied = false,
  friendScore = null,
  leaderboard = null,
  account = null,
  best = null,
}) {
  const isToday = dailySet.date === today;
  const rows = dailySet.puzzles.map((puzzle, idx) => {
    const entry = run?.entries?.[idx];
    const score = entry?.score;
    const chosen = formatActionChoice(entry, puzzle.spot);
    const best = formatBestChoice(entry, puzzle.spot);
    return `<li class="daily-row ${toneClass(score)}">
      <span class="daily-row-mark" aria-hidden="true">${score?.emoji || '⬜'}</span>
      <span class="daily-row-name">${safe(puzzle.slotLabel)}</span>
      <span class="daily-row-play">${safe(chosen)}${entry && chosen !== best ? ` <small>Best: ${safe(best)}</small>` : ''}</span>
      <strong class="daily-row-pts">${score ? score.points : 0}</strong>
      <button type="button" class="btn btn-ghost daily-review-btn" data-daily-review="${idx}">Review</button>
    </li>`;
  }).join('');

  const worst = costliestDaily(run?.entries);
  const target = !best ? '' : summary.totalPoints > best.points
    ? `New personal best. Your last was ${best.points}.` : `Your best is ${best.points}, from Daily #${best.number}.`;
  return `<div class="daily-summary-page">
    <section class="panel daily-result-panel" aria-labelledby="daily-result-heading">
      <div class="daily-result-head">
        <h2 id="daily-result-heading">Your score <strong>${summary.totalPoints}</strong><small>/${MAX_DAILY_POINTS}</small></h2>
        ${friendScore != null ? `<span class="daily-vs">Friend <b>${safe(friendScore)}</b></span>` : ''}
        <div class="daily-share-actions">
          <button type="button" class="btn btn-primary challenge-btn" data-command="share-challenge">${icon('share', 16)} ${friendScore != null ? 'Send score back' : 'Challenge a friend'}</button>
          <button type="button" class="btn btn-ghost daily-share-btn" data-command="daily-copy-share">${icon('copy', 15)} ${shareCopied ? 'Copied ✓' : 'Copy result'}</button>
        </div>
      </div>
      ${target ? `<p class="daily-target">${safe(target)}</p>` : ''}
      <ol class="daily-rows">${rows}</ol>
      <div class="daily-after">
        ${worst >= 0 ? `<button type="button" class="btn btn-ghost" data-command="daily-replay" data-daily-index="${worst}">Replay my costliest decision</button>` : ''}
        ${isToday ? `<span>Tomorrow’s hands open at <b>${safe(nextDailyTime(dailySet.date))}</b> your time.</span>` : ''}
      </div>
      <details class="daily-how"><summary>How I scored</summary>
        <p>Each hand is worth ${MAX_PUZZLE_POINTS}. You lose points for the EV your play gives up, measured against the size of the pot. The right action with the wrong bet size still scores, but less. A poor choice scores 100 at most.</p>
        <p>Replays are practice. They never change this score.</p>
      </details>
    </section>
    <section class="panel daily-board-panel" aria-labelledby="daily-board-heading">
      <h2 id="daily-board-heading">${isToday ? 'Today’s leaderboard' : `Leaderboard · ${safe(formatDatePretty(dailySet.date))}`}</h2>
      ${leaderboardHtml({ leaderboard, account })}
    </section>
  </div>`;
}
