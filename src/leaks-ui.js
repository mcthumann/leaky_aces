/**
 * @module leaks-ui
 * The "My game" tab: how much you have played, your biggest leaks in plain words, a button that
 * opens the Coach on just those leaks, and a stock-style chart of how close to GTO you have been.
 *
 * Pure HTML from `leak-report.js`. Controls use `data-leaks-*` attributes that `app.js` routes.
 */
import { coachAvatar } from './coach-ui.js';
import { icon, safe } from './ui.js';

const RANGES = [50, 100, 250, 0];
const fmt = (n) => Number(n ?? 0).toLocaleString();
const pts = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}`;

function countTile(label, value, note, extra = '') {
  return `<div class="leaks-count">
    <span class="leaks-count-label">${safe(label)}</span>
    <strong class="leaks-count-value">${fmt(value)}</strong>
    <span class="leaks-count-note">${note}</span>${extra}
  </div>`;
}

function leakList(leaks) {
  return `<ol class="leaks-list">${leaks.map((leak, i) => `<li class="leaks-item">
    <span class="leaks-rank" aria-hidden="true">${i + 1}</span>
    <div class="leaks-text">
      <span class="leaks-theme">${safe(leak.title)}</span>
      <h3>${safe(leak.headline)}</h3>
      <p>${safe(leak.why)}</p>
      ${leak.evidence ? `<p class="leaks-evidence">${safe(leak.evidence)}</p>` : ''}
    </div>
  </li>`).join('')}</ol>`;
}

function emptyLeaks({ app, uploaded, decisions }) {
  const played = app + uploaded + decisions;
  return `<div class="leaks-empty">
    <p><b>${played ? 'No clear leaks yet.' : 'Nothing to go on yet.'}</b> ${played
    ? 'Your play so far is close enough to the solver, or there are not enough hands in any one spot to be sure. Keep playing and this fills in.'
    : 'Play some hands here or upload your hand histories, and your biggest leaks show up here in plain words.'}</p>
    <div class="leaks-empty-actions">
      <button type="button" class="button button-primary" data-mode="hand">${icon('hand', 16)} Play hands</button>
      <button type="button" class="button button-muted" data-leaks-command="import">${icon('upload', 16)} Upload hands</button>
    </div>
  </div>`;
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
    <p>Every decision is graded against the solver by the expected value (EV) it gives up, as a share of the pot. A decision that costs nothing scores 100, and the score falls in a straight line to 0 at a tenth of the pot lost or more. The line is the average score over your previous ${trend.window} ${trend.source === 'app' ? 'graded decisions' : 'uploaded hands'}.</p>
    <p>${trend.source === 'app'
    ? 'In the trainer, the loss is the one shown after each decision. Where the strategy has no EV to compare, a strong play counts 100, a mixed one 50 and a miss 0.'
    : 'Uploaded hands are replayed decision by decision through the same engine: opening, defending, 3-betting and facing 3-bets preflop from the solver packs, and the flop c-bet or defense and the turn barrel from solves or estimates. A raise counts at the strategy\'s main size.'}</p>
    <p>bb lost per 100 is the EV given up per 100 ${trend.unit} in the range shown.</p>
  </details>`;
}

function gtoChart(trend, { source, range, counts, grading = false }) {
  const sourceTab = (id, label, n) => `<button type="button" role="tab" class="gto-seg${source === id ? ' is-on' : ''}" data-leaks-source="${id}" aria-selected="${source === id}">${safe(label)} <small>${fmt(n)}</small></button>`;
  const rangeTab = (n) => `<button type="button" class="gto-range${range === n ? ' is-on' : ''}" data-leaks-range="${n}" aria-pressed="${range === n}">${n ? n : 'All'}</button>`;
  const up = (trend.change ?? 0) >= 0;
  const need = source === 'app' ? 5 : 15;
  return `<section class="panel gto-panel" aria-labelledby="gto-title">
    <div class="gto-head">
      <div>
        <h2 id="gto-title">Closeness to GTO</h2>
        ${trend.enough ? `<p class="gto-quote"><strong>${trend.current.toFixed(1)}</strong>
          <span class="gto-change ${up ? 'is-up' : 'is-down'}">${up ? '▲' : '▼'} ${pts(trend.change)}</span>
          <small>last ${fmt(trend.span)} ${safe(trend.unit)} · ${trend.lostPer100.toFixed(1)} bb lost per 100</small></p>` : ''}
      </div>
      <div class="gto-controls">
        <div class="gto-segs" role="tablist" aria-label="Which hands">${sourceTab('app', 'In app', counts.decisions)}${sourceTab('uploaded', 'Uploaded', counts.uploaded)}</div>
        <div class="gto-ranges" role="group" aria-label="How far back">${RANGES.map(rangeTab).join('')}</div>
      </div>
    </div>
    ${trend.enough
    ? `<div class="gto-chart ${up ? 'is-up' : 'is-down'}">${chartSvg(trend)}</div>
       ${rules(trend)}`
    : `<div class="gto-none"><p>${source === 'app'
      ? `The chart starts after ${need} graded decisions in the trainer. You have ${fmt(trend.total)}.`
      : grading ? 'Grading your uploaded hands against the solver…' : trend.total ? `The chart starts after ${need} graded uploaded hands. You have ${fmt(trend.graded)}.` : 'Upload your hand histories to see how close to GTO your real games are.'}</p>
      ${source === 'app' ? '<button type="button" class="button button-muted" data-mode="hand">Play hands</button>' : '<button type="button" class="button button-muted" data-leaks-command="import">Upload hands</button>'}</div>`}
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
 */
export function renderLeaksHome({ counts, leaks, trend, source, range, account = '', bookmarks = [], importArea = '', importOpen = false, grading = false }) {
  const shown = leaks.slice(0, 3);
  return `<div class="leaks-page">
    <header class="leaks-header">
      <h1>My game</h1>
      <div class="leaks-header-actions">
        <button type="button" class="button button-muted" data-leaks-command="import" aria-expanded="${importOpen}">${icon('upload', 16)} <span>Upload hands</span></button>
        ${account}
      </div>
    </header>
    ${importOpen ? `<div class="leaks-import">${importArea}</div>` : ''}
    <section class="leaks-counts" aria-label="Hands played">
      ${countTile('Hands played in app', counts.app, `${fmt(counts.decisions)} graded ${counts.decisions === 1 ? 'decision' : 'decisions'}`)}
      ${countTile('Hands uploaded', counts.uploaded, counts.uploaded ? `from ${safe(counts.sites || 'your hand histories')}` : '<button type="button" class="leaks-link" data-leaks-command="import">Upload your hand histories</button>')}
    </section>
    <section class="panel leaks-panel" aria-labelledby="leaks-title">
      <h2 id="leaks-title">Your biggest leaks</h2>
      ${shown.length ? `${leakList(shown)}
      <button type="button" class="leaks-cta" data-leaks-command="coach">
        ${coachAvatar(40)}
        <span><b>Work on my leaks</b><small>The Coach takes you through ${shown.length === 1 ? 'this leak' : `these ${shown.length} leaks`} with your own spots</small></span>
        ${icon('chevron', 18)}
      </button>` : emptyLeaks(counts)}
    </section>
    ${gtoChart(trend, { source, range, counts, grading })}
    ${bookmarkList(bookmarks)}
    <p class="leaks-privacy">Your hands stay on this device. Leaks need a few hands in the same spot before they show.</p>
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
