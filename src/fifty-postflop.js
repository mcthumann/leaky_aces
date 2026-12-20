// 100 BB heads-up decisions from the offline b-inary solves. Group by the card
// that stays fixed so both tables have identical public information and ranges.
import { createSpot, updateSpot, legalActions } from './game.js';
import { createFlopPackProvider } from './flop-packs.js';
import { buildSolveRequest, readPicture } from './real-solver.js';
import { matchesSolverActions, REVIEW_EXPLOITABILITY_TARGET } from './solver-routing.js';
import { clearRead, orderPlays, pairKey, playLabel } from './fifty-fifty.js';
import { buildDailySpot, DAILY_PUZZLE_BANK, parseLine, withLine } from './daily-puzzles.js';
import { playLine } from './simulation.js';

export const LATE_PACK_URL = './data/solver-packs/fifty-postflop.json';
const TOPICS = {
  'flop-dry-cbet': 'fl-srp-hu-dry', 'flop-paired-cbet': 'fl-srp-hu-dry',
  'flop-wet-cbet': 'fl-srp-hu-wet', 'flop-monotone-cbet': 'fl-srp-hu-wet',
  'turn-overcard-barrel': 'tn-double-barrel', 'turn-draw-probe': null,
  'river-bluff-catch': 'rv-bluff-catch', 'river-thin-value': 'rv-thin-value',
  // More boards for the same lessons, on Daily lines whose ranges are already solved.
  'turn-brick-barrel-btn': 'tn-double-barrel', 'turn-paired-barrel-btn': 'tn-double-barrel',
  'turn-flush-card-co': 'tn-double-barrel', 'turn-probe-btn': null,
  'river-thin-value-btn': 'rv-thin-value', 'river-two-pair-btn': 'rv-thin-value',
  'river-showdown-co': 'rv-thin-value', 'river-flush-board-btn': 'rv-thin-value',
  // History pairs: the same board, cards and price, reached by two different lines.
  'river-lead-after-cbet': 'rv-bluff-catch', 'river-lead-after-delay': 'rv-bluff-catch',
  'river-bet-after-cbet': 'rv-bluff-catch', 'river-bet-after-delay': 'rv-bluff-catch',
};
export const postflopTopic = (id) => Boolean(id) && Object.values(TOPICS).includes(id);

const HISTORY_BOARD = ['Ks', '8h', '4c', '6d', '2s'];
const HISTORY_LEAD = { board: HISTORY_BOARD, heroCards: ['As', 'Qh'], heroPosition: 'CO', opponentPosition: 'BB', pot: 18.3, toCall: 7.5 };
const HISTORY_BET = { board: HISTORY_BOARD, heroCards: ['As', 'Qh'], heroPosition: 'BB', opponentPosition: 'CO', pot: 17.95, toCall: 7.15 };

// The hand that leads to each drill spot. Turn and river spots use the ranges solved for their
// line (tools/daily-ranges/build.mjs), most of them shared with a Daily puzzle on the same line.
export const FIFTY_LINES = {
  'flop-dry-cbet': { line: 'CO r3, BB c | BB x' },
  'flop-paired-cbet': { line: 'BTN r2.5, BB c | BB x' },
  'flop-wet-cbet': { line: 'BTN r2.5, BB c | BB x' },
  'flop-monotone-cbet': { line: 'BTN r2.5, BB c | BB x' },
  'turn-overcard-barrel': { line: 'CO r3, BB c | BB x, CO b2.15, BB c | BB x', ranges: 'daily-tn-overcard-aqs' },
  // Against a river lead after two called barrels the cutoff's range is mostly sets or air, and
  // nearly every hand has an obvious answer. Checking the turn back leaves the bluff-catchers.
  'river-bluff-catch': { line: 'CO r3, BB c | BB x, CO b2.15, BB c | BB x, CO x | BB b7.5', patch: { pot: 18.3, toCall: 7.5 }, ranges: 'fifty-river-bluff-catch' },
  'river-thin-value': { line: 'CO r3, BB c | BB x, CO b2.15, BB c | BB x, CO b5.6, BB c | BB x', ranges: 'daily-rs-thin-aq' },
  // Built from a Daily puzzle's spot and line (buildDailySpot), so they share its solved ranges.
  'turn-brick-barrel-btn': { daily: 'daily-tn-brick-set-btn' },
  'turn-paired-barrel-btn': { daily: 'daily-tn-paired-turn-btn' },
  'turn-flush-card-co': { daily: 'daily-tn-scare-card-co' },
  'turn-probe-btn': { daily: 'daily-tn-probe-flush-ip' },
  'river-thin-value-btn': { daily: 'daily-rs-thin-j9-btn' },
  'river-two-pair-btn': { daily: 'daily-rs-twopair-btn' },
  'river-showdown-co': { daily: 'daily-rs-sdv-check-a4' },
  'river-flush-board-btn': { daily: 'daily-rs-nut-flush-sizing' },
  // Only the history differs inside each pair: a flop c-bet and a checked turn, or a checked flop
  // and a delayed turn bet. Both reach the river with 10.8 BB in the pot and the same stacks, and
  // all four lines come from one solve of the flop, so each line's ranges are the only change.
  'river-lead-after-cbet': { base: 'river-bluff-catch', history: 'lead', patch: HISTORY_LEAD, line: 'CO r3, BB c | BB x, CO b2.15, BB c | BB x, CO x | BB b7.5', ranges: 'fifty-history-lead-cbet' },
  'river-lead-after-delay': { base: 'river-bluff-catch', history: 'lead', patch: HISTORY_LEAD, line: 'CO r3, BB c | BB x, CO x | BB x, CO b2.15, BB c | BB b7.5', ranges: 'fifty-history-lead-delay' },
  'river-bet-after-cbet': { base: 'river-bluff-catch', history: 'bet', patch: HISTORY_BET, line: 'CO r3, BB c | BB x, CO b2.15, BB c | BB x, CO x | BB x, CO b7.15', ranges: 'fifty-history-bet-cbet' },
  'river-bet-after-delay': { base: 'river-bluff-catch', history: 'bet', patch: HISTORY_BET, line: 'CO r3, BB c | BB x, CO x | BB x, CO b2.15, BB c | BB x, CO b7.15', ranges: 'fifty-history-bet-delay' },
};

