/**
 * @module leaks-ui
 * The "My game" tab: how much you have played, your biggest leaks in plain words, a button that
 * opens the Coach on just those leaks, and a stock-style chart of how close to GTO you have been.
 *
 * Pure HTML from `leak-report.js`. Controls use `data-leaks-*` attributes that `app.js` routes.
 */
import { coachAvatar, planNextButton } from './coach-ui.js';
import { icon, safe } from './ui.js';
import { renderLockedLeaks } from './hand-gate.js';

const RANGES = [50, 100, 250, 0];
const fmt = (n) => Number(n ?? 0).toLocaleString();
const pts = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}`;

const DONE = { review: 'Hands reviewed', practice: '50/50 set complete', play: 'Re-check complete' };

function lessonCard(leak, active, planned, progress) {
  const { studied, drill } = leak;
  const resume = leak.nodeIds.includes(active);
  const label = planned === leak.id ? 'Open your plan' : 'Start a plan with Coach';
  return `<section class="panel leaks-panel lesson-feature" aria-labelledby="leaks-title">
    <div class="lesson-kicker">${coachAvatar(36)}<div><span>${leak.tentative ? 'First spot to review' : 'Your biggest leak'}</span><strong>${safe(leak.title)}</strong></div></div>
    <h2 id="leaks-title">${safe(leak.headline)}</h2>
    <p>${safe(leak.why)}</p>
    ${leak.evidence ? `<p class="lesson-proof">${safe(leak.evidence)}</p>` : ''}
    ${progress ? progress.status.steps.filter((s) => s.done).map((s) => `<p class="lesson-check">✓ ${DONE[s.id]} · ${safe(s.detail)}</p>`).join('')
    : studied ? `<p class="lesson-check">Studied before${studied.after.n ? ` · ${studied.after.accuracy}% in strategy over ${studied.after.n} trainer decisions since` : ''}</p>` : ''}
    ${!progress && leak.lastSet ? `<p class="lesson-check">Last 50/50 set · ${fmt(leak.lastSet.right)}/${fmt(leak.lastSet.played)} perfect pairs</p>` : ''}
    <div class="lesson-actions">
      ${progress?.status.next ? `${planNextButton(progress.plan, progress.status.next, 'leaks-cta')}
      <button type="button" class="button button-muted" data-leaks-command="coach" data-leak-id="${safe(leak.id)}">See the whole plan</button>` : `<button type="button" class="leaks-cta" data-leaks-command="coach" data-leak-id="${safe(leak.id)}">
        <b>${resume && planned !== leak.id ? 'Continue lesson' : label}</b>${icon('chevron', 17)}
      </button>`}
      ${drill && !progress ? `<button type="button" class="button button-muted" data-leak-drill="${safe(drill)}">50/50 · 3 pairs</button>` : ''}
    </div>
  </section>`;
}

function moreLessons(leaks) {
  if (!leaks.length) return '';
  return `<section class="panel leaks-panel more-lessons">
    <h2>Also worth reviewing</h2>
    ${leaks.map((l) => `<button class="lesson-row" type="button" data-leaks-command="coach" data-leak-id="${safe(l.id)}">
      <span><b>${safe(l.title)}${l.studied ? ' ✓' : ''}</b><small>${safe(l.evidence || l.headline)}</small></span>${icon('chevron', 16)}
    </button>`).join('')}
  </section>`;
}

function emptyLeaks(counts, grading) {
  const { uploaded, app, decisions } = counts;
  const title = grading ? 'Checking your decisions…' : uploaded ? 'No supported decisions yet' : app + decisions ? 'Keep building your sample' : 'What should you work on next?';
  const detail = grading ? 'Coach is looking for hands to review.' : uploaded
    ? 'Try a cash session with hole cards and full action histories. Tournament and unsupported spots stay out of the score.'
    : 'Import a cash session to find decisions worth another look. Coach walks you through one hand, then you can practice the spot.';
  return `<section class="panel leaks-panel leaks-empty">
    ${coachAvatar(48)}<h2>${title}</h2><p>${detail}</p>
    ${grading ? '' : `<div class="leaks-empty-actions">
      <button type="button" class="button button-primary" data-leaks-command="import">${icon('upload', 16)} Import hands</button>
      <button type="button" class="button button-muted" data-mode="hand">${icon('hand', 16)} Play hands</button>
    </div>`}
  </section>`;
}

// ---------------------------------------------------------------------------------------------
// Closeness to GTO: a single-series line on a padded, auto-scaled axis, like a stock chart.
// ---------------------------------------------------------------------------------------------
const W = 600;
const H = 200;

function axis(trend) {
  const lo = Math.max(0, Math.floor((trend.low - 4) / 10) * 10);
  const hi = Math.min(100, Math.ceil((trend.high + 4) / 10) * 10);
  return hi - lo < 20 ? (hi >= 100 ? [80, 100] : [lo, lo + 20]) : [lo, hi];
}

function chartSvg(trend) {
  const [lo, hi] = axis(trend);
  const n = trend.points.length;
  const x = (k) => (n === 1 ? W / 2 : (k / (n - 1)) * W);
  const y = (v) => H - ((v - lo) / (hi - lo)) * H;
  const line = trend.points.map((p, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ');
  const area = `${line} L${W} ${H} L0 ${H} Z`;
  const ticks = [];
  const step = hi - lo > 40 ? 20 : 10;
  for (let v = lo; v <= hi; v += step) ticks.push(v);
  const data = trend.points.map((p) => [p.i, Math.round(p.value * 10) / 10]);
  return `<div class="gto-plot" data-gto-plot data-points="${safe(JSON.stringify(data))}" data-lo="${lo}" data-hi="${hi}" data-unit="${safe(trend.unit)}" data-window="${trend.window}" data-source="${safe(trend.source)}">
    ${ticks.map((v) => `<span class="gto-tick" style="top:${(100 - ((v - lo) / (hi - lo)) * 100).toFixed(2)}%"><i>${v}</i></span>`).join('')}
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs><linearGradient id="gto-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".22"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
      <path class="gto-area" d="${area}" fill="url(#gto-fill)"/>
      <path class="gto-line" d="${line}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/>
    </svg>
    <span class="gto-last" style="left:100%;top:${(100 - ((trend.current - lo) / (hi - lo)) * 100).toFixed(2)}%"></span>
    <span class="gto-cross" hidden></span><span class="gto-dot" hidden></span><span class="gto-tip" role="status" hidden></span>
  </div>
  <div class="gto-xaxis"><span>${safe(trend.unit === 'hands' ? 'Hand' : 'Decision')} ${fmt(trend.points[0].i)}</span><span>${fmt(trend.points.at(-1).i)}</span></div>`;
}

/** The scoring rules, folded away under the chart for anyone curious. */
function rules(trend) {
  return `<details class="gto-rules"><summary>How it's scored</summary>
    <p>The line averages decision scores over up to ${trend.window} ${trend.source === 'app' ? 'trainer decisions' : 'scored hands in import order'}. A play scores 100 at zero expected value (EV) loss and 0 at a loss of 10% of the pot or more. With no comparable EV, a strong play scores 100, a mixed play 50 and a miss 0.</p>
    ${trend.source === 'uploaded' ? '<p>We check supported cash decisions from the latest 1,500 imports against saved solves or training estimates. Raises and bets use a standard size. Ranges, rake and bet sizes may differ from your game. Unscored hands are excluded.</p>' : ''}
    ${trend.source === 'app' ? '<p>EV loss per 100 measures trainer decisions. Actual winnings can differ.</p>' : ''}
  </details>`;
}

// Imported hands that can't be checked (unsupported games or lines) are not scored, so the count
// of scored hands can trail the count imported. Say both, so "4 of 15" after importing 5 adds up.
function uploadedShortfall(scored, uploaded, need) {
  const scoredText = uploaded > scored
    ? `${fmt(scored)} of your ${fmt(uploaded)} uploaded hands could be scored.`
    : `${fmt(scored)} uploaded ${scored === 1 ? 'hand' : 'hands'} scored.`;
  return `${scoredText} The trend starts at ${need} scored hands.`;
}

function gtoChart(trend, { source, range, counts, grading = false }) {
  const sourceTab = (id, label, n) => `<button type="button" role="tab" class="gto-seg${source === id ? ' is-on' : ''}" data-leaks-source="${id}" aria-selected="${source === id}">${safe(label)} <small>${fmt(n)}</small></button>`;
  const rangeTab = (n) => `<button type="button" class="gto-range${range === n ? ' is-on' : ''}" data-leaks-range="${n}" aria-pressed="${range === n}">${n ? n : 'All'}</button>`;
  const up = (trend.change ?? 0) >= 0;
  const need = source === 'app' ? 5 : 15;
  return `<section class="panel gto-panel" aria-labelledby="gto-title">
    <div class="gto-head">
      <div>
        <h2 id="gto-title">Decision score</h2>
        ${trend.enough ? `<p class="gto-quote"><strong>${trend.current.toFixed(1)}</strong>
          ${trend.change == null ? '' : `<span class="gto-change ${up ? 'is-up' : 'is-down'}">${up ? '▲' : '▼'} ${pts(trend.change)} since ${trend.unit === 'hands' ? 'hand' : 'decision'} ${fmt(trend.points[0].i)}</span>`}
          <small>Last ${fmt(trend.span)} scored ${safe(trend.unit)}${source === 'app' ? ` · ${trend.lostPer100.toFixed(1)} BB EV loss / 100` : ''}</small></p>` : ''}
      </div>
      <div class="gto-controls">
        <div class="gto-segs" role="tablist" aria-label="Which hands">${sourceTab('app', 'In app', counts.decisions)}${sourceTab('uploaded', 'Uploaded', counts.uploaded)}</div>
        ${trend.enough ? `<div class="gto-ranges" role="group" aria-label="How far back">${RANGES.map(rangeTab).join('')}</div>` : ''}
      </div>
    </div>
    ${trend.enough
    ? `<div class="gto-chart ${up ? 'is-up' : 'is-down'}">${chartSvg(trend)}</div>
       ${source === 'uploaded' ? `<p class="lesson-proof">${fmt(trend.graded)} of ${fmt(counts.uploaded)} hands could be scored. What the score rests on: ${fmt(trend.scored - trend.estimates)} solver ${trend.scored - trend.estimates === 1 ? 'match' : 'matches'} and ${fmt(trend.estimates)} ${trend.estimates === 1 ? 'estimate' : 'estimates'}.</p>` : ''}
       ${rules(trend)}`
    : `<div class="gto-none"><p>${source === 'app'
      ? `The chart starts after ${need} graded decisions in the trainer. You have ${fmt(trend.total)}.`
      : grading ? 'Checking supported hands…' : uploadedShortfall(trend.total, counts.uploaded, need)}</p></div>`}
  </section>`;
}

const STREET_NAME = { preflop: 'Preflop', flop: 'Flop', turn: 'Turn', river: 'River' };

/** Hands bookmarked from the hand analysis: each can be played again or removed. Hidden when empty. */
function bookmarkList(bookmarks = []) {
  if (!bookmarks.length) return '';
  const row = (b) => {
    const played = b.played && b.best && b.played !== b.best ? `You: ${b.played} · Best: ${b.best}` : b.played ? `You: ${b.played}` : '';
    return `<li class="bookmark-row">
      <span class="bookmark-cards">${safe(b.hand)}</span>
      <span class="bookmark-text"><b>${safe(b.title)} · ${safe(STREET_NAME[b.street] ?? b.street)}</b>${b.board ? `<small>Board ${safe(b.board)}</small>` : ''}${played ? `<small class="tone-${safe(b.tone)}">${safe(played)}</small>` : ''}</span>
      <button type="button" class="button button-muted" data-leaks-command="play-bookmark" data-bookmark="${safe(b.key)}">Play</button>
      <button type="button" class="bookmark-remove" data-leaks-command="remove-bookmark" data-bookmark="${safe(b.key)}" aria-label="Remove bookmark" title="Remove bookmark">${icon('close', 15)}</button>
    </li>`;
  };
  return `<section class="panel leaks-panel bookmarks-panel" aria-labelledby="bookmarks-title">
    <h2 id="bookmarks-title">${icon('bookmark', 17)} Bookmarked hands</h2>
    <ul class="bookmark-list">${bookmarks.map(row).join('')}</ul>
  </section>`;
}

/**
 * The My game tab.
 * @param {object} view
 * @param {{app:number, uploaded:number, decisions:number}} view.counts
 * @param {object[]} view.leaks       `highLevelLeaks()`, biggest first.
 * @param {object} view.trend         `gtoTrend()` for the chosen source and range.
 * @param {'app'|'uploaded'} view.source
 * @param {number} view.range         Last N decisions or hands; 0 for all.
 * @param {string} [view.account]     The account button's HTML.
 * @param {object[]} [view.bookmarks] Hands bookmarked from the hand analysis, newest first.
 * @param {string} [view.importArea]  The hand-history uploader, when open.
 * @param {object} [view.review]      Whether one uploaded hand is ready to review: `{ state, count }`.
 * @param {object} [view.gate]        `handGate()`: until it unlocks, leaks and the score chart stay hidden.
 */
export function renderLeaksHome({ counts, leaks, trend, source, range, account = '', bookmarks = [], importArea = '', importOpen = false, grading = false, active, notice, older, planned = null, gate = null, review = null, progress = null }) {
  const played = counts.app + counts.uploaded + counts.decisions;
  if (gate && !gate.unlocked) return renderLockedHome({ gate, account, bookmarks, importArea, importOpen, notice, review });
  return `<div class="leaks-page">
    <header class="leaks-header">
      <h1>My game</h1>
      <div class="leaks-header-actions">
        ${played || importOpen ? `<button type="button" class="button button-muted" data-leaks-command="import" aria-expanded="${importOpen}">${icon(importOpen ? 'close' : 'upload', 16)} <span>${importOpen ? 'Close' : 'Import hands'}</span></button>` : ''}
        ${account}
      </div>
    </header>
    ${importOpen ? `<div class="leaks-import">${importArea}</div>` : ''}
    ${notice && !importOpen ? `<div class="lesson-notice" role="status">${safe(notice)}</div>` : ''}
    ${grading && leaks.length ? '<p class="lesson-proof" role="status">Still checking hands. Your recommendations may change.</p>' : ''}
    ${older ? '<p class="lesson-proof">Reimport older files to score decisions with their original pot and price.</p>' : ''}
    ${leaks.length ? lessonCard(leaks[0], active, planned, planned === leaks[0].id ? progress : null) : importOpen ? '' : emptyLeaks(counts, grading)}
    ${played ? `<div class="leaks-counts">
      <span>Hands uploaded <b>${fmt(counts.uploaded)}</b></span>
      <span>Hands played in app <b>${fmt(counts.app)}</b></span>
    </div>` : ''}
    ${moreLessons(leaks.slice(1, 3))}
    ${played ? gtoChart(trend, { source, range, counts, grading }) : ''}
    ${bookmarkList(bookmarks)}
    ${importOpen ? '' : '<p class="leaks-privacy">Hand histories stay on this device. A small sample is a starting point for review.</p>'}
  </div>`;
}

/** My game before there are enough hands: progress toward the unlock, and no reads of your play yet. */
function renderLockedHome({ gate, account, bookmarks, importArea, importOpen, notice, review }) {
  return `<div class="leaks-page">
    <header class="leaks-header">
      <h1>My game</h1>
      <div class="leaks-header-actions">
        ${importOpen ? `<button type="button" class="button button-muted" data-leaks-command="import" aria-expanded="true">${icon('close', 16)} <span>Close</span></button>` : ''}
        ${account}
      </div>
    </header>
    ${importOpen ? `<div class="leaks-import">${importArea}</div>` : ''}
    ${notice && !importOpen ? `<div class="lesson-notice" role="status">${safe(notice)}</div>` : ''}
    ${importOpen ? '' : renderLockedLeaks(gate, review)}
    ${bookmarkList(bookmarks)}
    ${importOpen ? '' : '<p class="leaks-privacy">Hand histories stay on this device.</p>'}
  </div>`;
}

/** Crosshair and tooltip for the chart, from a pointer over it. Returns false when not over one. */
export function gtoChartHover(event) {
  const plot = event.target?.closest?.('[data-gto-plot]');
  if (!plot) return false;
  const cross = plot.querySelector('.gto-cross');
  const dot = plot.querySelector('.gto-dot');
  const tip = plot.querySelector('.gto-tip');
  if (event.type === 'pointerleave') { cross.hidden = dot.hidden = tip.hidden = true; return true; }
  const points = JSON.parse(plot.dataset.points || '[]');
  if (!points.length) return true;
  const box = plot.getBoundingClientRect();
  const frac = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
  const k = Math.round(frac * (points.length - 1));
  const [i, value] = points[k];
  const lo = Number(plot.dataset.lo);
  const hi = Number(plot.dataset.hi);
  const left = points.length === 1 ? 50 : (k / (points.length - 1)) * 100;
  const top = 100 - ((value - lo) / (hi - lo)) * 100;
  cross.style.left = `${left}%`;
  dot.style.left = `${left}%`;
  dot.style.top = `${top}%`;
  const unit = plot.dataset.unit === 'hands' ? 'Hand' : 'Decision';
  tip.textContent = `${unit} ${i.toLocaleString()} · ${value.toFixed(1)}`;
  tip.style.left = `${Math.max(12, Math.min(88, left))}%`;
  cross.hidden = dot.hidden = tip.hidden = false;
  return true;
}
