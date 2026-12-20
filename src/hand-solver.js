// Hand solver: the hidden "enter your own hand" tool (?room=solve, or Settings → Advanced & solver).
// Pure module with no DOM access, so the brute-force checks also run under `node --test`.
//
// A hand is a plain setup object, which also travels in the share link:
//   { players, stackDepth, heroPosition, heroCards: ['Ah','Kd'], board: ['Qs','7h','2c'],
//     actions: [['CO', 'raise', 2.5], ['BTN', 'call'], ...] }
// `actions` is the line in table order: type is fold | check | call | raise, and `to` is the
// street total for a raise (a bet is a raise from 0). replayHand() plays it on the simulator
// (simulation.js) and returns the engine spot (toSpot) at every decision the hero faced, so any
// spot in the line can be solved by the same router the trainer uses.
import { DECK, legalActions, positionsFor } from './game.js';
import { act, applyHeroAction, advance, heroSeat, heroToAct, newHand, potTotal, seatAt, toSpot, createRng } from './simulation.js';
import { leadingAction } from './strategy.js';
import { indifferenceBand, validSolverActions } from './solver-routing.js';

const RANKS = 'AKQJT98765432';
const SUITS = 'shdc';
const SUIT_SYMBOLS = { '♠': 's', '♥': 'h', '♦': 'd', '♣': 'c' };
const round2 = (n) => Math.round(n * 100) / 100;
const STREET_CARDS = { preflop: 0, flop: 3, turn: 4, river: 5 };

/** "Ah Kd", "AhKd", "A♥ 10♦", "ah,kd" → ['Ah', 'Kd']. Throws on anything else or a repeat. */
export function parseCards(text, { max = 52 } = {}) {
  const clean = String(text ?? '').trim().replace(/[♠♥♦♣]/g, (s) => SUIT_SYMBOLS[s]).replace(/10/g, 'T');
  if (!clean) return [];
  const squashed = clean.replace(/[\s,;/|-]+/g, '');
  if (squashed.length % 2) throw new Error(`“${text}” is not a list of cards. Write them like Ah Kd.`);
  const cards = [];
  for (let i = 0; i < squashed.length; i += 2) {
    const rank = squashed[i].toUpperCase();
    const suit = squashed[i + 1].toLowerCase();
    if (!RANKS.includes(rank) || !SUITS.includes(suit)) throw new Error(`“${squashed.slice(i, i + 2)}” is not a card. Use ranks AKQJT9–2 and suits s h d c.`);
    const card = rank + suit;
    if (cards.includes(card)) throw new Error(`${card} is listed twice.`);
    cards.push(card);
  }
  if (cards.length > max) throw new Error(`At most ${max} cards here.`);
  return cards;
}

export const formatCards = (cards = []) => cards.join(' ');

export function defaultSetup() {
  return { players: 6, stackDepth: 100, heroPosition: 'BTN', heroCards: ['Ah', 'Kd'], board: [], actions: [] };
}

/** Clamps an untrusted setup (from the form or a link) to something the simulator accepts. */
export function normalizeSetup(raw = {}) {
  const base = defaultSetup();
  const players = Math.min(9, Math.max(2, Math.round(Number(raw.players) || base.players)));
  const positions = positionsFor(players);
  const stackDepth = Math.min(500, Math.max(5, round2(Number(raw.stackDepth) || base.stackDepth)));
  const heroPosition = positions.includes(raw.heroPosition) ? raw.heroPosition : positions.includes(base.heroPosition) ? base.heroPosition : positions.at(-3) ?? positions[0];
  const cardList = (list, max) => (Array.isArray(list) ? list : []).filter((c) => typeof c === 'string' && DECK.includes(c)).slice(0, max);
  const actions = (Array.isArray(raw.actions) ? raw.actions : [])
    .filter((a) => Array.isArray(a) && positions.includes(a[0]) && ['fold', 'check', 'call', 'raise', 'bet'].includes(a[1]))
    .map(([p, type, to]) => (type === 'raise' || type === 'bet' ? [p, 'raise', round2(Number(to) || 0)] : [p, type]));
  return { players, stackDepth, heroPosition, heroCards: cardList(raw.heroCards, 2), board: cardList(raw.board, 5), actions };
}

/**
 * Plays the setup's line. Returns { hand, decisions, error, applied }:
 * - decisions: [{ index, spot, legal, action }] one per hero decision, `index` being the line
 *   position of the hero's action (or actions.length for the decision the hero faces now);
 * - applied: how many actions of the line were played before an error, if any.
 * The board is used in order; a street the line reaches without board cards gets random ones,
 * and `hand.board` says which, so the form can keep them.
 */
