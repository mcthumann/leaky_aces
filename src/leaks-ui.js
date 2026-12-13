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
    ${ticks.map((v) => `<span class="gto-tick" style="top:${(100 - ((v - lo) / (hi - lo)) * 100).toFixed(2)}%"><i>${v}%</i></span>`).join('')}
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

function chartTable(trend) {
  const every = Math.max(1, Math.ceil(trend.points.length / 12));
  const rows = trend.points.filter((_, k) => k % every === 0 || k === trend.points.length - 1);
  return `<details class="gto-table"><summary>Show as a table</summary><table>
    <thead><tr><th scope="col">${trend.unit === 'hands' ? 'Hand' : 'Decision'}</th><th scope="col">Closeness to GTO</th></tr></thead>
    <tbody>${rows.map((p) => `<tr><td>${fmt(p.i)}</td><td>${p.value.toFixed(1)}%</td></tr>`).join('')}</tbody>
  </table></details>`;
}

function gtoChart(trend, { source, range, counts }) {
  const sourceTab = (id, label, n) => `<button type="button" role="tab" class="gto-seg${source === id ? ' is-on' : ''}" data-leaks-source="${id}" aria-selected="${source === id}">${safe(label)} <small>${fmt(n)}</small></button>`;
  const rangeTab = (n) => `<button type="button" class="gto-range${range === n ? ' is-on' : ''}" data-leaks-range="${n}" aria-pressed="${range === n}">${n ? n : 'All'}</button>`;
  const up = (trend.change ?? 0) >= 0;
  const explain = source === 'app'
    ? `Each point is the share of your previous ${trend.window} graded decisions that the solver also plays.`
    : `Each point is how closely your action frequencies over the previous ${trend.window} uploaded hands match the solver's, spot by spot.`;
  const need = source === 'app' ? 5 : 15;
  return `<section class="panel gto-panel" aria-labelledby="gto-title">
    <div class="gto-head">
      <div>
        <h2 id="gto-title">Closeness to GTO</h2>
        ${trend.enough ? `<p class="gto-quote"><strong>${trend.current.toFixed(1)}%</strong>
          <span class="gto-change ${up ? 'is-up' : 'is-down'}">${up ? '▲' : '▼'} ${pts(trend.change)} pts</span>
          <small>over the last ${fmt(trend.span)} ${safe(trend.unit)}</small></p>` : ''}
      </div>
      <div class="gto-controls">
        <div class="gto-segs" role="tablist" aria-label="Which hands">${sourceTab('app', 'In app', counts.decisions)}${sourceTab('uploaded', 'Uploaded', counts.uploaded)}</div>
        <div class="gto-ranges" role="group" aria-label="How far back">${RANGES.map(rangeTab).join('')}</div>
      </div>
    </div>
    ${trend.enough
    ? `<div class="gto-chart ${up ? 'is-up' : 'is-down'}">${chartSvg(trend)}</div>
       <p class="gto-explain">${safe(explain)} High ${trend.high.toFixed(0)}%, low ${trend.low.toFixed(0)}%.</p>
       ${chartTable(trend)}`
    : `<div class="gto-none"><p>${source === 'app'
      ? `The chart starts after ${need} graded decisions in the trainer. You have ${fmt(trend.total)}.`
      : trend.total ? `The chart needs at least ${need} uploaded hands with repeat spots. You have ${fmt(trend.total)}.` : 'Upload your hand histories to see how close to GTO your real games are.'}</p>
      ${source === 'app' ? '<button type="button" class="button button-muted" data-mode="hand">Play hands</button>' : '<button type="button" class="button button-muted" data-leaks-command="import">Upload hands</button>'}</div>`}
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
 * @param {string} [view.importArea]  The hand-history uploader, when open.
 */
export function renderLeaksHome({ counts, leaks, trend, source, range, account = '', importArea = '', importOpen = false }) {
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
    ${gtoChart(trend, { source, range, counts })}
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
  tip.textContent = `${unit} ${i.toLocaleString()} · ${value.toFixed(1)}%`;
  tip.style.left = `${Math.max(12, Math.min(88, left))}%`;
  cross.hidden = dot.hidden = tip.hidden = false;
  return true;
}
