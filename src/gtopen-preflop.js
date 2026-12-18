// GTOpen preflop reference (Apache-2.0, https://github.com/MatthewPDingle/GTOpen).
// Precomputed packs of 6-max preflop solves, built by tools/gtopen/ and served from
// data/solver-packs/: every heads-up raising line, and (where a pack has them) the decisions
// after an open and one or two cold calls, before anyone re-raises. The shipped packs do not allow limping. Each node lists the actor's actions and,
// for every one of the 169 hand classes, the solved frequency and EV (bb) of each action.
// GTOpen solves the preflop tree with CFR; pots that reach the flop are valued by its
// equity-realization model, so a match is a strong reference but not a full solve.
import { legalActions, preflopCommitted } from './game.js';
import { canonicalHand } from './preflop-gto.js';

export const GTOPEN_PACK_URL = './data/solver-packs/gtopen-preflop-6max-100bb.json';
/** Packs by starting stack, in lookup order: a stack's small-blind pack comes first. */
export const GTOPEN_PACKS = [
  { stack: 40, url: './data/solver-packs/gtopen-preflop-6max-40bb.json' },
  { stack: 100, url: GTOPEN_PACK_URL },
  { stack: 200, url: './data/solver-packs/gtopen-preflop-6max-200bb.json' },
];

const close = (a, b, tolerance = 0.011) => Math.abs(a - b) <= tolerance;

function validatePack(pack) {
  if (!pack || !Array.isArray(pack.nodes) || !pack.game) throw new TypeError('A GTOpen pack needs a game and nodes.');
  for (const node of pack.nodes) {
    if (!node.actor || !Array.isArray(node.actions) || !node.hands) throw new TypeError('Each GTOpen node needs an actor, actions and hands.');
  }
}

/** The pack's action for one of the engine's legal actions, or undefined. */
function solverAction(action, nodeActions, invested) {
  const expected = action.id === 'all-in' ? 'jam' : action.id;
  return nodeActions.findIndex(({ kind, to }) => kind === expected
    && (kind === 'fold' || kind === 'check' || close(to - invested, action.size)));
}

/** Frequencies in tenths of a percent that total exactly 100. */
function roundedFrequencies(values) {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (!(total > 0)) return null;
  const scaled = values.map((value) => (value / total) * 1000);
  const tenths = scaled.map(Math.floor);
  let left = 1000 - tenths.reduce((sum, value) => sum + value, 0);
  const order = scaled.map((value, index) => [value - Math.floor(value), index]).sort((a, b) => b[0] - a[0]);
  for (const [, index] of order) {
    if (left <= 0) break;
    tenths[index] += 1;
    left -= 1;
  }
  return tenths.map((value) => value / 10);
}

/**
 * A solver provider for Leaky Aces' router: `(state) => record | null`. It answers preflop
 * decisions at the pack's table size, stack and rake when the hero, the last raiser and the
 * spot's named callers (if any) match a solved line, and the legal actions match the solved
 * node one for one.
 */
export function createGtopenPreflopProvider(packs) {
  const providers = (Array.isArray(packs) ? packs : [packs]).map(packProvider);
  return (state) => {
    for (const provider of providers) {
      const record = provider(state);
      if (record) return record;
    }
    return null;
  };
}

// Unconditional opening frequencies, weighted by physical combos (6 pairs, 4 suited, 12 offsuit).
// The pack reports frequencies per class, rounded to tenths of a percent.
function openingRate(node, index) {
  let combos = 0;
  let weighted = 0;
  for (const [hand, { f }] of Object.entries(node.hands)) {
    const n = hand.length === 2 ? 6 : hand.endsWith('s') ? 4 : 12;
    const total = f.reduce((sum, value) => sum + value, 0);
    if (!(total > 0)) return null;
    combos += n;
    weighted += n * f[index] / total;
  }
  return combos === 1326 ? Math.round(weighted / combos * 1000) / 10 : null;
}

const sameSeats = (a, b) => a.length === b.length && a.every((seat) => b.includes(seat));

/**
 * The players besides the hero and the opener who called the open, or null when the spot's
 * players don't add up. A heads-up spot has none. A multiway spot names its callers in
 * `activePositions`; the pack only holds lines where nobody has re-raised them.
 */
