/**
 * @module fifty-fifty
 * The 50/50 tab's dealer: two spots that differ in one detail (a card, the hero's seat, or the
 * opener's seat). Half the time the solver's leading play differs between them, half the time it
 * is the same. The player answers each table.
 *
 * The preflop dealer uses GTOpen, including multiway pots: an open with one or two cold callers,
 * where the extra player (or one fewer) can be the detail that changes. The postflop dealer uses the DCFR packs (fifty-postflop.js). A pair is
 * only dealt when both spots are solver-backed (`result.exact`) and both plays are clear, so the
 * right answer is never a coin flip.
 */
import { handWords, lessonFor } from './lesson.js';
import { preflopCommitted, updateSpot } from './game.js';
import { positionsFor } from './ranges.js';
import { buildSpotFromGraphNode } from './knowledge-graph.js';
import { contrastSpots, handClass, leadFamily } from './coach-lessons.js';
import { dailyActionLog } from './daily-puzzles.js';
import { BUCKETS, BUCKET_WORDS, factsFor } from './spot-facts.js';

const RANKS = '23456789TJQKA';

/** A play counts as clear when its family takes at least this share of the strategy. */
export const FIFTY_CLEAR = 70;

const SIX_MAX = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];

/**
 * Every multiway line the GTOpen packs solve: an open, then one or two cold calls from the seats
 * between the opener and the hero. `[hero, opener, callers]`.
 */
export const MULTIWAY_LINES = Object.freeze(SIX_MAX.flatMap((hero, h) => SIX_MAX.slice(0, h).flatMap((opener, o) => {
  if (opener === 'SB') return [];
  const between = SIX_MAX.slice(o + 1, h);
  const one = between.map((caller) => [hero, opener, [caller]]);
  const two = between.flatMap((x, i) => between.slice(i + 1).map((y) => [hero, opener, [x, y]]));
  return [...one, ...two];
})));

/**
 * Templates: the curriculum's preflop spots, plus the seats each can move between without
 * changing the price (so a seat change keeps the rest of the spot identical). The multiway
 * template moves between the lines above, and can also add or remove a caller.
 */
export const FIFTY_TEMPLATES = Object.freeze([
  { nodeId: 'pf-rfi', heroSeats: ['UTG', 'HJ', 'CO', 'BTN'], tableSizes: [6, 9] },
  { nodeId: 'pf-bb-defend', openerSeats: ['UTG', 'HJ', 'CO', 'BTN'] },
  { nodeId: 'pf-3bet-ip', pairs: [['HJ', 'UTG'], ['CO', 'UTG'], ['CO', 'HJ'], ['BTN', 'UTG'], ['BTN', 'HJ'], ['BTN', 'CO']] },
  { nodeId: 'pf-4bet-oop' },
  { nodeId: 'pf-3way-coldcall', lines: MULTIWAY_LINES },
]);

/** The players besides the hero and the opener in a preflop pot. */
export const callersOf = (spot) => (spot.activePositions ?? []).filter((p) => p !== spot.heroPosition && p !== spot.opponentPosition);

/**
 * A facing-an-open spot for one line: `opener` raised to 2.5 (the small blind's 3 is not used),
 * `callers` called, and the hero acts. With no callers it is the heads-up spot.
 */
export function lineSpot(spot, hero, opener, callers = []) {
  const o = SIX_MAX.indexOf(opener);
  const h = SIX_MAX.indexOf(hero);
  if (o < 0 || h <= o || opener === 'SB' || callers.some((c) => SIX_MAX.indexOf(c) <= o || SIX_MAX.indexOf(c) >= h)) return null;
  const posted = hero === 'BB' ? 1 : hero === 'SB' ? 0.5 : 0;
  const sbDead = hero === 'SB' || callers.includes('SB') ? 0 : 0.5;
  const pot = 2.5 * (1 + callers.length) + sbDead + (hero === 'SB' ? 0.5 : 0) + 1;
  const ordered = SIX_MAX.filter((p) => p === opener || callers.includes(p) || p === hero);
  return {
    ...spot,
    spotType: hero === 'BB' ? 'blind-defense' : callers.length ? 'squeeze' : 'three-bet',
    heroPosition: hero,
    opponentPosition: opener,
    activePositions: ordered,
    playersInPot: ordered.length,
    heroCommitted: posted,
    pot,
    toCall: 2.5 - posted,
    effectiveStack: Math.round((spot.stackDepth - posted) * 100) / 100,
  };
}

/** The stack depths with a solved GTOpen pack: a pair can move the same spot between them. */
export const FIFTY_DEPTHS = [40, 100, 200];

const FAMILY_LABEL = { fold: 'Fold', check: 'Check', call: 'Call', raise: 'Raise', bet: 'Bet', 'all-in': 'All-in' };
const family = (id) => (id.startsWith('bet') ? 'bet' : id);
const PLAY_ORDER = ['fold', 'check', 'call', 'bet', 'raise', 'all-in'];
/** The two plays in a fixed order, passive on the left, so a button never changes place. */
export const orderPlays = (fams) => [...fams].sort((a, b) => PLAY_ORDER.indexOf(a) - PLAY_ORDER.indexOf(b));

