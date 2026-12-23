// Facts about a postflop decision, measured from both ranges at the decision rather than assumed.
// The written reasons (lesson.js, insight.js) say "your range leads", "their range
// is capped", "worse hands call", "this size is polarized" only when these numbers say so.
//
// A picture is both ranges at the hero's node, from the solver (live solves, the 50/50 pack) or a
// flop pack:
//   { actions: [{ id, size }],                       the hero's options, in the order of `f`
//     hero:    { hands: ['AsKd', ...], w: [...], eq?: [...], f?: [...] },   f is action-major
//     villain: { hands: [...], w: [...], eq?: [...] } }
// w are reach weights (any scale), eq showdown equities (0–1) at the node when the solver gave them.
import { evaluateHand, heroDraws, heroMadeHand, postflopStrength } from './simulation.js';

const SUITS = ['c', 'd', 'h', 's'];
const STRONG = new Set(['quads or better', 'full houses', 'flushes', 'straights', 'sets', 'trips', 'two pair']);
const TOP = new Set(['overpairs', 'top pair']);
const WEAK = new Set(['underpairs', 'weaker pairs']);
export const BUCKETS = ['strong', 'top', 'weak', 'draw', 'air'];
export const BUCKET_WORDS = {
  strong: 'two pair or better', top: 'top pair or an overpair', weak: 'weaker pairs', draw: 'draws without a pair', air: 'no pair and no big draw',
};

const split = (key) => [key.slice(0, 2), key.slice(2, 4)];
const ORDER = '23456789TJQKA';
/** "QJo", "J9s", "77": the 13x13 class of two cards. */
export function classOf(cards) {
  const [a, b] = [...cards].sort((x, y) => ORDER.indexOf(y[0]) - ORDER.indexOf(x[0]));
  return a[0] === b[0] ? a[0] + b[0] : a[0] + b[0] + (a[1] === b[1] ? 's' : 'o');
}
/** The heaviest classes in a weighted list, as names ("QJo", "KTs"). */
function topClasses(entries, n = 2) {
  const by = new Map();
  for (const x of entries) { const c = classOf(x.cards); by.set(c, (by.get(c) ?? 0) + x.weight); }
  return [...by].sort((a, b) => b[1] - a[1]).slice(0, n).map(([c]) => c);
}

const GLYPH = { s: '♠', h: '♥', d: '♦', c: '♣' };
const SHOWN = 4;
/** One hand by name: the exact cards for a flush (only one suit makes it), else its class. */
const handName = (x, kind) => (kind === 'flushes'
  ? [...x.cards].sort((a, b) => ORDER.indexOf(b[0]) - ORDER.indexOf(a[0])).map((c) => `${c[0] === 'T' ? '10' : c[0]}${GLYPH[c[1]]}`).join('')
  : classOf(x.cards));
/**
 * One side of the matchup (the hands that beat you, or the ones you beat) as a list of kinds, most
 * common first: [{ kind, share, hands, more }]. `share` is of this side; `hands` are the most common
 * few and `more` counts the rest. Hands the range almost never holds are left out.
 */
function handGroups(entries) {
  const total = entries.reduce((s, x) => s + x.weight, 0);
  if (!(total > 0)) return [];
  const kinds = new Map();
  for (const x of entries) {
    const kind = x.bucket === 'draw' ? 'draws' : x.kind;
    if (!kinds.has(kind)) kinds.set(kind, { weight: 0, hands: new Map() });
    const g = kinds.get(kind);
    const name = handName(x, kind);
    g.weight += x.weight;
    g.hands.set(name, (g.hands.get(name) ?? 0) + x.weight);
  }
  return [...kinds].map(([kind, g]) => {
    const hands = [...g.hands].sort((a, b) => b[1] - a[1]);
    const real = hands.filter(([, w]) => w >= hands[0][1] * 0.05).map(([name]) => name);
    return { kind, share: g.weight / total, hands: real.slice(0, SHOWN), more: Math.max(0, real.length - SHOWN) };
  }).filter((g) => g.share >= 0.02).sort((a, b) => b.share - a.share);
}