/** A 50/50 drill spot with the hand that led to it. */
export function fiftyBase(id) {
  const drill = FIFTY_LINES[id];
  if (drill?.daily) {
    const puzzle = DAILY_PUZZLE_BANK.find((p) => p.id === drill.daily);
    if (!puzzle) throw new Error(`${id}: no Daily puzzle ${drill.daily}`);
    const { dailyPuzzleId, dailySlot, dailyConcept, dailyDifficulty, dailySizingFocus, title, description, ...spot } = buildDailySpot(puzzle);
    return { ...spot, id };
  }
  const base = updateSpot(createSpot(drill?.base ?? id), { players: 6, ...drill?.patch });
  return drill ? { ...withLine(base, drill.line, drill.ranges), id } : base;
}
// Public links select a known decision. Never take a deck, actions or a grade from the URL.
// Keep the pack's ranges for that first decision, then let the live hand play out normally.
const linkedDeals = {
  '65cc': { id: 'flop-monotone-cbet', heroCards: ['6c', '5c'], seed: 3 },
  as8c: { id: 'river-bet-after-cbet', heroCards: ['As', '8c'], seed: 25 },
};

export function linkedFullHand(key) {
  if (!Object.hasOwn(linkedDeals, key)) return null;
  const { id, heroCards, seed } = linkedDeals[key];
  const spot = updateSpot(fiftyBase(id), { heroCards: [...heroCards] });
  const hand = playLine({ ...spot, actions: parseLine(FIFTY_LINES[id].line), seed });
  hand.linkedSpot = { ...spot, mode: 'hand', handLog: [...hand.log] };
  hand.linkedKey = key;
  return hand;
}

const pick = (items, random) => items[Math.floor(random() * items.length)];

function lateResult(record, cards, spot) {
  const hand = record.hands[cards];
  if (!hand || !matchesSolverActions(hand, legalActions(spot))) return null;
  const { request, legal } = buildSolveRequest(spot);
  if (!request || request.hero_hand !== cards) return null;
  const { hero_hand, picture: _picture, ...tree } = request;
  if (JSON.stringify(tree) !== JSON.stringify(record.tree)) return null;
  const picture = record.picture ? readPicture(spot, request, legal, { actions: record.picture.actions, picture: record.picture }) : null;
  return { actions: hand.actions, ...(picture ? { picture } : {}), solverMeta: { exploitabilityPct: hand.exploitabilityPct, street: spot.street } };
}

