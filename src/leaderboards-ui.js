/**
 * @module leaderboards-ui
 * The Leaderboard tab: one tile per board (today's Daily, Preflop streak, Postflop streak, 50/50
 * streak) with your number on it, then the chosen board as a podium and a ranked list. Your row is
 * always on screen, with the points you need to pass the next player.
 */
import { icon, safe } from './ui.js';

export const BOARD_TABS = [
  { id: 'daily', label: 'Daily', icon: 'trophy', unit: 'of 1000 pts' },
  { id: 'preflop', label: 'Preflop', icon: 'cards', unit: 'best streak' },
  { id: 'postflop', label: 'Postflop', icon: 'chart', unit: 'best streak' },
  { id: 'fifty', label: '50/50', icon: 'split', unit: 'pairs in a row' },
];

export function flameSvg(size = 13) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2c1 3.5-1.5 5.2-1.5 8 0 1.4 1 2.5 2.3 2.5 1.5 0 2.4-1.2 2.2-3 2.2 1.6 3.5 4.1 3.5 6.6A6.5 6.5 0 0 1 12 22.6 6.5 6.5 0 0 1 5.5 16c0-5.2 5.2-7.4 6.5-14Z"/></svg>`;
}

const TOP = 10;
const initial = (name) => safe((String(name || '?').trim()[0] || '?').toUpperCase());
const ghostRows = (n) => '<li class="lb-row is-ghost"><span></span><span></span><span></span></li>'.repeat(n);

