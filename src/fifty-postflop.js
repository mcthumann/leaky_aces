// 100 BB heads-up decisions from the offline b-inary solves. Group by the card
// that stays fixed so both tables have identical public information and ranges.
import { createSpot, updateSpot, legalActions } from './game.js';
import { createFlopPackProvider } from './flop-packs.js';
import { buildSolveRequest, readPicture } from './real-solver.js';
import { matchesSolverActions, REVIEW_EXPLOITABILITY_TARGET } from './solver-routing.js';
import { clearRead, orderPlays, pairKey, playLabel } from './fifty-fifty.js';
import { buildDailySpot, DAILY_PUZZLE_BANK, withLine } from './daily-puzzles.js';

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
};
export const postflopTopic = (id) => Boolean(id) && Object.values(TOPICS).includes(id);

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
  const base = updateSpot(createSpot(id), { players: 6, ...drill?.patch });
  return drill ? withLine(base, drill.line, drill.ranges) : base;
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
    for (const tables of byCard.values()) {
      if (new Set(tables.map((t) => t.family)).size >= 2) groups.push({ street: base.street, nodeId: TOPICS[record.id], tables });
    }
  }
  return groups;
}

export function dealPostflop(groups, { street, nodeId, avoid = [], random = Math.random, same = random() < 0.5 } = {}) {
  const seen = new Set(avoid);
  const pool = groups.filter((g) => (!street || street === g.street) && (!nodeId || nodeId === g.nodeId));
  while (pool.length) {
    const group = pool.splice(Math.floor(random() * pool.length), 1)[0];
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