/** Combos of a solver range string ("AA,AKs:0.5,AsQs:0.1"), minus dead cards, as { cards, weight }. */
export function parseRangeString(text, dead = []) {
  const out = [];
  for (const part of String(text ?? '').split(',')) {
    if (!part) continue;
    const [hand, w] = part.split(':');
    const weight = w === undefined ? 1 : Number(w);
    if (!(weight > 0)) continue;
    let combos = [];
    if (hand.length === 4) combos = [split(hand)];
    else {
      const [a, b, t] = hand;
      if (a === b) { for (let i = 0; i < 4; i += 1) for (let j = i + 1; j < 4; j += 1) combos.push([a + SUITS[i], b + SUITS[j]]); }
      else if (t === 's') for (const s of SUITS) combos.push([a + s, b + s]);
      else if (t === 'o') for (const s of SUITS) for (const u of SUITS) { if (s !== u) combos.push([a + s, b + u]); }
      else for (const s of SUITS) for (const u of SUITS) combos.push([a + s, b + u]);
    }
    for (const cards of combos) if (!cards.some((c) => dead.includes(c))) out.push({ cards, weight });
  }
  return out;
}

/** strong / top / weak / draw / air for one combo on this board. */
export function bucketOf(cards, board) {
  const { kind } = heroMadeHand(cards, board);
  if (STRONG.has(kind)) return 'strong';
  if (TOP.has(kind)) return 'top';
  if (WEAK.has(kind)) return 'weak';
  if (board.length < 5) {
    const d = heroDraws(cards, board);
    if (d.flush || d.straight === 'open-ended') return 'draw';
  }
  return 'air';
}

function mix(entries) {
  const out = { strong: 0, top: 0, weak: 0, draw: 0, air: 0 };
  let total = 0;
  for (const { bucket, weight } of entries) { out[bucket] += weight; total += weight; }
  if (total > 0) for (const b of BUCKETS) out[b] /= total;
  return { ...out, total };
}

function meanEq(side) {
  if (!side?.eq?.length) return null;
  let n = 0; let d = 0;
  side.eq.forEach((e, i) => { n += e * side.w[i]; d += side.w[i]; });
  return d > 0 ? n / d : null;
}

/**
 * Everything the written reasons may claim, measured. Returns null without a usable picture.
 *   hero, villain:  range shares by bucket (+ eq, the mean equity at the node, when known)
 *   byAction:       per hero option: share of the range that takes it and the bucket mix of those hands
 *   bucketPlays:    per bucket, how the hero range splits across the options
 *   vsHand:         the villain range against the hero's current made hand: better / tie / worse,
 *                   and the worse part split into pairs, draws and air; beatsYou and youBeat list
 *                   the hands on each side by kind
 *   heroBucket, heroKind
 */