// Only index clear decisions. The flop provider checks the board, ranges, price
// and bet sizes. Later streets are keyed by the full input tree above.
export function buildFiftyLibrary(pack) {
  const flop = pack.game ? createFlopPackProvider(pack) : null;
  const groups = [];
  const histories = new Map();
  for (const record of pack.spots) {
    if (!Object.hasOwn(TOPICS, record.id)) continue;
    const base = fiftyBase(record.id);
    const node = flop && record.nodes.find((n) => n.actor === base.heroPosition);
    const hands = flop ? node?.hands : record.hands;
    const byCard = new Map();
    for (const key of Object.keys(hands ?? {})) {
      // Discard close combos cheaply before the full range and suit match.
      if (node) {
        const { f, ev } = hands[key];
        const actions = node.actions.map((a, i) => ({ id: a.id, frequency: f[i], ev: ev[i] }));
        if (!clearRead({ exact: true, actions })) continue;
      }
      const cards = [key.slice(0, 2), key.slice(2)];
      const spot = updateSpot(base, { heroCards: cards });
      if (spot.heroCards.join('') !== key) continue;
      const raw = flop ? flop(spot) : lateResult(record, key, spot);
      const gap = raw?.solverMeta?.exploitabilityPct;
      if (!(Number.isFinite(gap) && gap >= 0 && gap <= REVIEW_EXPLOITABILITY_TARGET)) continue;
      const result = { ...raw, exact: true };
      const read = clearRead(result);
      if (!read) continue;
      for (const heroCards of [cards, [...cards].reverse()]) {
        if (!byCard.has(heroCards[0])) byCard.set(heroCards[0], []);
        byCard.get(heroCards[0]).push({ spot: { ...spot, heroCards }, result, ...read });
      }
    }
    const history = FIFTY_LINES[record.id]?.history;
    if (history) {
      // A history drill pairs with its partner line instead: same cards, a different line.
      if (!histories.has(history)) histories.set(history, []);
      histories.get(history).push({ street: base.street, nodeId: TOPICS[record.id], byCard });
      continue;
    }
    for (const tables of byCard.values()) {
      if (new Set(tables.map((t) => t.family)).size >= 2) groups.push({ street: base.street, nodeId: TOPICS[record.id], tables });
    }
  }
  for (const [one, two] of histories.values()) {
    if (!two) continue;
    const pairs = [];
    for (const [card, tables] of one.byCard) {
      for (const a of tables) {
        const b = two.byCard.get(card)?.find((t) => t.spot.heroCards[1] === a.spot.heroCards[1]);
        if (b && card < a.spot.heroCards[1]) pairs.push([a, b]);
      }
    }
    if (pairs.some(([a, b]) => a.family !== b.family)) groups.push({ street: one.street, nodeId: one.nodeId, pairs });
  }
  return groups;
}

export function dealPostflop(groups, { street, nodeId, avoid = [], random = Math.random, same = random() < 0.5 } = {}) {
  const seen = new Set(avoid);
  const pool = groups.filter((g) => (!street || street === g.street) && (!nodeId || nodeId === g.nodeId));
  let triedLines = false;
  while (pool.length) {
    // About a third of the deals on a street with history pairs try one first: there are only a
    // few of those groups among the many one-card groups.
    const lines = pool.filter((g) => g.pairs);
    const first = lines.length && !triedLines && random() < 1 / 3 ? lines[Math.floor(random() * lines.length)] : null;
    triedLines = true;
    const group = pool.splice(first ? pool.indexOf(first) : Math.floor(random() * pool.length), 1)[0];
    if (group.pairs) {
      const deal = historyDeal(group, { same, seen, random });
      if (deal) return deal;
      continue;
    }
    const candidates = [...group.tables];
    while (candidates.length) {
      const a = candidates.splice(Math.floor(random() * candidates.length), 1)[0];
      const peers = group.tables.filter((b) => b !== a && (a.family === b.family) === same && !seen.has(pairKey(a.spot, b.spot)));
      if (!peers.length) continue;
      // Prefer a suit-only change or two ranks in the same suit.
      const card = a.spot.heroCards[1];
      const close = peers.filter((t) => t.spot.heroCards[1][0] === card[0] || t.spot.heroCards[1][1] === card[1]);
      const b = pick(close.length ? close : peers, random);
      const other = same ? pick(group.tables.filter((t) => t.family !== a.family), random) : b;
      const plays = orderPlays([a.family, other.family]);
      const labels = Object.fromEntries(plays.map((fam) => [fam, playLabel(a.result, fam, a.spot)]));
      return { key: pairKey(a.spot, b.spot), nodeId: group.nodeId, same, tables: random() < 0.5 ? [a,b] : [b,a],
        plays, labels, change: { kind: 'hand', cards: [1] } };
    }
  }
  return null;
}

/** A pair from a history group: the same cards on the same board, reached by two lines. */
function historyDeal(group, { same, seen, random }) {
  const pairs = group.pairs.filter(([a, b]) => (a.family === b.family) === same && !seen.has(pairKey(a.spot, b.spot)));
  if (!pairs.length) return null;
  const [a, b] = pick(pairs, random);
  // With the same right play at both, offer the play the most of this hand's other lines take.
  const alt = same ? historyAlternative(group, a) : b.family;
  const plays = orderPlays([a.family, alt]);
  const labels = Object.fromEntries(plays.map((fam) => [fam, playLabel(a.result, fam, a.spot)]));
  return { key: pairKey(a.spot, b.spot), nodeId: group.nodeId, same, tables: random() < 0.5 ? [a, b] : [b, a],
    plays, labels, change: { kind: 'line' } };
}

function historyAlternative(group, a) {
  const counts = new Map();
  for (const [x, y] of group.pairs) for (const t of [x, y]) if (t.family !== a.family) counts.set(t.family, (counts.get(t.family) ?? 0) + 1);
  const legal = (fam) => a.result.actions.some((x) => (x.id.startsWith('bet') ? 'bet' : x.id) === fam);
  return [...counts].filter(([fam]) => legal(fam)).sort((x, y) => y[1] - x[1])[0]?.[0] ?? (a.family === 'fold' ? 'call' : 'fold');
}