/** "Raise 2.5", "Call", "Fold": the button for a family of play, sized from the spot's own action. */
export function playLabel(result, fam, spot) {
  const action = (result?.actions ?? []).filter((a) => family(a.id) === fam).sort((a, b) => b.frequency - a.frequency)[0];
  const base = fam === 'raise' && action?.size ? `Raise to ${Math.round((action.size + (spot ? preflopCommitted(spot) : 0)) * 100) / 100}` : FAMILY_LABEL[fam] ?? fam;
  return base;
}

export function withSeats(spot, { hero = spot.heroPosition, opener = spot.opponentPosition }) {
  if (hero === opener) return null;
  const next = { ...spot, heroPosition: hero, opponentPosition: opener, activePositions: [hero, opener] };
  return next;
}

/** One random hand of each class, from a random start. */
function handPool(random, board = []) {
  const taken = new Set(board);
  const suits = 'shdc';
  const out = [];
  for (let i = 0; i < RANKS.length; i += 1) {
    for (let j = i; j < RANKS.length; j += 1) {
      const s1 = suits[Math.floor(random() * 4)];
      let s2 = suits[Math.floor(random() * 4)];
      if (i === j && s2 === s1) s2 = suits[(suits.indexOf(s1) + 1) % 4];
      const off = i === j ? [RANKS[j] + s1, RANKS[i] + s2] : [RANKS[j] + s1, RANKS[i] + (s2 === s1 ? suits[(suits.indexOf(s1) + 1) % 4] : s2)];
      const suited = [RANKS[j] + s1, RANKS[i] + s1];
      for (const cards of i === j ? [off] : [off, suited]) if (!cards.some((c) => taken.has(c))) out.push(cards);
    }
  }
  return shuffle(out, random);
}

function shuffle(out, random) {
  for (let i = out.length - 1; i > 0; i -= 1) {
    const k = Math.floor(random() * (i + 1));
    [out[i], out[k]] = [out[k], out[i]];
  }
  return out;
}

/** The detail that differs between two spots, for the tables to point at. */
export function changeOf(a, b) {
  if ((a.players ?? 6) !== (b.players ?? 6)) return { kind: 'players' };
  if (a.stackDepth !== b.stackDepth) return { kind: 'stack' };
  if (a.heroPosition !== b.heroPosition) return { kind: 'hero-seat' };
  if (a.opponentPosition !== b.opponentPosition) return { kind: 'opener-seat' };
  const [ca, cb] = [callersOf(a), callersOf(b)];
  if (ca.length !== cb.length) {
    const more = ca.length > cb.length ? ca : cb;
    const fewer = more === ca ? cb : ca;
    return { kind: 'callers', seats: more.filter((p) => !fewer.includes(p)) };
  }
  if (ca.some((p) => !cb.includes(p))) return { kind: 'caller-seat', seats: [...ca, ...cb].filter((p) => !(ca.includes(p) && cb.includes(p))) };
  const cards = [0, 1].filter((i) => a.heroCards[i] !== b.heroCards[i]);
  if (handClass(a.heroCards) !== handClass(b.heroCards)) return { kind: 'hand', cards };
  return null;
}

/** Neighbours of a spot that change one detail: the hand (one card), or a seat. */
function neighbours(spot, template, random) {
  const out = contrastSpots(spot).map((c) => c.spot);
  if (template.heroSeats) for (const hero of template.heroSeats) if (hero !== spot.heroPosition) out.push(withSeats(spot, { hero }));
  if (template.openerSeats) for (const opener of template.openerSeats) if (opener !== spot.opponentPosition) out.push(withSeats(spot, { opener }));
  if (template.pairs) {
    for (const [hero, opener] of template.pairs) {
      if (hero === spot.heroPosition && opener !== spot.opponentPosition) out.push(withSeats(spot, { hero, opener }));
    }
  }
  if (template.lines) out.push(...multiwayNeighbours(spot));
  // The same spot deeper or shallower, and the same seat at a full-ring table. Only one of these
  // is tried per spot so they do not crowd out the hand and seat changes.
  const extra = [];
  if (!template.lines) for (const depth of FIFTY_DEPTHS) if (depth !== spot.stackDepth) extra.push(updateSpot(spot, { stackDepth: depth }));
  if (template.tableSizes) for (const players of template.tableSizes) if (players !== (spot.players ?? 6)) extra.push(updateSpot(spot, { players }));
  if (extra.length) out.push(extra[Math.floor(random() * extra.length)]);
  return shuffle(out.filter(Boolean), random);
}