export function pictureFacts(picture, { board = [], heroCards = [] } = {}) {
  const h = picture?.hero;
  const v = picture?.villain;
  if (!h?.hands?.length || !v?.hands?.length || board.length < 3) return null;
  const dead = new Set([...board, ...heroCards]);
  const heroEntries = h.hands.map((key, i) => ({ cards: split(key), weight: h.w[i], i }))
    .filter((x) => x.weight > 0 && !x.cards.some((c) => board.includes(c)))
    .map((x) => ({ ...x, bucket: bucketOf(x.cards, board) }));
  // Range against range: the hero's own cards are not removed here (vsHand removes them).
  const villainEntries = v.hands.map((key, i) => ({ cards: split(key), weight: v.w[i] }))
    .filter((x) => x.weight > 0 && !x.cards.some((c) => board.includes(c)))
    .map((x) => ({ ...x, bucket: bucketOf(x.cards, board) }));
  if (!heroEntries.length || !villainEntries.length) return null;
  const actions = picture.actions ?? [];
  const n = h.hands.length;
  const byAction = h.f?.length === actions.length * n ? actions.map((a, k) => {
    const taken = heroEntries.map((x) => ({ bucket: x.bucket, weight: x.weight * h.f[k * n + x.i] }));
    const m = mix(taken);
    const all = heroEntries.reduce((s, x) => s + x.weight, 0);
    return { id: a.id, size: a.size ?? 0, share: all > 0 ? m.total / all : 0, mix: m };
  }) : [];
  const bucketPlays = {};
  if (byAction.length) {
    for (const b of BUCKETS) {
      const inB = heroEntries.filter((x) => x.bucket === b);
      const tot = inB.reduce((s, x) => s + x.weight, 0);
      if (tot <= 0) continue;
      bucketPlays[b] = actions.map((a, k) => ({ id: a.id, size: a.size ?? 0, share: inB.reduce((s, x) => s + x.weight * h.f[k * n + x.i], 0) / tot }));
    }
  }
  // What the hero's cards remove from the villain range (range-vs-range weights ignore them):
  // the share of its strong and top-pair hands, and of its draws and no-pair hands, that use a hero card.
  let blocks = null;
  if (heroCards.length === 2) {
    const all = v.hands.map((key, i) => ({ cards: split(key), weight: v.w[i] }))
      .filter((x) => x.weight > 0 && !x.cards.some((c) => board.includes(c)));
    const share = (want) => {
      let tot = 0; let gone = 0;
      for (const x of all) {
        if (!want(bucketOf(x.cards, board))) continue;
        tot += x.weight;
        if (x.cards.some((c) => heroCards.includes(c))) gone += x.weight;
      }
      return tot > 0 ? gone / tot : 0;
    };
    blocks = { value: share((b) => b === 'strong' || b === 'top'), bluff: share((b) => b === 'draw' || b === 'air') };
  }
  let vsHand = null;
  if (heroCards.length === 2) {
    const me = evaluateHand([...heroCards, ...board]).score;
    let better = 0; let tie = 0; let total = 0;
    const worse = []; const tied = [];
    for (const x of villainEntries) {
      if (x.cards.some((c) => dead.has(c))) continue;
      const them = evaluateHand([...x.cards, ...board]).score;
      total += x.weight;
      if (them > me) better += x.weight;
      else if (them === me) { tie += x.weight; tied.push(x); }
      else worse.push(x);
    }
    const w = mix(worse);
    const better_ = villainEntries.filter((x) => !x.cards.some((c) => dead.has(c)) && evaluateHand([...x.cards, ...board]).score > me);
    const named = (list) => handGroups(list.map((x) => ({ ...x, kind: heroMadeHand(x.cards, board).kind })));
    vsHand = total > 0 ? {
      beatsYou: named(better_), youBeat: named(worse),
      worseMadeExamples: topClasses(worse.filter((x) => x.bucket === 'strong' || x.bucket === 'top' || x.bucket === 'weak')),
      betterExamples: topClasses(better_), tieExamples: topClasses(tied, 3),
      better: better / total, tie: tie / total, worse: w.total / total,
      worsePairs: (w.top + w.weak + w.strong) * w.total / total, worseDraws: w.draw * w.total / total, worseAir: w.air * w.total / total,
    } : null;
  }
  // Where the hero's hand sits in its own range: the share of the range below it, by equity at the
  // node when the solver gave it, else by the rough made-hand strength.
  let heroRank = null;
  if (heroCards.length === 2) {
    const key = (cards) => [...cards].sort().join('');
    const mineKey = key(heroCards);
    const score = h.eq?.length ? (x) => h.eq[x.i] : (x) => postflopStrength(x.cards, board).strength;
    const me = heroEntries.find((x) => key(x.cards) === mineKey);
    const mine = me ? score(me) : h.eq?.length ? null : postflopStrength(heroCards, board).strength;
    if (mine != null) {
      let below = 0; let all = 0;
      for (const x of heroEntries) { all += x.weight; if (score(x) < mine - 1e-9) below += x.weight; }
      heroRank = all > 0 ? below / all : null;
    }
  }
  return {
    heroRank,
    hero: { ...mix(heroEntries), eq: meanEq(h) },
    villain: { ...mix(villainEntries), eq: meanEq(v) },
    byAction,
    bucketPlays,
    vsHand,
    blocks,
    heroBucket: heroCards.length === 2 ? bucketOf(heroCards, board) : null,
    heroKind: heroCards.length === 2 ? heroMadeHand(heroCards, board).kind : null,
    street: board.length >= 5 ? 'river' : board.length === 4 ? 'turn' : 'flop',
  };
}

const CACHE = new WeakMap();
/** pictureFacts for a strategy result, once per result. */
export function factsFor(spot, result) {
  if (!result?.picture || !spot) return null;
  const key = `${(spot.board ?? []).join('')}|${(spot.heroCards ?? []).join('')}`;
  const hit = CACHE.get(result);
  if (hit?.key === key) return hit.facts;
  const facts = pictureFacts(result.picture, { board: spot.board ?? [], heroCards: spot.heroCards ?? [] });
  CACHE.set(result, { key, facts });
  return facts;
}

