// Challenges describe public drills only. Rebuild both tables from the bundled
// templates and solver packs. Never deserialize a spot, EV or verdict from a URL.
import { FIFTY_TEMPLATES, FIFTY_DEPTHS, callersOf, changeOf, clearRead, lineSpot, withSeats, pairKey, playLabel } from './fifty-fifty.js';
import { buildSpotFromGraphNode } from './knowledge-graph.js';
import { updateSpot } from './game.js';
import { DECK, POSITIONS } from './ranges.js';
import { hashString } from './daily-puzzles.js';

const actions = ['fold', 'check', 'call', 'bet', 'raise', 'all-in'];
const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const streets = ['flop', 'turn', 'river'];

// v1 preflop tables: depth, seats at table, hero, opener, any callers, cards.
// Postflop tables already exist in the packs, including their full betting lines.
function tableCode({ spot: s }) {
  const cards = s.heroCards.map(c => letters[DECK.indexOf(c)]).join('');
  if (s.board.length) return hashString(s.id).toString(36) + cards;
  const positions = [s.heroPosition, s.opponentPosition, ...callersOf(s)];
  return FIFTY_DEPTHS.indexOf(s.stackDepth) + String(s.players) + positions.map(p => POSITIONS.indexOf(p)).join('') + cards;
}

// A compatibility check, not authentication. Don't silently deal another hand
// or grade against a changed model after the site updates.
function modelId(deal) {
  return hashString(JSON.stringify([deal.plays.map(p => deal.labels[p]), ...deal.tables.map(({ spot: s, result }) => [
    s.id, s.heroCards, s.board, s.stackDepth, s.effectiveStack, s.players, s.heroPosition, s.opponentPosition,
    s.activePositions, s.pot, s.toCall, s.handLog?.map(e => [e.street, e.position, e.type, e.amount, e.to]),
    result.actions.map(a => [a.id, a.size, a.frequency, a.ev]),
  ])])).toString(36);
}

export function pairCode(deal) {
  const kind = deal.tables[0].spot.board.length ? deal.tables[0].spot.street : deal.nodeId;
  return ['1', kind, ...deal.tables.map(tableCode), deal.plays.map(p => actions.indexOf(p)).join(''), modelId(deal)].join('.');
}

function preflopSpot(template, code) {
  if (!/^[012][69]\d{2,4}[A-Za-z]{2}$/.test(code)) return null;
  const [hero, opener, ...callers] = [...code.slice(2, -2)].map(i => POSITIONS[i]);
  const cards = [...code.slice(-2)].map(c => DECK[letters.indexOf(c)]);
  const players = Number(code[1]);
  const base = buildSpotFromGraphNode(template.nodeId, FIFTY_DEPTHS[code[0]]);
  if (players !== base.players && !template.tableSizes?.includes(players)) return null;
  if (template.heroSeats && !template.heroSeats.includes(hero)) return null;
  if (template.openerSeats && !template.openerSeats.includes(opener)) return null;
  if (template.pairs && !template.pairs.some(([h, o]) => h === hero && o === opener)) return null;
  const spot = template.lines ? lineSpot(base, hero, opener, callers)
    : template.heroSeats || template.openerSeats || template.pairs ? withSeats(base, { hero, opener }) : base;
  if (!spot || cards[0] === cards[1]) return null;
  const updated = updateSpot(spot, { players, heroCards: cards });
  return tableCode({ spot: updated }) === code ? updated : null;
}

function findTables(groups, street, left, right) {
  for (const group of groups) {
    if (group.street !== street) continue;
    for (const pool of group.pairs ?? [group.tables]) {
      const a = pool.find(t => tableCode(t) === left);
      if (!a) continue;
      const b = pool.find(t => tableCode(t) === right);
      if (b) return { tables: [a, b], nodeId: group.nodeId, change: group.pairs ? { kind: 'line' } : { kind: 'hand', cards: [1] } };
    }
  }
  return null;
}

export async function replayPair(code, { loadPreflop, solve, loadGroups }) {
  if (!code || code.length > 96) return null;
  const parts = code.split('.');
  const [version, kind, left, right, choices] = parts;
  if (version !== '1' || parts.length !== 6 || left === right || !/^[0-5]{2}$/.test(choices) || choices[0] >= choices[1]) return null;
  const plays = [...choices].map(i => actions[i]);
  let pair;
  if (streets.includes(kind)) {
    pair = findTables(await loadGroups(kind), kind, left, right);
  } else {
    const template = FIFTY_TEMPLATES.find(t => t.nodeId === kind);
    if (!template) return null;
    const spots = [left, right].map(id => preflopSpot(template, id));
    if (spots.includes(null)) return null;
    await Promise.all(spots.map(s => loadPreflop(s.stackDepth, s.players)));
    const tables = spots.map(spot => {
      const result = solve(spot);
      return { spot, result, ...clearRead(result) };
    });
    pair = { tables, nodeId: kind, change: changeOf(...spots) };
  }
  if (!pair?.change || !pair.tables.every(t => plays.includes(t.family))) return null;
  const [a, b] = pair.tables;
  const deal = { ...pair, key: pairKey(a.spot, b.spot), same: a.family === b.family, plays };
  // Original labels are generated before the dealer shuffles the two seats.
  for (const { result, spot } of pair.tables) {
    deal.labels = Object.fromEntries(plays.map(p => [p, playLabel(result, p, spot)]));
    if (pairCode(deal) === code) return deal;
  }
  return null;
}

// Keep the two button indexes from giving away the answer in a pasted
// link. This tag is spoiler protection only. Anyone with the link can compare.
export const pickTag = (code, indexes) => hashString(code + ':' + indexes).toString(36);
export function readPickTag(code, tag) {
  return ['00', '01', '10', '11'].find(indexes => pickTag(code, indexes) === tag) ?? null;
}