/** One seat changes: the opener, a caller, a caller joins or a caller folds (down to heads-up). */
function multiwayNeighbours(spot) {
  const hero = spot.heroPosition;
  const opener = spot.opponentPosition;
  const callers = callersOf(spot);
  const out = [];
  const between = SIX_MAX.slice(SIX_MAX.indexOf(opener) + 1, SIX_MAX.indexOf(hero));
  for (const other of SIX_MAX) if (other !== opener && !callers.includes(other)) out.push(lineSpot(spot, hero, other, callers));
  for (const seat of between.filter((p) => !callers.includes(p))) {
    for (const gone of callers) out.push(lineSpot(spot, hero, opener, callers.map((c) => (c === gone ? seat : c))));
    if (callers.length < 2) out.push(lineSpot(spot, hero, opener, [...callers, seat]));
  }
  for (const gone of callers) out.push(lineSpot(spot, hero, opener, callers.filter((c) => c !== gone)));
  return out;
}

export function clearRead(result) {
  if (!result?.exact || !result.actions?.length || result.solverMeta?.gradeWarning) return null;
  if ((result.solverMeta?.priorOpen ?? 100) < 10) return null;
  if (result.actions.some((a) => !Number.isFinite(a.ev) || a.offTree || a.evModel)) return null;
  const fam = leadFamily(result);
  const rate = result.actions.filter((a) => family(a.id) === fam).reduce((sum, a) => sum + a.frequency, 0);
  // Avoid grading a near-tie or penalising a higher-EV play when the pack's mix and EV disagree.
  return rate >= FIFTY_CLEAR && margin(result, fam) >= 0.05 ? { family: fam, rate } : null;
}

function templateSpot(template, stackDepth, random) {
  let spot = buildSpotFromGraphNode(template.nodeId, stackDepth);
  if (template.lines) {
    const [hero, opener, callers] = template.lines[Math.floor(random() * template.lines.length)];
    return lineSpot(spot, hero, opener, callers);
  }
  if (template.heroSeats) spot = withSeats(spot, { hero: template.heroSeats[Math.floor(random() * template.heroSeats.length)] });
  if (template.openerSeats) spot = withSeats(spot, { opener: template.openerSeats[Math.floor(random() * template.openerSeats.length)] });
  if (template.pairs) {
    const [hero, opener] = template.pairs[Math.floor(random() * template.pairs.length)];
    spot = withSeats(spot, { hero, opener });
  }
  return spot;
}

/**
 * Deal one 50/50: `{ same, tables: [left, right], plays: [famA, famB], labels, change }`. Each
 * table is `{ spot, result, family, rate }`; `change` names the one detail that differs.
 *
 * Half the pairs (`sameChance`) have the same right play at both tables, so the player can't
 * reason "the later seat is always the aggressive one". Those are dealt from hands on the edge:
 * hands where some other one-detail change does flip the play, just not this one. The two plays
 * on offer are the same at both tables: the right play(s) and the closest alternative.
 *
 * Null when no pair can be found with the solver data on hand (a pack still loading, an unsolved
 * stack depth).
 */
export function dealFiftyFifty({ solve, random = Math.random, stackDepth = 100, avoid = [], budget = 260, nodeId = null, sameChance = 0.5, same = random() < sameChance } = {}) {
  const templates = shuffle(FIFTY_TEMPLATES.filter((t) => !nodeId || t.nodeId === nodeId), random);
  const seen = new Set(avoid);
  let solves = 0;
  const solveCount = (spot) => { solves += 1; return solve(spot); };
  for (let round = 0; round < 3; round += 1) {
    for (const template of templates) {
      let base;
      try { base = templateSpot(template, stackDepth, random); } catch { continue; }
      if (!solveCount(base)?.exact) continue;
      for (const cards of handPool(random, base.board).slice(0, 18)) {
        if (solves > budget) return null;
        let a;
        try { a = updateSpot(base, { heroCards: cards }); } catch { continue; }
        const resultA = solveCount(a);
        const readA = clearRead(resultA);
        if (!readA) continue;
        const flips = [];
        const sames = [];
        for (const b of neighbours(a, template, random).slice(0, 6)) {
          if (solves > budget) return null;
          const resultB = solveCount(b);
          const readB = clearRead(resultB);
          if (!readB || !changeOf(a, b) || seen.has(pairKey(a, b))) continue;
          (readB.family === readA.family ? sames : flips).push({ spot: b, result: resultB, ...readB });
        }
        // A "same" pair needs a hand on the edge (something nearby flips it); a "different" pair needs a flip.
        if (!flips.length || (same && !sames.length)) continue;
        // The closest "same" neighbour: the one whose play comes nearest to switching.
        const other = same ? sames.sort((x, y) => margin(x.result, x.family) - margin(y.result, y.family))[0] : flips[0];
        const left = { spot: a, result: resultA, ...readA };
        const tables = random() < 0.5 ? [left, other] : [other, left];
        const alt = same ? alternative(tables, readA.family, flips[0].family) : other.family;
        const fams = [readA.family, alt];
        const plays = orderPlays(fams);
        const labels = Object.fromEntries(plays.map((fam) => [fam, playLabel(resultA, fam, a)]));
        return { key: pairKey(a, other.spot), nodeId: template.nodeId, same, tables, plays, labels, change: changeOf(a, other.spot) };
      }
    }
  }
  return null;
}

