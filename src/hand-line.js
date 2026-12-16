// One read-only history view. Actual hands are passed only the visible log.
// Daily and 50/50 spots carry the hand that led to them (spot.handLog). A spot
// without one has its earlier streets estimated from the pot, and says so.
import { dailyActionLog } from './daily-puzzles.js';
import { icon, number, safe, titleCase } from './ui.js';

const suits = { h: '♥', d: '♦', c: '♣', s: '♠' };
const cards = (list = []) => list.map(([rank, suit]) =>
  `<span class="hl-card hl-${safe(suit)}">${rank === 'T' ? '10' : safe(rank)}${suits[suit] ?? ''}</span>`).join('');

export function historyControl(content, label = 'History') {
  if (!content) return '';
  return `<div class="history-peek">
    <button type="button" class="history-handle" data-hand-line aria-haspopup="dialog" aria-label="Show hand history">${icon('history', 16)}<span>${safe(label)}</span></button>
    <dialog class="hl-dialog" aria-label="Hand history">
      <header><strong>Hand history</strong><button type="button" data-close-line aria-label="Close hand history">${icon('close', 20)}</button></header>
      <div class="hl-body">${content}</div>
    </dialog>
  </div>`;
}

function actionText(e) {
  const amount = e.amount > 0 ? ` ${number(e.amount)} BB` : '';
  const verb = (word) => e.isHero ? word : word + 's';
  if (e.type === 'fold') return verb('fold');
  if (e.type === 'check') return verb('check');
  if (e.type === 'call') return `${verb(e.label === 'Limp' ? 'limp' : 'call')}${amount}${e.label === 'All-in' ? ' all-in' : ''}`;
  if (e.type === 'bet') {
    const share = e.amount > 0 && e.pot > e.amount ? ` · ${Math.round(100 * e.amount / (e.pot - e.amount))}% pot` : '';
    return `${verb(e.label?.startsWith('All-in') ? 'shove' : 'bet')}${amount}${share}`;
  }
  // The log amount is the chips added. The label holds the full raise-to
  // amount, including any blind or earlier wager on this street.
  if (e.type === 'raise' || e.type === 'all-in') {
    const target = e.to ?? e.label?.match(/([0-9]+(?:\.[0-9]+)?)\s*(?:BB)?$/)?.[1];
    const raise = verb(e.label?.match(/^\d+-bet/)?.[0] ?? (e.label?.startsWith('All-in') ? 'shove' : 'raise'));
    return target ? `${raise} to ${number(target)} BB` : `${raise}${amount ? ' by' + amount : ''}`;
  }
  return e.label ?? e.type;
}

function moveHtml(move) {
  if (move.folds) return `<span class="hl-folds">${safe(move.folds.join(', '))} ${move.folds.length === 1 ? 'folds' : 'fold'}</span>`;
  if (move.type === 'result') return `<strong class="hl-result">${safe(move.label)}</strong>`;
  return `<span class="hl-move${move.isHero ? ' hl-you' : ''}"><b>${move.isHero ? 'You' : safe(move.position)}</b> ${safe(actionText(move))}${move.auto ? ' (auto)' : ''}</span>`;
}

function streetHtml({ name, board, pot, moves }) {
  return `<section class="hl-street">
    <div class="hl-heading"><strong>${safe(titleCase(name))}</strong>${cards(board)}
      ${pot > 0 ? `<span class="hl-pot">Pot ${number(pot)} BB</span>` : ''}
    </div>
    <div class="hl-moves">${moves.map(moveHtml).join('<span class="hl-arrow" aria-hidden="true">→</span>') || (name === 'preflop' ? 'Blinds posted · 0.5 / 1 BB' : 'No action yet')}</div>
  </section>`;
}

function handHeading(spot, title) {
  return `<div class="hl-player">${title ? `<strong>${safe(title)}</strong>` : ''}
    ${cards(spot.heroCards)}<b>You · ${safe(spot.heroPosition)}</b>
    ${spot.effectiveStack > 0 ? `<span>${number(spot.effectiveStack)} BB effective</span>` : ''}
  </div>`;
}

function priceLine(spot) {
  if (!spot?.pot) return '';
  const price = spot.spotType === 'rfi' ? 'First in' : spot.toCall > 0
    ? `${number(Math.min(spot.toCall, spot.effectiveStack ?? spot.toCall))} BB to call` : 'Free to check';
  return `<div class="hl-price"><span>Pot ${number(spot.pot)} BB</span><b>${price}</b></div>`;
}

export function renderHandLine(log, { spot, title, modeled = false, heading } = {}) {
  const streets = [{ name: 'preflop', pot: 1.5, moves: [] }];
  for (const e of log) {
    if (e.type === 'deal') {
      streets.push({ name: e.street, board: e.cards.slice(e.street === 'flop' ? 0 : -1), pot: e.pot, moves: [] });
      continue;
    }
    if (e.type === 'blind' || (!e.position && e.type !== 'result')) continue;
    const moves = streets.at(-1).moves;
    if (e.type === 'fold' && !e.isHero) {
      if (!moves.at(-1)?.folds) moves.push({ folds: [] });
      moves.at(-1).folds.push(e.position);
    } else moves.push(e);
  }
  return `<div class="hl-line">
    ${heading ?? (spot ? handHeading(spot, title) : '')}
    ${modeled ? '<div class="hl-note">Earlier bets estimated from the pot</div>' : ''}
    ${streets.map(streetHtml).join('')}
    ${priceLine(spot)}
  </div>`;
}

const estimated = (spot) => spot.street !== 'preflop' && !spot.handLog;

export function puzzleLine(spot) {
  return renderHandLine(dailyActionLog(spot), { spot, modeled: estimated(spot) });
}

export function pairHistory(deal) {
  const [a, b] = deal.tables.map((t) => t.spot);
  if (a.heroPosition !== b.heroPosition || a.opponentPosition !== b.opponentPosition) {
    return [a, b].map((spot, i) => renderHandLine(dailyActionLog(spot), { spot, title: `Table ${i + 1}` })).join('');
  }
  // Public action is shared in card-only comparisons. Don't make readers
  // compare two identical timelines to find out whether a bet changed.
  const heading = `<div class="hl-pair">${[a,b].map((s, i) => `<span>Table ${i + 1} ${cards(s.heroCards)}</span>`).join('')}</div>
    <div class="hl-shared">Both tables · You in ${safe(a.heroPosition)} · ${number(a.effectiveStack)} BB effective</div>`;
  return renderHandLine(dailyActionLog(a), { spot: a, heading, modeled: estimated(a) });
}

// Imported records retain selected decision points, not an entire betting log.
// Use only the observed action here. Never graft the curriculum onto an import.
export function studyLine(spot, line) {
  const description = spot.importedDecision ? line : line ?? (spot.graphNodeId ? spot.description : '');
  return `<div class="hl-line">${handHeading(spot)}
    ${spot.importedDecision ? '<div class="hl-note">Recorded decision · Partial history</div>' : ''}
    <section class="hl-street"><div class="hl-heading"><strong>${safe(titleCase(spot.street))}</strong>${cards(spot.board)}</div>
      ${description ? `<div class="hl-moves">${safe(description)}</div>` : ''}
    </section>${priceLine(spot)}</div>`;
}
