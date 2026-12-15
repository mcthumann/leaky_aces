// After-hand recap: the opponent's range for the line they actually took, and how the hero's
// last decision stood up against it.
//
// The simulated player's range: each live combo weighted by the exact chance of its observed
// actions under the opponent policy (villainActionMix), starting from a uniform deal prior.
import { DECK, RANGE_HANDS } from './game.js';
import { createRng, decisionKind, decisionRaiseAmount, evaluateHand, handName, villainActionMix } from './simulation.js';
import { canonicalHand } from './preflop-gto.js';

const RUNOUTS = 10;
const round1 = (n) => Math.round(n * 10) / 10;

function combos(dead) {
  const live = DECK.filter((c) => !dead.has(c));
  const out = [];
  for (let i = 0; i < live.length; i += 1) for (let j = i + 1; j < live.length; j += 1) out.push([live[i], live[j]]);
  return out;
}

/**
 * Chance the policy takes the action seen, read exactly from villainActionMix(). For a wager the
 * size must match too, unless `exactSizes` is false: a player's own bets come in any size, so a
 * size between two the model uses takes a blend of both by distance, and one past the end the
 * nearest. (An exact match there left the player's range empty after any 50% or pot-size bet.)
 */
function actionShare(d, cards, exactSizes) {
  const hand = {
    street: d.street, players: d.players, positions: d.positions, currentBet: d.currentBet, raises: d.raises,
    limpers: d.limpers, preflopAggressor: d.preflopAggressor, aggressor: d.aggressor, board: d.board, pot: d.pot, seats: [], stackDepth: d.stackDepth,
    solvedFlop: d.solvedFlop ?? null,
  };
  const seat = { position: d.position, profile: d.profile, committed: d.committed, stack: d.stack, cards };
  const mix = villainActionMix(hand, seat);
  const same = mix.filter((action) => decisionKind(d, action) === d.kind);
  if (d.kind !== 'raise' || !Number.isFinite(d.amount)) return same.reduce((sum, action) => sum + action.weight, 0);
  const sized = same.map((action) => ({ amount: decisionRaiseAmount(d, action), weight: action.weight }));
  if (exactSizes) return sized.reduce((sum, x) => sum + (Math.abs(x.amount - d.amount) <= 0.005 ? x.weight : 0), 0);
  if (!sized.length) return 0;
  const sizes = [...new Map(sized.map((x) => [x.amount, 0])).keys()].sort((x, y) => x - y);
  const at = (amount) => sized.reduce((sum, x) => sum + (x.amount === amount ? x.weight : 0), 0);
  if (d.amount <= sizes[0]) return at(sizes[0]);
  if (d.amount >= sizes.at(-1)) return at(sizes.at(-1));
  const hi = sizes.findIndex((x) => x >= d.amount);
  const t = (d.amount - sizes[hi - 1]) / (sizes[hi] - sizes[hi - 1]);
  return at(sizes[hi - 1]) * (1 - t) + at(sizes[hi]) * t;
}

/**
 * Range of `position` given its decisions (optionally only those before log index `before`).
 * `dead` holds the cards the hero can see. Returns [{ cards, weight }] with weight > 0.
 */
export function lineRange(hand, position, { dead = [], before = Infinity, prior = null, skip = 0, matchChartSizes = true } = {}) {
  // `prior` (a range already built from the first `skip` decisions) lets a caller extend a range
  // decision by decision instead of replaying the whole line every time. `matchChartSizes: false`
  // is the player's own line (their sizes are free; see actionShare).
  const decisions = (hand.decisions ?? []).filter((d) => d.position === position && d.logIndex < before).slice(skip);
  const out = [];
  const deadSet = new Set(dead);
  const start = prior ? prior.filter((x) => !x.cards.some((c) => deadSet.has(c))) : combos(deadSet).map((cards) => ({ cards, weight: 1 }));
  for (const { cards, weight: w0 } of start) {
    let weight = w0;
    for (const d of decisions) {
      if (d.board.some((c) => cards.includes(c))) { weight = 0; break; }
      weight *= actionShare(d, cards, matchChartSizes);
      if (weight === 0) break;
    }
    if (weight > 0) out.push({ cards, weight });
  }
  return out;
}