function rowHtml(row, { gap = null, climb = 0, detached = false } = {}) {
  return `<li class="lb-row${row.me ? ' is-me' : ''}${detached ? ' is-detached' : ''}${climb > 0 ? ' is-climb' : ''}">
    <span class="lb-rank">${row.rank}</span>
    <span class="lb-name"><span class="lb-avatar" aria-hidden="true">${initial(row.name)}</span><span class="lb-name-text">${safe(row.name || 'Player')}</span>${row.me ? '<em>you</em>' : ''}${climb > 0 ? `<b class="lb-climb">▲${climb}</b>` : ''}</span>
    ${gap ? `<span class="lb-gap" title="Points to pass #${gap.rank}">+${gap.points} to #${gap.rank}</span>` : '<span></span>'}
    <span class="lb-score">${row.score}</span>
  </li>`;
}

function podiumHtml(rows, climb) {
  const slot = (rank) => {
    const row = rows.find((r) => r.rank === rank);
    if (!row) return `<div class="lb-step is-${rank} is-empty"><span class="lb-step-avatar"></span><span class="lb-step-block">${rank}</span></div>`;
    return `<div class="lb-step is-${rank}${row.me ? ' is-me' : ''}${row.me && climb > 0 ? ' is-climb' : ''}">
      ${rank === 1 ? `<span class="lb-crown" aria-hidden="true">${icon('trophy', 18)}</span>` : ''}
      <span class="lb-step-avatar">${initial(row.name)}</span>
      <span class="lb-step-name">${safe(row.name || 'Player')}</span>
      <span class="lb-step-score">${row.score}</span>
      <span class="lb-step-block">${rank}</span>
    </div>`;
  };
  return `<div class="lb-podium">${slot(2)}${slot(1)}${slot(3)}</div>`;
}

/** The chosen board: podium, ranks 4 and down, and your row pinned when it is further down. */
export function boardListHtml(board, { canSignIn = false, climb = 0, empty = '', posts = 'Your scores stay on this device until you join. Joining posts today’s Daily and your best streaks.' } = {}) {
  if (!board || board.status === 'loading') {
    return `<div class="lb-board is-loading" aria-busy="true">${podiumHtml([], 0)}<ol class="lb-list">${ghostRows(4)}</ol></div>`;
  }
  if (board.status !== 'ready') {
    return canSignIn
      ? `<div class="lb-empty is-guest"><small>${safe(posts)}</small><span class="lb-guest-actions"><button type="button" class="btn btn-primary" data-command="account-open">${icon('user', 15)} Join the leaderboard</button><button type="button" class="btn btn-ghost" data-command="share-challenge">${icon('share', 15)} Challenge a friend</button></span></div>`
      : `<div class="lb-empty" role="status">${icon('trophy', 26)}<span>Shared ranks unavailable</span><small>You can still play on this device.</small></div>`;
  }
  // The top 10, then your own row with your real place when you are further down.
  const rows = (board.rows ?? []).filter((r) => r.rank <= TOP);
  const me = board.mine ?? null;
  if (!rows.length && !me) return `<div class="lb-board">${podiumHtml([], 0)}${empty}</div>`;
  const above = me && me.rank > 1 ? (board.rows ?? []).filter((r) => r.rank < me.rank).sort((a, b) => b.rank - a.rank)[0] : null;
  const gap = above ? { rank: above.rank, points: Math.max(1, above.score - me.score + 1) } : null;
  const list = rows.filter((r) => r.rank > 3);
  const meShown = rows.some((r) => r.me);
  const listHtml = list.map((r) => rowHtml(r, r.me ? { gap, climb } : {})).join('')
    + (me && !meShown ? rowHtml(me, { gap, climb, detached: true }) : '');
  const total = board.total ?? rows.length;
  return `<div class="lb-board">
    ${podiumHtml(rows, climb)}
    ${me && me.rank <= 3 && gap ? `<p class="lb-chase">+${gap.points} <span>to #${gap.rank}</span></p>` : ''}
    ${listHtml ? `<ol class="lb-list">${listHtml}</ol>` : ''}
    ${total > 3 ? `<p class="lb-field">${me ? `#${me.rank} / ` : ''}${total}</p>` : ''}
  </div>`;
}

/**
 * The tab. `tiles`: { daily, preflop, postflop, fifty } each { value, rank, live } (live: a streak
 * running now). `daily`: { number, done, started, points, maxPoints, best: { number, points } }.
 */
export function leaderboardPageHtml({ tab, boards, tiles, daily, canSignIn, climb = 0 }) {
  const tileHtml = BOARD_TABS.map((t) => {
    const tile = tiles[t.id] ?? {};
    const value = Math.max(tile.value ?? 0, boards[t.id]?.mine?.score ?? 0);
    const sub = tile.rank ? `#${tile.rank} · ${t.unit}` : t.unit;
    return `<button type="button" role="tab" class="lb-tile is-${t.id}${t.id === tab ? ' is-active' : ''}${tile.live ? ' is-live' : ''}" data-command="board-tab" data-board-tab="${t.id}" aria-selected="${t.id === tab}" aria-label="${t.label}">
      <span class="lb-tile-head">${icon(t.icon, 14)}<span>${t.label}</span></span>
      <span class="lb-tile-value">${t.id !== 'daily' && tile.live ? flameSvg(15) : ''}${t.id === 'daily' && !daily.done ? '—' : value}</span>
      <span class="lb-tile-rank">${sub || '&nbsp;'}</span>
    </button>`;
  }).join('');

  const playCta = daily.done
    ? `<div class="lb-cta is-done"><span class="lb-cta-score"><strong>${daily.points}</strong><small>/${daily.maxPoints}</small></span><button type="button" class="btn btn-ghost" data-command="daily-show-summary">Results</button></div>`
    : `<button type="button" class="lb-cta lb-play" data-command="daily-play">${icon('trophy', 18)}<span>${daily.started ? 'Finish' : 'Play'} Daily #${daily.number}</span>${daily.remaining ? `<small class="daily-remaining">· ${daily.remaining} ${daily.started ? 'left' : 'hands'}</small>` : ''}${icon('chevron', 16)}</button>`;
  const selected = BOARD_TABS.find((t) => t.id === tab);
  const best = Math.max(tiles[tab]?.value ?? 0, boards[tab]?.mine?.score ?? 0);
  const current = tiles[tab]?.current ?? 0;
  const unit = tab === 'fifty' ? 'perfect pairs in a row' : 'streak points';
  const next = boards[tab]?.rows?.filter((r) => !r.me && r.rank < (boards[tab].mine?.rank ?? Infinity) && r.score >= best).sort((a, b) => b.rank - a.rank)[0];
  const target = next ? `Reach ${next.score + 1} to pass #${next.rank}.`
    : best ? `Aim for ${best + 1} ${unit}.`
    : tab === 'fifty' ? 'Get both tables right to start a streak.' : 'Make a correct decision to start a streak.';
  const beat = daily.best && !daily.done ? `<p class="lb-target">Your best is <b>${daily.best.points}</b>, from Daily #${daily.best.number}.</p>` : '';
  const rule = tab === 'fifty' ? 'A pair counts when both tables are right.' : 'Correct scores 1 point, or up to 3 with the best bet size. Defensible or Poor choice ends the streak.';
  const head = tab === 'daily' ? `${playCta}${beat}` : `<div class="lb-practice">
    <div><strong>Current ${current} · Best ${best}</strong>
      <small>${safe(target)}</small>
      <small>${rule}</small>
    </div>
    <button type="button" class="btn btn-primary" data-mode="${safe(tab)}">Play ${safe(selected.label)} ${icon('chevron', 15)}</button>
  </div>`;
  const empty = tab === 'daily' ? '' : `<div class="lb-empty is-inline">${flameSvg(22)}</div>`;

  return `<header class="room-header lb-header"><h1>${icon('trophy', 22)} Leaderboard</h1></header>
  <div class="lb-page">
    <div class="lb-tiles" role="tablist">${tileHtml}</div>
    ${head}
    <section class="panel lb-panel" aria-label="${safe(selected.label)} leaderboard">
      ${boardListHtml(boards[tab], { canSignIn, climb, empty })}
    </section>
  </div>`;
}
