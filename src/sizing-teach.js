// Plain words about bet sizes. Before acting: the usual sizes for this kind of bet, without giving
// away this spot's answer. After acting: why the strategy's size is the size it is.
// Sizes here are a wager's added chips (`size`), as in sizingGuide and the slider; preflop totals
// add the chips already committed.

import { factsFor } from './spot-facts.js';
import { sizeFactsLine, sizingHint } from './fact-lines.js';

const r1 = (x) => Math.round(x * 10) / 10;

function kindOf(spot) {
  const pre = spot?.street === 'preflop' || !(spot?.board?.length);
  const toCall = spot?.toCall ?? 0;
  if (pre) {
    if (toCall === 0 && spot?.spotType !== 'rfi') return 'iso';
    if (spot?.spotType === 'rfi' || toCall <= 0.5 + 1e-9 && (spot?.heroPosition === 'SB' || toCall === 0)) return 'open';
    // Facing one open the price is the open minus what you posted; facing a 3-bet it is much bigger.
    const facingBet = toCall + (spot?.heroCommitted ?? 0);
    return facingBet >= 6 ? 'four' : 'three';
  }
  return toCall > 0 ? 'raise' : 'bet';
}

/**
 * Before acting: the usual sizes for this kind of wager, and after the flop, when the solve's ranges
 * are known, the two measured numbers that decide sizing here. Never names this spot's best size.
 */
export function sizeConvention(spot, result = null) {
  const facts = factsFor(spot, result);
  const kind = kindOf(spot);
  if (facts && kind === 'bet') {
    return `${sizingHint(facts, spot?.opponentPosition ?? 'their')} The marks show 50% and 100% of the pot.`;
  }
  switch (kind) {
    case 'open': return spot?.heroPosition === 'SB'
      ? 'Usual sizes: opens from the small blind are about 3 BB, a little bigger than elsewhere, because you play the rest of the hand out of position.'
      : 'Usual sizes: opens are 2 to 3 BB. That risks little to win the blinds, and still makes the players behind need a real hand to continue.';
    case 'iso': return 'Usual sizes: raising a limper is about 3 to 4 BB, plus about 1 BB for each extra limper.';
    case 'three': return 'Usual sizes: a 3-bet is about 3 times the open when you will act last after the flop, and about 4 times from the blinds or out of position.';
    case 'four': return 'Usual sizes: a 4-bet is a little over 2 times the 3-bet; deeper in, many 4-bets are simply all-in.';
    case 'raise': return 'Usual sizes: a raise after the flop is about 3 times the bet you face.';
    default: return 'Usual sizes: about a third of the pot when you bet much of your range on a board that suits you, about three quarters of the pot with strong hands and draws. The marks show 50% and 100% of the pot.';
  }
}

/**
 * After acting: one sentence on why `size` (added chips) is the size, for the review.
 * `committed` is what you had already put in this street (preflop blinds and opens).
 */
export function sizeReason(spot, size, committed = 0, result = null) {
  if (!(size > 0)) return '';
  const facts = factsFor(spot, result);
  const kind = kindOf(spot);
  if (facts && (kind === 'bet' || kind === 'raise')) {
    const id = (spot.effectiveStack ?? Infinity) <= size + 1e-6 ? 'all-in' : kind === 'raise' ? 'raise' : 'bet';
    const line = sizeFactsLine(spot, facts, { id, size }, { opp: spot.opponentPosition ?? 'their' });
    if (line) return line;
  }
  const total = r1(committed + size);
  const pot = spot?.pot ?? 0;
  switch (kind) {
    case 'open': return total <= 2.6
      ? `A small open (${total} BB) risks little to win the 1.5 BB in the blinds; the blinds still have to defend with weaker hands at a good price.`
      : `A ${total} BB open is a little bigger because ${spot?.heroPosition === 'SB' ? 'you will be out of position against the big blind' : 'the blinds and players behind call more often against a small one'}.`;
    case 'three': {
      const open = (spot?.toCall ?? 0) + (spot?.heroCommitted ?? 0);
      const times = open > 0 ? r1(total / open) : null;
      return `This 3-bet to ${total} BB${times ? ` is about ${times} times the open` : ''}: big enough that the opener can't call profitably with weak hands, ${spot?.heroPosition === 'SB' || spot?.heroPosition === 'BB' ? 'and bigger out of position because the opener will act last after the flop' : 'and smaller in position because you act last after the flop'}.`;
    }
    case 'iso': return `Raising the limp to ${total} BB charges the hands that limped and often takes the pot at once; out of position you want it bigger than an open.`;
    case 'four': return `A 4-bet to ${total} BB commits a large share of the stacks: it is for very strong hands and a few hands that block them.`;
    case 'raise': {
      const facing = spot?.toCall ?? 0;
      return `This spot has no solve to measure the ranges from, so here is the rule of thumb: a raise after the flop is usually about 3 times the bet${facing > 0 ? `, and raising to ${total} BB is about ${r1(total / facing)} times it` : ''}. Raises are mostly strong hands and some bluffs; medium hands call.`;
    }
    default: {
      // No solve to measure from (a training estimate): say so, and give the rule of thumb only.
      const pct = pot > 0 ? Math.round((size / pot) * 100) : null;
      if (pct == null) return '';
      const rule = 'This spot has no solve to measure the ranges from, so here is the rule of thumb: ';
      if (pct <= 40) return `${rule}a small bet (${pct}% of the pot) suits a range that leads overall, betting many hands for a little.`;
      if (pct <= 65) return `${rule}a middle size (${pct}% of the pot) sits between a small bet with many hands and a big bet with only strong hands and bluffs.`;
      if (pct <= 100) return `${rule}a big bet (${pct}% of the pot) suits a range with more of the strongest hands, betting them and some bluffs.`;
      return `${rule}an overbet (${pct}% of the pot) needs many of the very best hands while the other range has few.`;
    }
  }
}