/** Hero equity (0–1) against a weighted range on `board`, running out missing board cards. */
export function equityVsRange(heroCards, board, range, seed = 11) {
  const rng = createRng(seed);
  let won = 0;
  let total = 0;
  const blocked = new Set([...heroCards, ...board]);
  const riverHero = board.length === 5 ? evaluateHand([...heroCards, ...board]).score : null;
  for (const { cards, weight } of range) {
    if (cards.some((c) => blocked.has(c))) continue;
    const missing = 5 - board.length;
    const runs = missing ? RUNOUTS : 1;
    const deck = missing ? DECK.filter((c) => !board.includes(c) && !heroCards.includes(c) && !cards.includes(c)) : [];
    for (let r = 0; r < runs; r += 1) {
      const runout = [...board];
      const pool = [...deck];
      for (let k = 0; k < missing; k += 1) runout.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
      const h = riverHero ?? evaluateHand([...heroCards, ...runout]).score;
      const v = evaluateHand([...cards, ...runout]).score;
      won += (h > v ? 1 : h === v ? 0.5 : 0) * weight / runs;
    }
    total += weight;
  }
  return total ? won / total : null;
}

/** 169 hand classes → 0–1 weight (average over the class's live combos), for a 13×13 grid. */
export function classWeights(range, dead = []) {
  const sum = new Map();
  for (const { cards, weight } of range) {
    const key = canonicalHand(cards);
    sum.set(key, (sum.get(key) ?? 0) + weight);
  }
  const live = new Map();
  for (const cards of combos(new Set(dead))) {
    const key = canonicalHand(cards);
    live.set(key, (live.get(key) ?? 0) + 1);
  }
  const perClass = (key) => live.get(key) || 1;
  return new Map([...sum].map(([key, w]) => [key, Math.min(1, w / perClass(key))]));
}

/** Complete chart for a replayed line, including classes with no remaining model weight. */
export function lineClassWeights(range, dead = []) {
  const weights = classWeights(range, dead);
  return Object.fromEntries(RANGE_HANDS.map((hand) => [hand, weights.get(hand) ?? 0]));
}

const CATEGORY_LABELS = ['Air', 'One pair', 'Two pair', 'Trips', 'Straight', 'Flush', 'Full house', 'Quads', 'Straight flush'];

/** Share of the range by made hand on a board of 3+ cards, strongest first. */
export function rangeMakeup(range, board) {
  if (board.length < 3) return [];
  const by = new Array(9).fill(0);
  let total = 0;
  for (const { cards, weight } of range) {
    by[evaluateHand([...cards, ...board]).category] += weight;
    total += weight;
  }
  if (!total) return [];
  return by.map((w, category) => ({ label: CATEGORY_LABELS[category], share: w / total, category }))
    .filter((x) => x.share >= 0.005).reverse();
}

function pickOpponent(hand) {
  const others = hand.seats.filter((s) => !s.isHero);
  const winner = others.find((s) => hand.winners.includes(s.position) && !s.folded);
  if (winner) return winner;
  const live = others.filter((s) => !s.folded);
  if (live.length) return live.sort((a, b) => b.invested - a.invested)[0];
  const lastActor = (hand.decisions ?? []).at(-1);
  return lastActor ? hand.seats.find((s) => s.position === lastActor.position) : null;
}

function lineText(hand, position) {
  const streets = [];
  for (const d of (hand.decisions ?? []).filter((x) => x.position === position)) {
    const name = d.street[0].toUpperCase() + d.street.slice(1);
    const last = streets.at(-1);
    if (last && last.name === name) last.moves.push(d.label);
    else streets.push({ name, moves: [d.label] });
  }
  return streets;
}

const ACTION_WORD = { fold: 'folded', check: 'checked', call: 'called', raise: 'raised', 'all-in': 'went all-in' };

/**
 * The full recap for a finished hand, or null when there is nothing to show
 * (no opponent made a decision, or the hero never acted).
 */