function coldCallers(state) {
  const inPot = state.playersInPot ?? state.activePositions?.length ?? 2;
  if (inPot <= 2) return [];
  const callers = (state.activePositions ?? []).filter((seat) => seat !== state.heroPosition && seat !== state.opponentPosition);
  return callers.length === inPot - 2 && new Set(callers).size === callers.length ? callers : null;
}

function packProvider(pack) {
  validatePack(pack);
  const { game } = pack;
  const byActor = new Map();
  const opens = new Map();
  for (const node of pack.nodes) {
    if (!node.raisers.length && !node.callers?.length) opens.set(node.actor, {
      node,
      rates: node.actions.map((a, i) => a.kind === 'raise' ? openingRate(node, i) : null),
    });
    if (!byActor.has(node.actor)) byActor.set(node.actor, []);
    byActor.get(node.actor).push(node);
  }
  return (state) => {
    if (!state || state.street !== 'preflop' || state.complete || !state.heroCards?.length) return null;
    if ((state.players ?? 6) !== game.players || !close(state.stackDepth ?? 100, game.stack)) return null;
    if ((state.rakeRate ?? 0) !== game.rakeRate) return null;
    const callers = coldCallers(state);
    if (!callers) return null;
    const invested = preflopCommitted(state);
    const toCall = state.toCall ?? 0;
    const node = (byActor.get(state.heroPosition) ?? []).find((candidate) => {
      const last = candidate.raisers.at(-1);
      if (last && last.position !== state.opponentPosition) return false;
      if (!sameSeats(candidate.callers ?? [], callers)) return false;
      return close(candidate.pot, state.pot) && close(candidate.toCall, toCall) && close(candidate.invested, invested);
    });
    if (!node) return null;
    const key = canonicalHand(state.heroCards);
    const hand = node.hands[key];
    if (!hand || hand.f?.length !== node.actions.length || hand.ev?.length !== node.actions.length) return null;
    if (!hand.ev.every(Number.isFinite) || !hand.f.every((f) => Number.isFinite(f) && f >= 0 && f <= 100)) return null;

    const legal = legalActions(state);
    if (legal.length !== node.actions.length) return null;
    const picks = legal.map((action) => solverAction(action, node.actions, node.invested));
    if (picks.some((index) => index < 0) || new Set(picks).size !== picks.length) return null;
    const frequencies = roundedFrequencies(picks.map((index) => hand.f[index]));
    if (!frequencies) return null;

    // A finite CFR run can give a rarely visited branch higher counterfactual EV than
    // the average strategy's favourite. Never charge that discrepancy as a player error.
    const leader = frequencies.indexOf(Math.max(...frequencies));
    const regret = Math.max(...hand.ev) - hand.ev[picks[leader]];
    const opener = node.raisers[0];
    const opening = opens.get(opener?.position);
    const openIndex = opening?.node.actions.findIndex((a) => a.kind === 'raise' && close(a.to, opener.to));
    const priorOpen = opener?.position === node.actor && openIndex >= 0 ? opening.node.hands[key]?.f[openIndex] : null;
    const gradeWarning = priorOpen === 0
      ? 'The saved strategy shows 0% for the earlier open with this hand.'
      : Math.round(regret * 100) > 4
        ? 'The most frequent play and the highest EV disagree by more than the grading tolerance in this solve.'
        : null;

    return {
      actions: legal.map((action, i) => ({
        id: action.id,
        size: action.size,
        frequency: frequencies[i],
        ev: hand.ev[picks[i]],
      })),
      source: `GTOpen preflop solve · ${game.players}-max ${game.stack} BB${game.limp === 'SB' ? ', small blind may complete' : ''}`,
      solverOrigin: 'verified',
      solverMeta: {
        algorithm: 'GTOpen preflop CFR',
        gradeWarning,
        priorOpen,
        openerRate: node.raisers.length === 1 ? opening?.rates[openIndex] ?? null : null,
        callers: node.callers ?? [],
        engine: pack.engine,
        revision: pack.revision,
        iterations: pack.iterations,
        bestResponseGapBB: pack.bestResponseGapBB,
        modeledContinuation: true,
        street: 'preflop',
      },
    };
  };
}