/** The wrong play to offer beside a shared right play: the one a nearby hand takes, if both tables can. */
function alternative(tables, right, nearby) {
  const legal = (fam) => tables.every((t) => t.result.actions.some((x) => family(x.id) === fam));
  if (nearby !== right && legal(nearby)) return nearby;
  const totals = new Map();
  for (const t of tables) for (const x of t.result.actions) if (family(x.id) !== right) totals.set(family(x.id), (totals.get(family(x.id)) ?? 0) + x.frequency);
  return [...totals].filter(([fam]) => legal(fam)).sort((x, y) => y[1] - x[1])[0]?.[0] ?? (right === 'fold' ? 'raise' : 'fold');
}

/** The same pair in either order has one key, so a session doesn't repeat it. */
export function pairKey(a, b) {
  const one = (s) => s.board?.length
    ? [s.id, s.board.join(''), [...s.heroCards].sort().join(''), s.stackDepth].join(':')
    : `${s.heroPosition}>${[s.opponentPosition, ...callersOf(s)].join('+')}:${handClass(s.heroCards)}:${s.stackDepth}${(s.players ?? 6) === 6 ? '' : `:${s.players}max`}`;
  return [one(a), one(b)].sort().join('|');
}

/** Grade an answer: `picks[i]` is the play the player chose at table i. */
export function gradeFiftyFifty(deal, picks) {
  const right = deal.tables.map((t, i) => picks[i] === t.family);
  return { right, correct: right.every(Boolean) };
}

// ---------------------------------------------------------------------------------------------
// Explanations: why each table plays the way it does, from the solver's own EVs.
// ---------------------------------------------------------------------------------------------