export function handRecap(hand) {
  if (!hand?.complete) return null;
  if (hand._recap !== undefined) return hand._recap;
  hand._recap = null;
  const hero = hand.seats.find((s) => s.isHero);
  const villain = pickOpponent(hand);
  if (!hero || !villain || !(hand.decisions ?? []).some((d) => d.position === villain.position)) return null;
  const dead = [...hero.cards, ...hand.board];
  const range = lineRange(hand, villain.position, { dead });
  if (!range.length) return null;
  const totalCombos = range.reduce((n, x) => n + x.weight, 0);
  const shown = !villain.folded && (hand.showdown || hand.seats.some((s) => s.isHero && s.folded));

  // How the hero's last decision did against the hands the opponent could have had at that moment.
  const spot = (hand.heroSpots ?? []).at(-1);
  let decision = null;
  if (spot) {
    const before = lineRange(hand, villain.position, { dead: [...hero.cards, ...spot.board], before: spot.logIndex });
    const equity = equityVsRange(hero.cards, spot.board, before);
    const needed = spot.toCall > 0 ? spot.toCall / (spot.pot + spot.toCall) : null;
    if (equity != null) {
      const facing = spot.toCall > 0;
      const street = spot.street[0].toUpperCase() + spot.street.slice(1);
      const note = facing && spot.street !== 'river' ? 'Future betting can change what a call is worth.' : '';
      decision = {
        street, action: ACTION_WORD[spot.action] ?? spot.action, toCall: spot.toCall,
        equity: round1(equity * 100), needed: needed == null ? null : round1(needed * 100), note,
      };
    }
  }

  const villainShow = hand.showdown?.find((x) => x.position === villain.position);
  hand._recap = {
    position: villain.position,
    profile: villain.profile,
    line: lineText(hand, villain.position),
    combos: Math.round(totalCombos),
    weights: classWeights(range, dead),
    makeup: rangeMakeup(range, hand.board).slice(0, 5),
    actual: shown ? { cards: [...villain.cards], hand: villainShow ? villainShow.name : (hand.board.length >= 3 ? handName(evaluateHand([...villain.cards, ...hand.board]).category) : null) } : null,
    decision,
  };
  return hand._recap;
}

/**
 * Carries street-by-street narrowed 169-hand class weights from prior streets' actions into
 * a postflop spot (`heroRangeWeights` and `opponentRangeWeights`) so turn and river solves
 * (both live WebAssembly and in-browser DCFR) reflect how the hand was played on earlier streets.
 */
export function narrowSpotRanges(spot, hand) {
  if (!spot || !hand || spot.street === 'preflop' || (spot.board?.length ?? 0) < 3) return spot;
  const dead = spot.board;
  let heroRangeWeights = spot.heroRangeWeights ?? {};
  let heroRangeRetainedHand = spot.heroRangeRetainedHand;
  let opponentRangeWeights = spot.opponentRangeWeights ?? {};
  let narrowed = false;

  const vPrior = (hand.decisions ?? []).filter((d) => d.position === spot.opponentPosition && d.street !== spot.street);
  if (vPrior.length && !Object.keys(opponentRangeWeights).length) {
    // The start-of-street model is range-vs-range. The solver applies private
    // card removal for each possible hero hand instead of baking in one combo.
    const vRange = lineRange({ decisions: vPrior }, spot.opponentPosition, { dead });
    const vTotal = vRange.reduce((s, x) => s + x.weight, 0);
    if (vTotal >= 3) {
      opponentRangeWeights = lineClassWeights(vRange, dead);
      narrowed = true;
    }
  }

  const hPrior = (hand.heroLine ?? []).filter((d) => d.street !== spot.street);
  if (hPrior.length && !Object.keys(heroRangeWeights).length) {
    // A player can choose sizing outside the chart. Their first-in or defense
    // action still identifies a useful prior, without assuming the chart has that size.
    const hRange = lineRange({ decisions: hPrior }, spot.heroPosition, { dead, matchChartSizes: false });
    const hTotal = hRange.reduce((s, x) => s + x.weight, 0);
    if (hTotal >= 3) {
      heroRangeWeights = lineClassWeights(hRange, dead);
      const heroClass = spot.heroCards?.length === 2 ? canonicalHand(spot.heroCards) : null;
      if (heroClass && !heroRangeWeights[heroClass]) {
        heroRangeWeights[heroClass] = 0.05;
        heroRangeRetainedHand = heroClass;
      }
      narrowed = true;
    }
  }

  return narrowed ? { ...spot, heroRangeWeights, heroRangeRetainedHand, opponentRangeWeights, narrowedRanges: true } : spot;
}
