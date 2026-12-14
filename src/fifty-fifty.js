/**
 * @module fifty-fifty
 * The 50/50 tab's dealer: two spots that differ in one detail (a card, the hero's seat, or the
 * opener's seat). Half the time the solver's leading play differs between them, half the time it
 * is the same. The player answers each table.
 *
 * The preflop dealer uses GTOpen. The postflop dealer uses the DCFR packs (fifty-postflop.js). A pair is
 * only dealt when both spots are solver-backed (`result.exact`) and both plays are clear, so the
 * right answer is never a coin flip.
 */
import { handWords } from './lesson.js';
import { preflopCommitted, updateSpot } from './game.js';
import { positionsFor } from './ranges.js';
import { buildSpotFromGraphNode } from './knowledge-graph.js';
import { contrastSpots, handClass, leadFamily } from './coach-lessons.js';

const RANKS = '23456789TJQKA';

/** A play counts as clear when its family takes at least this share of the strategy. */
export const FIFTY_CLEAR = 70;

/**
 * Templates: the curriculum's preflop heads-up spots, plus the seats each can move between
 * without changing the price (so a seat change keeps the rest of the spot identical).
 */
export const FIFTY_TEMPLATES = Object.freeze([
  { nodeId: 'pf-rfi', heroSeats: ['UTG', 'HJ', 'CO', 'BTN'] },
  { nodeId: 'pf-bb-defend', openerSeats: ['UTG', 'HJ', 'CO', 'BTN'] },
  { nodeId: 'pf-3bet-ip', pairs: [['HJ', 'UTG'], ['CO', 'UTG'], ['CO', 'HJ'], ['BTN', 'UTG'], ['BTN', 'HJ'], ['BTN', 'CO']] },
  { nodeId: 'pf-4bet-oop' },
]);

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

function withSeats(spot, { hero = spot.heroPosition, opener = spot.opponentPosition }) {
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
function changeOf(a, b) {
  if (a.heroPosition !== b.heroPosition) return { kind: 'hero-seat' };
  if (a.opponentPosition !== b.opponentPosition) return { kind: 'opener-seat' };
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
  return shuffle(out.filter(Boolean), random);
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
    ? [s.id, s.board.join(''), [...s.heroCards].sort().join(''), s.stackDepth].join(':') : `${s.heroPosition}>${s.opponentPosition}:${handClass(s.heroCards)}:${s.stackDepth}`;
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

/** What changed, in a few words, and the principle behind it. */
function changeWords(deal) {
  const [a, b] = deal.tables.map((t) => t.spot);
  const kind = deal.change?.kind;
  if (a.board?.length) {
    const describe = (s) => handWords(s.heroCards, s.board);
    const changed = (s) => cardText(s.heroCards[1]);
    const left = describe(a);
    const right = describe(b);
    const takeaway = left !== right
      ? `${changed(a)} gives you ${left}. ${changed(b)} gives you ${right}.`
      : `Both hands have ${left}. Swapping ${changed(a)} for ${changed(b)} ${deal.same ? 'keeps the same play' : 'changes the play'}.`;
    return {
      what: `${changed(a)} vs ${changed(b)}`, tag: (spot) => `with ${changed(spot)}`, takeaway,
      why: a.toCall ? `The price stays at ${a.toCall} BB into ${a.pot} BB. Compare which hands you beat and which bluffs your cards block.`
        : 'After the check, compare which worse hands can call a bet and which better hands might fold.',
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
  if (kind === 'opener-seat') {
    const order = positionsFor(a.players);
    const [ra, rb] = deal.tables.map((t) => t.result.solverMeta?.openerRate);
    const [early, late] = [a.opponentPosition, b.opponentPosition].sort((x, y) => order.indexOf(x) - order.indexOf(y));
    return {
      what: `${early} vs ${late} open`,
      tag: (spot) => `against ${spot.opponentPosition}`,
      takeaway: [ra, rb].every(Number.isFinite)
        ? `Same price. ${a.opponentPosition} opens about ${ra}% of hands in this solve and ${b.opponentPosition} opens ${rb}%.`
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
      versus: t.spot.spotType === 'rfi' ? null : t.spot.opponentPosition,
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
  return { headline, tables, why, takeaway };
}

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