const SUITS = { s: '♠', h: '♥', d: '♦', c: '♣' };
const SEAT_NAME = { UTG: 'under the gun', 'UTG+1': 'UTG+1', 'UTG+2': 'UTG+2', MP: 'middle position', LJ: 'lojack', HJ: 'hijack', CO: 'cutoff', BTN: 'button', SB: 'small blind', BB: 'big blind' };
const RANK_WORD = { A: 'ace', K: 'king', Q: 'queen', J: 'jack', T: 'ten', 9: 'nine', 8: 'eight', 7: 'seven', 6: 'six', 5: 'five', 4: 'four', 3: 'three', 2: 'two' };
const RANKS_HIGH = 'AKQJT98765432';
const bb2 = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(2)}`;
const cardText = (c) => `${c[0] === 'T' ? '10' : c[0]}${SUITS[c[1]] ?? ''}`;

/** The best EV (in BB, folding = 0) of a family of play at a table, or null when it is not legal there. */
export function familyEv(result, fam) {
  const evs = (result?.actions ?? []).filter((a) => family(a.id) === fam && Number.isFinite(a.ev)).map((a) => a.ev);
  return evs.length ? Math.max(...evs) : null;
}

/** How far a table's right play is ahead of its best alternative, in BB. */
function margin(result, fam) {
  const best = familyEv(result, fam);
  if (best === null) return -Infinity;
  const others = (result?.actions ?? []).filter((a) => family(a.id) !== fam && Number.isFinite(a.ev)).map((a) => a.ev);
  return others.length ? best - Math.max(...others) : -Infinity;
}

const playersBehind = (spot) => {
  const order = positionsFor(spot.players ?? 6);
  return order.length - 1 - order.indexOf(spot.heroPosition);
};

function sortedCards(cards) {
  return [...cards].sort((x, y) => RANKS_HIGH.indexOf(x[0]) - RANKS_HIGH.indexOf(y[0]));
}

const seatPlay = (spot) => {
  const bet = amountText((spot.toCall ?? 0) + Math.max(0, preflopCommitted(spot)));
  return spot.spotType === 'four-bet' ? `${spot.opponentPosition} 3-bets to ${bet}` : `${spot.opponentPosition} opens ${bet}`;
};
const amountText = (n) => String(Math.round(n * 100) / 100);

/** Each earlier street in two or three words, from the action log: "You bet flop · Turn checked". */
export function streetLine(spot) {
  const log = dailyActionLog(spot);
  return ['flop', 'turn'].filter((street) => street !== spot.street && log.some((e) => e.type === 'deal' && e.street === street)).map((street) => {
    const bet = log.find((e) => e.street === street && e.type === 'bet');
    return bet ? `${bet.isHero ? 'You' : bet.position} bet ${street}` : `${capital(street)} checked`;
  }).join(' · ');
}

/**
 * What stands above table `i` before the player answers: the one detail that differs (`change`)
 * and, before the flop, who raised and how much (`context`). Only what the player could see at a
 * real table: no range, no preferred play, nothing about whether the answers split. Pairs that
 * differ only by betting history show nothing here: Cole wants that left to the History button
 * (it was removed in 4748334), and the analysis explains it.
 */
export function tableFact(deal, i) {
  const { spot } = deal.tables[i];
  const kind = deal.change?.kind;
  const callers = callersOf(spot);
  const context = spot.board?.length || spot.spotType === 'rfi' || kind === 'opener-seat' ? '' : seatPlay(spot);
  if (kind === 'line') return { change: '', context: '' };
  const change = kind === 'opener-seat' ? seatPlay(spot)
    : kind === 'hero-seat' ? `You are ${spot.heroPosition}`
      : kind === 'stack' ? `${amountText(spot.stackDepth)} BB deep`
        : kind === 'players' ? `${spot.players ?? 6}-handed`
          : kind === 'callers' || kind === 'caller-seat' ? (callers.length ? `${callers.join(' and ')} ${callers.length > 1 ? 'call' : 'calls'}` : 'No callers')
            : spot.board?.length ? `You hold ${spot.heroCards.map(cardText).join(' ')}` : `You hold ${handClass(spot.heroCards)}`;
  return { change, context };
}

/** The pair as a question for a friend. It names the detail and never the player's own picks. */
export function pairQuestion(deal) {
  const [a, b] = deal.tables.map((t) => t.spot);
  const hand = handClass(a.heroCards);
  switch (deal.change?.kind) {
    case 'line': return `Same river, two different stories. Would you ${a.toCall > 0 ? 'call' : 'bet'} both?`;
    case 'opener-seat': return `Would you ${a.heroPosition === 'BB' ? 'defend' : 'play'} ${hand} against both opens?`;
    case 'hero-seat': return `Would you open ${hand} from both ${a.heroPosition} and ${b.heroPosition}?`;
    case 'stack': return `Would you play ${hand} the same way at ${a.stackDepth} and ${b.stackDepth} BB?`;
    case 'players': return `Would you open ${hand} from ${a.heroPosition} both ${a.players ?? 6}-handed and ${b.players ?? 6}-handed?`;
    case 'callers': return `Would you play ${hand} the same way with one more caller?`;
    case 'caller-seat': return `Would you play ${hand} the same way whichever seat calls?`;
    default: {
      const [x, y] = a.board?.length ? [a, b].map((s) => sortedCards(s.heroCards).map(cardText).join('')) : [hand, handClass(b.heroCards)];
      return `${x} or ${y}${a.board?.length ? ` on ${a.board.map(cardText).join('')}` : ''}: would you play both the same way?`;
    }
  }
}

/** The answer in one line: "Call against BTN. Fold against UTG." */
function leadLine(deal, tag) {
  const play = (t) => deal.labels[t.family];
  const [a, b] = deal.tables;
  if (a.family === b.family) return `${play(a)} at both.`;
  const where = deal.change?.kind === 'line' ? (t, i) => `at table ${i + 1}` : (t) => tag(t.spot);
  return deal.tables.map((t, i) => `${play(t)} ${where(t, i)}.`).join(' ');
}

/** How much wider one opening range is than another, in words. The exact rates are in Say more. */
function widerWords(ratio) {
  if (ratio < 1.12) return 'about as many hands';
  if (ratio < 1.35) return 'more hands';
  if (ratio < 1.65) return 'about half again as many hands';
  if (ratio < 1.88) return 'nearly twice as many hands';
  if (ratio < 2.4) return 'about twice as many hands';
  return `about ${Math.round(ratio)} times as many hands`;
}

/** What changed, in a few words, and the principle behind it. */
function changeWords(deal) {
  const [a, b] = deal.tables.map((t) => t.spot);
  const kind = deal.change?.kind;
  if (kind === 'stack') {
    const [short, deep] = [a, b].sort((x, y) => x.stackDepth - y.stackDepth);
    return {
      what: `${short.stackDepth} vs ${deep.stackDepth} BB`,
      tag: (spot) => `at ${spot.stackDepth} BB`,
      takeaway: `Same seat, hand and price. Only the stacks changed: ${short.stackDepth} BB deep at one table, ${deep.stackDepth} BB at the other.`,
      why: 'Shallow stacks reward hands that win big pots preflop or all-in: big pairs and big aces. Deep stacks pay off hands that make straights, flushes and sets later, and punish dominated hands that win small pots and lose big ones. A raise also commits a larger share of a short stack, so re-raises are more often all-in.',
    };
  }
  if (kind === 'players') {
    const [six, nine] = [a, b].sort((x, y) => (x.players ?? 6) - (y.players ?? 6));
    const behind = (spot) => positionsFor(spot.players ?? 6).length - 1 - positionsFor(spot.players ?? 6).indexOf(spot.heroPosition);
    return {
      what: `${six.players ?? 6}-handed vs ${nine.players}-handed`,
      tag: (spot) => `at a ${spot.players ?? 6}-handed table`,
      takeaway: `Same seat name, but ${behind(nine)} players are left to act behind you at the ${nine.players}-handed table and ${behind(six)} at the ${six.players ?? 6}-handed one.`,
      why: 'Every extra player behind you is one more chance that someone wakes up with a hand to 3-bet or call. Opening ranges get tighter as the table fills up, even from a seat with the same name.',
    };
  }
  if (kind === 'line') {
    const strong = deal.tables.map((t) => factsFor(t.spot, t.result)?.villain?.strong);
    const v = a.opponentPosition;
    return {
      what: 'the history',
      tag: (spot) => `after ${lineTag(spot)}`,
      takeaway: `${a.toCall > 0 ? `You need ${Math.round(100 * a.toCall / (a.pot + a.toCall))}% equity to call either way (${a.toCall} into ${amountText(a.pot + a.toCall)} BB). ` : 'Same cards, board and price. '}The earlier bet came on a different street, so ${v} reaches the river with different hands${strong.every(Number.isFinite) && Math.round(strong[0] * 100) !== Math.round(strong[1] * 100)
        ? `: ${Math.round(strong[0] * 100)}% two pair or better at table 1, ${Math.round(strong[1] * 100)}% at table 2` : ''}.`,
      why: `Every bet, call and check narrows a range. A hand that bets or calls on one street and checks on another arrives with different hands than one that does it the other way round, so the same cards can face a different range of ${v}'s hands.`,
    };
  }
  if (a.board?.length) {
    const describe = (s) => handWords(s.heroCards, s.board);
    const changed = (s) => cardText(s.heroCards[1]);
    const left = describe(a);
    const right = describe(b);
    const takeaway = left !== right
      ? `${changed(a)} gives you ${left}. ${changed(b)} gives you ${right}.`
      : `Both hands have ${left}. Swapping ${changed(a)} for ${changed(b)} ${a.toCall ? 'changes which hands you block and beat' : 'changes which hands you beat and block'}.`;
    return {
      what: `${changed(a)} vs ${changed(b)}`, tag: (spot) => `with ${changed(spot)}`, takeaway,
      why: a.toCall ? `The price stays at ${a.toCall} BB into ${a.pot} BB, so only your hand changes: how many of the hands that bet it beats, and which of their value hands your cards remove.`
        : 'After the check, only your hand changes: a bet needs worse hands that call or better hands that fold, and a hand with showdown value often prefers to check.',
    };
  }
  if (kind === 'hero-seat') {
    const [na, nb] = [a, b].map(playersBehind);
    const later = na < nb ? a : b;
    const at = (spot) => (spot.heroPosition === 'UTG' ? 'under the gun' : `${spot.heroPosition === 'BTN' ? 'on' : 'in'} the ${SEAT_NAME[spot.heroPosition]}`);
    return {
      what: `${a.heroPosition} vs ${b.heroPosition}`,
      takeaway: `${later.heroPosition} has ${Math.min(na, nb)} players left to act instead of ${Math.max(na, nb)}. Fewer players can wake up with a hand.`,
      tag: (spot) => at(spot),
      why: 'Later seats can open a wider range. They face fewer potential 3-bets and have position when only a blind calls.',
    };
  }
  if (kind === 'callers') {
    const [few, many] = [a, b].sort((x, y) => callersOf(x).length - callersOf(y).length);
    const seats = deal.change.seats;
    const ways = (s) => `${s.playersInPot ?? 2}-way`;
    return {
      what: `${ways(few)} vs ${ways(many)}`,
      tag: (spot) => (spot === many ? `with ${seats.join(' and ')} in` : callersOf(spot).length ? `with only ${callersOf(spot).join(' and ')} in` : 'heads-up'),
      takeaway: `${seats.join(' and ')} calling makes the pot ${many.pot} BB instead of ${few.pot} BB for the same ${a.toCall} BB call, but you now have to beat ${many.playersInPot - 1} players instead of ${few.playersInPot - 1}.`,
      why: 'Each caller improves your price, but your hand is best less often, and a raise has to get more players to fold. Pairs and suited, connected hands that make strong hands keep their value multiway. Offsuit hands that win as top pair with a weak kicker lose it.',
    };
  }
  if (kind === 'caller-seat') {
    const order = positionsFor(a.players);
    const [x, y] = deal.change.seats;
    const behind = (seat) => order.indexOf(seat) > order.indexOf(a.heroPosition) || a.heroPosition === 'SB' || a.heroPosition === 'BB';
    return {
      what: `${x} vs ${y} calling`,
      tag: (spot) => `with ${callersOf(spot).join(' and ')} in`,
      takeaway: `Same price and the same number of players. Only who called the ${a.opponentPosition} open changes, ${x} or ${y}.`,
      why: behind(x) || behind(y)
        ? 'A caller in a later seat will have position on you after the flop, and a cold call from a seat with more players behind it is usually a stronger range.'
        : 'A cold call from an earlier seat, with more players still to act behind it, is usually a stronger range than one from a later seat.',
    };
  }
  if (kind === 'opener-seat') {
    const order = positionsFor(a.players);
    const [ra, rb] = deal.tables.map((t) => t.result.solverMeta?.openerRate);
    const [early, late] = [a.opponentPosition, b.opponentPosition].sort((x, y) => order.indexOf(x) - order.indexOf(y));
    return {
      what: `${early} vs ${late} open`,
      tag: (spot) => `against ${spot.opponentPosition}`,
      takeaway: [ra, rb].every(Number.isFinite) ? openerWords(deal, early, late)
        : `${early} opens into more players than ${late}. Expect a tighter range for the same price.`,
      why: 'An early opener has more players to get through. A later opener can include more weak hands, giving you more opportunities to call or 3-bet.',
    };
  }
  const [ca, cb] = [sortedCards(a.heroCards), sortedCards(b.heroCards)];
  const pair = ca[0][0] === ca[1][0];
  if (pair) {
    return {
      what: `${handClass(ca)} vs ${handClass(cb)}`,
      tag: (spot) => `with ${handClass(spot.heroCards)}`,
      takeaway: 'The bigger pair faces fewer overcards and beats more of the pairs that continue.',
      why: 'Both pairs flop a set equally often. The difference is how often they can win unimproved against the range that continues.',
    };
  }
  const suitedA = ca[0][1] === ca[1][1];
  const suitedB = cb[0][1] === cb[1][1];
  if (suitedA !== suitedB && ca[1][0] === cb[1][0]) {
    return {
      what: 'suited vs offsuit',
      tag: (spot) => `with ${handClass(spot.heroCards)}`,
      takeaway: 'Same ranks, different suits. Suited cards can flop a flush draw with just two matching cards on the board.',
      why: 'Flush draws give you more ways to continue when you miss a pair. The price and the opposing range still determine whether that extra equity changes the play.',
    };
  }
  // An ace can also play low. Compare wheel potential before looking at the kicker.
  const gapOf = (c) => RANKS_HIGH.indexOf(c[1][0]) - RANKS_HIGH.indexOf(c[0][0]);
  if (ca[0][0] === 'A' && (Number(ca[1][0]) <= 5) !== (Number(cb[1][0]) <= 5)) {
    const wheel = Number(ca[1][0]) <= 5 ? ca : cb;
    return {
      what: `${handClass(ca)} vs ${handClass(cb)}`,
      tag: (spot) => `with ${handClass(spot.heroCards)}`,
      takeaway: `${handClass(wheel)} can use both cards to make a five-high straight. The higher kicker helps when both hands pair the ace.`,
      why: 'Both hands block pocket aces. The lower kicker adds wheel potential, while the higher kicker beats more aces at showdown.',
    };
  }
  const connected = (gapOf(ca) <= 3) !== (gapOf(cb) <= 3) && RANKS_HIGH.indexOf(ca[0][0]) >= RANKS_HIGH.indexOf('J');
  return {
    what: `the ${RANK_WORD[ca[1][0]]} vs the ${RANK_WORD[cb[1][0]]}`,
    tag: (spot) => `with ${handClass(spot.heroCards)}`,
    takeaway: connected
      ? 'Check the gap between the cards. Closer ranks can make more straights together.'
      : 'When you pair the high card, the kicker can decide who wins at showdown.',
    why: connected
      ? 'Cards close together make straights, and a higher second card makes better pairs. Small offsuit or gapped hands rarely make anything strong enough to win a big pot.'
      : 'A higher second card wins more often when you pair, and is dominated by fewer of the hands that keep playing against you.',
  };
}