/** Who leads overall and at the top: { range, nuts } as 'hero' | 'villain' | 'even', with the numbers. */
export function advantages(facts) {
  if (!facts) return null;
  const { hero, villain } = facts;
  // Equity when the solver gave it, else the share of each range with top pair or better.
  const made = (s) => s.strong + s.top;
  const eqGap = hero.eq != null && villain.eq != null ? hero.eq - villain.eq : null;
  const range = eqGap != null ? (eqGap >= 0.08 ? 'hero' : eqGap <= -0.08 ? 'villain' : 'even')
    : (made(hero) - made(villain) >= 0.06 ? 'hero' : made(villain) - made(hero) >= 0.06 ? 'villain' : 'even');
  const ratio = (hero.strong + 0.01) / (villain.strong + 0.01);
  const nuts = hero.strong + villain.strong < 0.04 ? 'even' : ratio >= 1.5 ? 'hero' : ratio <= 1 / 1.5 ? 'villain' : 'even';
  return { range, nuts, eqGap, made: { hero: made(hero), villain: made(villain) }, strong: { hero: hero.strong, villain: villain.strong } };
}

/** The hero option matching an action and size (closest size of the same kind). */
export function actionFacts(facts, action) {
  if (!facts?.byAction?.length || !action) return null;
  const aggressive = (id) => !['fold', 'check', 'call'].includes(id);
  if (!aggressive(action.id)) return facts.byAction.find((a) => a.id === action.id) ?? null;
  const pool = facts.byAction.filter((a) => aggressive(a.id));
  if (action.id === 'all-in') return pool.find((a) => a.id === 'all-in') ?? pool.at(-1) ?? null;
  return pool.reduce((best, a) => (!best || Math.abs(Math.log((a.size || 1e-3) / (action.size || 1e-3))) < Math.abs(Math.log((best.size || 1e-3) / (action.size || 1e-3))) ? a : best), null);
}

/** All the aggressive options together (every size), as one share and mix. */
export function aggressiveFacts(facts) {
  const pool = (facts?.byAction ?? []).filter((a) => !['fold', 'check', 'call'].includes(a.id));
  if (!pool.length) return null;
  const share = pool.reduce((s, a) => s + a.share, 0);
  const m = { strong: 0, top: 0, weak: 0, draw: 0, air: 0 };
  for (const a of pool) for (const b of BUCKETS) m[b] += a.mix[b] * a.share;
  if (share > 0) for (const b of BUCKETS) m[b] /= share;
  return { share, mix: m };
}

/** How one bucket of the hero range plays: { aggressive, passive } shares (0–1). */
export function bucketAggression(facts, bucket) {
  const plays = facts?.bucketPlays?.[bucket];
  if (!plays) return null;
  const aggressive = plays.filter((p) => !['fold', 'check', 'call'].includes(p.id)).reduce((s, p) => s + p.share, 0);
  return { aggressive, passive: 1 - aggressive };
}

// ---------- pictures from the stored solves ----------

/** The flop packs' combo key: the two cards in plain string order (flop-packs.js comboKey). */
export const packKey = (cards) => [...cards].sort().join('');

/**
 * A flop pack picture for the hero's node, in the pack's suits. `map` relabels the live board's
 * suits to the pack's; the picture is returned in live suits.
 */
export function flopPackPicture(spot, node, heroIP, map) {
  const back = Object.fromEntries(Object.entries(map).map(([from, to]) => [to, from]));
  const live = (key) => split(key).map((c) => c[0] + back[c[1]]).join('');
  const heroRange = parseRangeString(spot.ranges[heroIP ? 1 : 0], spot.board);
  const villainRange = parseRangeString(spot.ranges[heroIP ? 0 : 1], spot.board);
  const hw = new Map(heroRange.map((x) => [packKey(x.cards), x.weight]));
  const keys = Object.keys(node.hands).filter((k) => hw.get(k) > 0);
  const k = node.actions.length;
  const f = [];
  for (let a = 0; a < k; a += 1) for (const key of keys) f.push((node.hands[key].f[a] ?? 0) / 100);
  // In position after a check, the opponent's range is what checked.
  let vw = new Map(villainRange.map((x) => [packKey(x.cards), x.weight]));
  if (heroIP && node.line?.[0] === 'check') {
    const first = spot.nodes.find((x) => !x.line?.length);
    const ci = first?.actions.findIndex((a) => a.id === 'check') ?? -1;
    if (first && ci >= 0) vw = new Map([...vw].map(([key, w]) => [key, w * ((first.hands[key]?.f[ci] ?? 0) / 100)]));
  }
  return {
    actions: node.actions.map((a) => ({ id: a.id, size: a.size ?? 0 })),
    hero: { hands: keys.map(live), w: keys.map((key) => hw.get(key)), f },
    villain: { hands: [...vw.keys()].map(live), w: [...vw.values()] },
  };
}
