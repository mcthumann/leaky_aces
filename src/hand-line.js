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

// Compact shorthand: one verb, the amount in BB without the unit. A raise
// amount is always the raise-to total, as in written hand histories.
function actionParts(e) {
  const amount = e.amount > 0 ? number(e.amount) : '';
  if (e.type === 'fold') return ['fold'];
  if (e.type === 'check') return ['check'];
  if (e.type === 'call') return e.label === 'All-in' ? ['all-in', amount] : [e.label === 'Limp' ? 'limp' : 'call', amount];
  if (e.type === 'bet') {
    const share = e.amount > 0 && e.pot > e.amount ? `${Math.round(100 * e.amount / (e.pot - e.amount))}%` : '';
    return [e.label?.startsWith('All-in') ? 'all-in' : 'bet', amount, share];
  }
  // The log amount is the chips added. The label holds the full raise-to
  // amount, including any blind or earlier wager on this street.
  if (e.type === 'raise' || e.type === 'all-in') {
    const target = e.to ?? e.label?.match(/([0-9]+(?:\.[0-9]+)?)\s*(?:BB)?$/)?.[1];
    const verb = e.label?.match(/^\d+-bet/)?.[0] ?? (e.type === 'all-in' || e.label?.startsWith('All-in') ? 'all-in' : 'raise');
    return [verb, target ? number(target) : amount];
  }
  return [e.label ?? e.type];
}

function moveHtml(move) {
  if (move.folds) return `<span class="hl-folds">${safe(move.folds.join(' '))} fold</span>`;
  if (move.type === 'result') return `<strong class="hl-result">${safe(move.label)}</strong>`;
  const [verb, amount, share] = actionParts(move);
  return `<span class="hl-move${move.isHero ? ' hl-you' : ''}"><b>${move.isHero ? 'You' : safe(move.position)}</b> ${safe(verb)}${amount ? ` <em>${safe(amount)}</em>` : ''}${share ? ` <small>${safe(share)}</small>` : ''}${move.auto ? ' <small>auto</small>' : ''}</span>`;
}

const streetNames = { preflop: 'Pre', flop: 'Flop', turn: 'Turn', river: 'River' };

function streetHtml({ name, board, pot, moves }) {
  return `<section class="hl-street">
    <div class="hl-heading"><strong title="${safe(titleCase(name))}">${safe(streetNames[name] ?? titleCase(name))}</strong>${cards(board)}
      ${pot > 0 && name !== 'preflop' ? `<span class="hl-pot">${number(pot)}</span>` : ''}
    </div>
    <div class="hl-moves">${moves.map(moveHtml).join('') || `<span class="hl-folds">${name === 'preflop' ? 'Blinds 0.5 / 1' : 'No action yet'}</span>`}</div>
  </section>`;
}

const stackText = (spot) => spot.effectiveStack > 0 ? `<span class="hl-stack">${number(spot.effectiveStack)} BB eff.</span>` : '';

function handHeading(spot, title) {
  return `<div class="hl-player">${title ? `<strong>${safe(title)}</strong>` : ''}
    ${cards(spot.heroCards)}<b>${safe(spot.heroPosition)}</b>${stackText(spot)}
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
  const same = JSON.stringify(dailyActionLog(a)) === JSON.stringify(dailyActionLog(b));
  if (!same || a.heroPosition !== b.heroPosition || a.opponentPosition !== b.opponentPosition) {
    return [a, b].map((spot, i) => renderHandLine(dailyActionLog(spot), { spot, title: `Table ${i + 1}` })).join('');
  }
  // Public action is shared in card-only comparisons. Don't make readers
  // compare two identical timelines to find out whether a bet changed.
  const heading = `<div class="hl-player hl-pair">${[a,b].map((s, i) => `<span><small>T${i + 1}</small>${cards(s.heroCards)}</span>`).join('')}
    <b>${safe(a.heroPosition)}</b>${stackText(a)}</div>`;
  return renderHandLine(dailyActionLog(a), { spot: a, heading, modeled: estimated(a) });
}

// Imported records retain selected decision points, not an entire betting log.
// Use only the observed action here. Never graft the curriculum onto an import.
export function studyLine(spot, line) {
  const description = spot.importedDecision ? line : line ?? (spot.graphNodeId ? spot.description : '');
  return `<div class="hl-line">${handHeading(spot)}
    ${spot.importedDecision ? '<div class="hl-note">Recorded decision · Partial history</div>' : ''}
    <section class="hl-street"><div class="hl-heading"><strong>${safe(streetNames[spot.street] ?? titleCase(spot.street))}</strong>${cards(spot.board)}</div>
      ${description ? `<div class="hl-moves">${safe(description)}</div>` : ''}
    </section>${priceLine(spot)}</div>`;
}