function openerWords(deal, early, late) {
  const at = (seat) => deal.tables.find((t) => t.spot.opponentPosition === seat);
  const [tight, wide] = [at(early), at(late)];
  const ratio = wide.result.solverMeta.openerRate / tight.result.solverMeta.openerRate;
  const clears = ratio >= 1.12 && tight.family === 'fold' && wide.family !== 'fold'
    ? `, so ${handClass(wide.spot.heroCards)} is worth this price only against the wider range` : '';
  return `${late} opens ${widerWords(ratio)}${ratio < 1.12 ? ` as ${early}` : ratio < 1.35 ? ` than ${early}` : ` as ${early}`}${clears}.`;
}

const DOING = { fold: 'folding', check: 'checking', call: 'calling', bet: 'betting', raise: 'raising', 'all-in': 'going all-in' };

/** How far ahead the shared right play is at each table: the evidence when the detail did not matter. */
function sameWords(deal, tag) {
  if (deal.tables[0].family !== deal.tables[1].family) return '';
  const other = deal.plays.find((p) => p !== deal.tables[0].family);
  const gaps = deal.tables.map((t) => familyEv(t.result, t.family) - familyEv(t.result, other));
  if (!gaps.every((g) => Number.isFinite(g) && g > 0)) return '';
  const where = (i) => (deal.change?.kind === 'line' ? `at table ${i + 1}` : tag(deal.tables[i].spot));
  return `${capital(DOING[deal.tables[0].family] ?? deal.labels[deal.tables[0].family])} beats ${DOING[other] ?? other} by ${gaps[0].toFixed(2)} BB ${where(0)} and ${gaps[1].toFixed(2)} BB ${where(1)}.`;
}