export function replayHand(raw, { seed = 1 } = {}) {
  const setup = normalizeSetup(raw);
  const known = [...setup.heroCards, ...setup.board];
  if (new Set(known).size !== known.length) return { setup, hand: null, decisions: [], applied: 0, error: 'A card is used twice between your hand and the board.' };
  if (setup.heroCards.length !== 2) return { setup, hand: null, decisions: [], applied: 0, error: 'Enter your two hole cards.' };
  const hand = newHand({ players: setup.players, stackDepth: setup.stackDepth, heroPosition: setup.heroPosition, seed });
  const rng = createRng(seed + 7);
  const rest = DECK.filter((card) => !known.includes(card));
  for (let i = rest.length - 1; i > 0; i -= 1) { const j = Math.floor(rng() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  for (const seat of hand.seats) seat.cards = seat.isHero ? [...setup.heroCards] : [rest.pop(), rest.pop()];
  // The simulator deals the flop as the deck's last three cards, then one card per street.
  hand.deck = [...rest, ...setup.board.slice(3).reverse(), ...setup.board.slice(0, 3)];
  const decisions = [];
  const capture = (index) => {
    const spot = toSpot(hand, 'hand');
    decisions.push({ index, street: hand.street, spot, legal: legalActions(spot), action: null });
  };
  let applied = 0;
  for (const [position, type, to = 0] of setup.actions) {
    if (hand.complete) return { setup, hand, decisions, applied, error: `The hand is over before ${position} ${type}.` };
    if (hand.queue[0] !== position) return { setup, hand, decisions, applied, error: `${position} is not next to act (${hand.queue[0]} is).` };
    const seat = seatAt(hand, position);
    if (seat.isHero) capture(applied);
    act(hand, position, type, to);
    if (seat.isHero) decisions.at(-1).action = hand.log.findLast((e) => e.position === position);
    applied += 1;
  }
  if (heroToAct(hand)) capture(setup.actions.length);
  return { setup, hand, decisions, applied, error: null };
}

/** What the player to act may do next, for the line builder. Empty when the hand is over. */
export function actionOptions(hand) {
  if (!hand || hand.complete || !hand.queue.length) return { position: null, options: [] };
  const seat = seatAt(hand, hand.queue[0]);
  const toCall = round2(Math.max(0, hand.currentBet - seat.committed));
  const maxTo = round2(seat.stack + seat.committed);
  const pot = potTotal(hand);
  const options = toCall > 0
    ? [{ type: 'fold', label: 'Fold' }, { type: 'call', label: `Call ${round2(Math.min(toCall, seat.stack))}` }]
    : [{ type: 'check', label: 'Check' }];
  if (maxTo > hand.currentBet) {
    const minTo = round2(Math.min(maxTo, hand.currentBet + hand.minRaise));
    let targets;
    if (hand.street === 'preflop') {
      targets = hand.raises === 0 ? [2, 2.5, 3 + hand.limpers] : [2.5, 3, 4].map((m) => hand.currentBet * m);
    } else if (hand.currentBet === 0) {
      targets = [0.33, 0.5, 0.75, 1].map((f) => pot * f);
    } else {
      // Pot-relative raises: call first, then add a share of the pot that call makes.
      targets = [0.5, 1].map((f) => hand.currentBet + (pot + toCall) * f).concat(hand.currentBet * 3);
    }
    const seen = new Set();
    const verb = hand.currentBet === 0 ? 'Bet' : 'Raise to';
    for (const raw of targets) {
      const step = hand.street === 'preflop' ? 2 : 10;
      const to = round2(Math.max(minTo, Math.round(raw * step) / step || raw));
      if (to >= maxTo || seen.has(to)) continue;
      seen.add(to);
      options.push({ type: 'raise', to, label: `${verb} ${to}` });
    }
    options.push({ type: 'raise', to: maxTo, label: `All-in ${maxTo}` });
    return { position: seat.position, isHero: seat.isHero, toCall, minTo, maxTo, pot, options };
  }
  return { position: seat.position, isHero: seat.isHero, toCall, minTo: null, maxTo, pot, options };
}

/** The line a played hand took, as setup actions (blinds and deals left out). */
export function lineFromLog(log) {
  const line = [];
  for (const e of log) {
    if (e.type === 'fold' || e.type === 'check' || e.type === 'call') line.push([e.position, e.type]);
    else if (e.type === 'bet' || e.type === 'raise') line.push([e.position, 'raise', Number(e.label.match(/(\d+(?:\.\d+)?)\s*$/)?.[1])]);
  }
  return line;
}

/** Lets the simulator's default opponents act until the hero's turn, and returns the extra line. */
export function opponentsPlay(raw) {
  const { setup, hand, error } = replayHand(raw);
  if (error || !hand || hand.complete || heroToAct(hand)) return setup.actions;
  const start = hand.log.length;
  advance(hand);
  return [...setup.actions, ...lineFromLog(hand.log.slice(start))];
}

/** Folds every opponent up to the hero's turn (the usual way to reach a first-in spot). */
export function foldToHero(raw) {
  const { setup, hand, error } = replayHand(raw);
  if (error || !hand) return setup.actions;
  const actions = [...setup.actions];
  let guard = 0;
  while (!hand.complete && hand.queue.length && !heroToAct(hand) && guard < 20) {
    const position = hand.queue[0];
    const toCall = hand.currentBet - seatAt(hand, position).committed;
    const type = toCall > 0 ? 'fold' : 'check';
    act(hand, position, type);
    actions.push([position, type]);
    guard += 1;
  }
  return actions;
}

// ---------- share links ----------
export function encodeSetup(setup) {
  const json = JSON.stringify(normalizeSetup(setup));
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeSetup(text) {
  try {
    const binary = atob(String(text).replace(/-/g, '+').replace(/_/g, '/'));
    const json = new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
    return normalizeSetup(JSON.parse(json));
  } catch {
    return null;
  }
}

// ---------- brute-force checks ----------
/**
 * Problems with one solver answer for one decision. `errors` break the contract every reference
 * must keep (solver-routing.js, strategy.js); `warnings` are numbers worth a second look.
 */
export function checkAnswer(actions, { legal = null, pot = 0, toCall = 0, exact = true } = {}) {
  const errors = [];
  const warnings = [];
  if (!Array.isArray(actions) || !actions.length) {
    if (legal?.length) errors.push('No actions in the answer.');
    return { errors, warnings };
  }
  const ids = actions.map((a) => a.id);
  if (new Set(ids).size !== ids.length) errors.push(`Duplicate action ids: ${ids.join(', ')}.`);
  for (const a of actions) {
    if (!Number.isFinite(a.frequency) || a.frequency < 0 || a.frequency > 100) errors.push(`${a.id}: frequency ${a.frequency} is not a percentage.`);
    if (!a.offTree && !Number.isFinite(a.ev)) errors.push(`${a.id}: EV ${a.ev} is not a number.`);
    if (Number.isFinite(a.ev) && Math.abs(a.ev) > 1000) errors.push(`${a.id}: EV ${a.ev} BB is out of range.`);
  }
  const onTree = actions.filter((a) => !a.offTree);
  const total = onTree.reduce((s, a) => s + (Number.isFinite(a.frequency) ? a.frequency : 0), 0);
  if (onTree.length && Math.abs(total - 100) > 0.6) errors.push(`Frequencies add up to ${round2(total)}%, not 100%.`);
  if (legal) {
    const legalIds = new Set(legal.map((a) => a.id));
    const extra = onTree.filter((a) => !legalIds.has(a.id)).map((a) => a.id);
    if (extra.length) errors.push(`Actions that are not legal here: ${extra.join(', ')}.`);
    const missing = legal.filter((a) => !ids.includes(a.id)).map((a) => a.id);
    if (missing.length && exact) warnings.push(`Legal actions with no answer: ${missing.join(', ')}.`);
  }
  if (toCall > 0 && ids.includes('check')) errors.push('Check offered while facing a bet.');
  if (toCall <= 0 && ids.includes('fold')) errors.push('Fold offered with nothing to call.');
  const fold = actions.find((a) => a.id === 'fold');
  if (fold && Number.isFinite(fold.ev) && Math.abs(fold.ev) > 0.01) warnings.push(`Fold EV is ${round2(fold.ev)} BB, not 0.`);
  const graded = onTree.filter((a) => !a.evModel && Number.isFinite(a.ev) && Number.isFinite(a.frequency));
  if (graded.length > 1) {
    const best = Math.max(...graded.map((a) => a.ev));
    const band = indifferenceBand(pot);
    const heavy = graded.filter((a) => a.frequency >= 50 && a.ev < best - band * 4);
    for (const a of heavy) warnings.push(`${a.id} is played ${a.frequency}% but is ${round2(best - a.ev)} BB worse than the best EV.`);
  }
  return { errors, warnings };
}

/** Do two answers recommend clearly different plays? (each one's top action under 10% in the other) */
export function answersDisagree(a, b) {
  const lead = (x) => leadingAction(x.filter((y) => !y.offTree));
  const la = lead(a);
  const lb = lead(b);
  if (!la || !lb || la.id === lb.id) return false;
  const freq = (list, id) => list.find((x) => x.id === id)?.frequency ?? 0;
  return freq(b, la.id) < 10 && freq(a, lb.id) < 10 && la.frequency >= 50 && lb.frequency >= 50;
}

/**
 * Checks every source on one spot. `sources` is [{ name, lookup(spot) → record|null }];
 * `estimate(spot)` returns the built-in model's actions. Returns one entry per answering source
 * and the problems found.
 */
export function checkSpot(spot, sources, estimate) {
  const legal = legalActions(spot);
  const answers = [];
  const problems = [];
  for (const source of sources) {
    let record;
    try { record = source.lookup(spot); } catch (error) {
      problems.push({ level: 'error', source: source.name, text: `Threw: ${error?.message ?? error}` });
      continue;
    }
    if (!record) continue;
    if (!validSolverActions(record.actions)) problems.push({ level: 'warning', source: source.name, text: 'Answer fails validSolverActions, so the router ignores it.' });
    answers.push({ source: source.name, actions: record.actions, record });
  }
  if (estimate) {
    try {
      const actions = estimate(spot);
      answers.push({ source: 'Built-in estimate', actions, estimate: true });
    } catch (error) {
      problems.push({ level: 'error', source: 'Built-in estimate', text: `Threw: ${error?.message ?? error}` });
    }
  }
  for (const answer of answers) {
    const { errors, warnings } = checkAnswer(answer.actions, { legal, pot: spot.pot, toCall: spot.toCall, exact: !answer.estimate });
    for (const text of errors) problems.push({ level: 'error', source: answer.source, text });
    for (const text of warnings) problems.push({ level: 'warning', source: answer.source, text });
  }
  const solved = answers.filter((a) => !a.estimate);
  for (let i = 0; i < solved.length; i += 1) {
    for (let j = i + 1; j < solved.length; j += 1) {
      if (answersDisagree(solved[i].actions, solved[j].actions)) {
        problems.push({ level: 'warning', source: `${solved[i].source} vs ${solved[j].source}`, text: 'The two solvers recommend clearly different plays.' });
      }
    }
  }
  return { legal, answers, problems };
}

/**
 * Deals one random hand and plays it to the end: opponents use the simulator's default play, and
 * the hero samples each decision from `choose(spot, legal, rng)` (default: uniform over legal
 * actions, so the line wanders into unusual spots). Returns the setup that replays it.
 */
export function randomSetup({ seed = 1, players = 6, stackDepth = 100, choose = null } = {}) {
  const rng = createRng(seed);
  const hand = newHand({ players, stackDepth, seed: seed * 31 + 5 });
  let guard = 0;
  while (!hand.complete && guard < 60) {
    guard += 1;
    advance(hand);
    if (!heroToAct(hand)) break;
    const spot = toSpot(hand, 'hand');
    const legal = legalActions(spot);
    if (!legal.length) break;
    const pick = choose ? choose(spot, legal, rng) : legal[Math.floor(rng() * legal.length)];
    applyHeroAction(hand, pick);
  }
  const hero = heroSeat(hand);
  return normalizeSetup({ players, stackDepth, heroPosition: hero.position, heroCards: hero.cards, board: hand.board, actions: lineFromLog(hand.log) });
}

/**
 * Brute force: `count` random hands, every hero decision in each checked against every source.
 * Returns { hands, decisions, answers, problems: [{ seed, index, street, level, source, text, setup }] }.
 * `prepare(spot)` may run a solve before the sources are read (the live solver); `prepareHand(hand)`
 * loads per-hand data first. `onProgress(done)` lets a page yield between hands.
 */
export async function bruteForce({ count = 100, seed = 1, players = 6, stackDepth = 100, sources = [], estimate = null, prepare = null, prepareHand = null, onProgress = null, shouldStop = null } = {}) {
  const report = { hands: 0, decisions: 0, answers: 0, bySource: {}, problems: [] };
  for (let n = 0; n < count; n += 1) {
    if (shouldStop?.()) break;
    const handSeed = seed + n;
    let setup;
    try { setup = randomSetup({ seed: handSeed, players, stackDepth }); } catch (error) {
      report.problems.push({ seed: handSeed, index: -1, street: '', level: 'error', source: 'Simulator', text: `Dealing threw: ${error?.message ?? error}`, setup: null });
      continue;
    }
    // Data that loads per hand (the solved flop files) must be in before the spots are built.
    if (prepareHand) { try { await prepareHand(replayHand(setup).hand); } catch { /* missing data: other sources still answer */ } }
    const { decisions, error } = replayHand(setup);
    if (error) report.problems.push({ seed: handSeed, index: -1, street: '', level: 'error', source: 'Replay', text: error, setup });
    for (const decision of decisions) {
      if (prepare) { try { await prepare(decision.spot); } catch { /* a failed solve just leaves the other sources */ } }
      const { answers, problems } = checkSpot(decision.spot, sources, estimate);
      report.decisions += 1;
      report.answers += answers.length;
      for (const a of answers) report.bySource[a.source] = (report.bySource[a.source] ?? 0) + 1;
      for (const p of problems) report.problems.push({ seed: handSeed, index: decision.index, street: decision.street, ...p, setup });
    }
    report.hands += 1;
    if (onProgress) await onProgress(report.hands);
  }
  return report;
}