/**
 * The explanation shown on request: one line of what decides the pair, one line per table with the
 * solver's numbers, and the principle in a sentence or two. Every number is the solver's.
 */
export function explainFiftyFifty(deal) {
  const { what, why, tag, takeaway } = changeWords(deal);
  const tables = deal.tables.map((t) => {
    const other = deal.plays.find((p) => p !== t.family);
    const ev = familyEv(t.result, t.family);
    const otherEv = familyEv(t.result, other);
    const gap = otherEv === null ? null : ev - otherEv;
    return {
      cards: sortedCards(t.spot.heroCards).map(cardText).join(' '),
      seat: t.spot.heroPosition,
      versus: t.spot.spotType === 'rfi' ? null : [t.spot.opponentPosition, ...(t.spot.board?.length ? [] : callersOf(t.spot))].join(' + '),
      play: deal.labels[t.family],
      rate: Math.round(t.rate),
      ev: bb2(ev),
      gap: gap === null ? null : bb2(gap),
      over: deal.labels[other],
      tag: tag(t.spot),
    };
  });
  const [ta, tb] = deal.tables;
  // Compare the advantage over the other choice. Both plays' absolute EVs can move
  // together, so a change in one action's EV alone cannot explain a switch.
  const [key, other] = deal.plays[0] === 'fold' ? [...deal.plays].reverse() : deal.plays;
  const edge = (t) => familyEv(t.result, key) - familyEv(t.result, other);
  const delta = edge(ta) - edge(tb);
  const shift = Math.abs(delta) < 0.005 ? 'The EV gap is unchanged to 0.01 BB.'
    : `${deal.labels[key]} gains ${Math.abs(delta).toFixed(2)} BB relative to ${deal.labels[other].toLowerCase()} ${tag((delta > 0 ? ta : tb).spot)}.`;
  const headline = deal.same ? `Same play at both. ${shift}` : `${capital(what)} flips it. ${shift}`;
  const reasons = deal.change?.kind === 'line' ? [why, postflopWhy(deal)].filter(Boolean).join(' ') : postflopWhy(deal) ?? why;
  return { headline, tables, why: reasons, lead: leadLine(deal, tag), takeaway: [takeaway, sameWords(deal, tag)].filter(Boolean).join(' '), history: historyWords(deal) };
}

/**
 * After the flop the general line ("only your hand changes") is the question; the answer is each
 * table's own reason, from the same lesson text the trainer's analysis uses, so 50/50 never
 * explains less than the other rooms.
 */
function postflopWhy(deal) {
  if (!deal.tables.every((t) => t.spot.board?.length >= 3 && t.result?.actions?.length)) return null;
  const parts = deal.tables.map((t) => {
    const best = [...t.result.actions].sort((x, y) => (y.frequency ?? 0) - (x.frequency ?? 0))[0];
    let text = null;
    try { text = lessonFor({ spot: t.spot, result: t.result, best })?.text ?? null; } catch { text = null; }
    return text ? `With ${sortedCards(t.spot.heroCards).map(cardText).join(' ')}: ${text}` : null;
  });
  return parts.every(Boolean) ? parts.join(' ') : null;
}

// ---------------------------------------------------------------------------------------------
// The hand history in words: a short tag for the line, and what that line leaves the opponent.
// ---------------------------------------------------------------------------------------------

const listWords = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/** The streets before this one in a few words: "a flop c-bet, turn checked through". */
export function lineTag(spot) {
  const log = dailyActionLog(spot);
  const parts = [];
  for (const street of ['flop', 'turn']) {
    if (street === spot.street || !log.some((e) => e.type === 'deal' && e.street === street)) continue;
    const moves = log.filter((e) => e.street === street && e.position && e.type !== 'deal');
    const bet = moves.find((e) => e.type === 'bet');
    if (!bet) { parts.push(`${street} checked through`); continue; }
    const who = bet.isHero ? 'your' : `${bet.position}'s`;
    parts.push(`${who} ${street} bet ${moves.some((e) => e.type === 'call') ? 'called' : 'not called'}`);
  }
  return parts.join(', ');
}

/** What the line leaves the opponent, from the solve's own range at the decision. */
export function rangeAfterLine(spot, result) {
  if (!spot.board?.length) {
    const rate = result?.solverMeta?.openerRate;
    return Number.isFinite(rate) && spot.spotType !== 'rfi' ? `In this solve ${spot.opponentPosition} opens ${Math.round(rate)}% of hands from that seat, so that is the range you are up against.` : null;
  }
  const v = factsFor(spot, result)?.villain;
  if (!v) return null;
  const parts = BUCKETS.filter((b) => v[b] >= 0.1).sort((x, y) => v[y] - v[x]).slice(0, 3)
    .map((b) => `${Math.round(v[b] * 100)}% ${BUCKET_WORDS[b]}`);
  return parts.length ? `The betting so far leaves ${spot.opponentPosition} with ${listWords(parts)}.` : null;
}

/**
 * Why the history matters, without retelling it (the History button shows the line): what the
 * betting so far leaves the opponent, once when both tables share it, per table when it differs.
 */
function historyWords(deal) {
  const ranges = deal.tables.map((t) => rangeAfterLine(t.spot, t.result));
  if (!ranges.every(Boolean)) return null;
  if (ranges[0] === ranges[1]) return ranges[0];
  return ranges.map((text, i) => `At table ${i + 1}: ${text}`).join(' ');
}

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
