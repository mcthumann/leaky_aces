// Plain words about bet sizes. Before acting: the usual sizes for this kind of bet, without giving
// away this spot's answer. After acting: why the strategy's size is the size it is.
// Sizes here are a wager's added chips (`size`), as in sizingGuide and the slider; preflop totals
// add the chips already committed.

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

/** Before acting: the usual sizes for this kind of wager. Never names this spot's best size. */
export function sizeConvention(spot) {
  switch (kindOf(spot)) {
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
export function sizeReason(spot, size, committed = 0) {
  if (!(size > 0)) return '';
  const total = r1(committed + size);
  const pot = spot?.pot ?? 0;
  switch (kindOf(spot)) {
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
      return `Raising to ${total} BB${facing > 0 ? `, about ${r1(total / facing)} times the bet,` : ''} charges draws and gets value from the worse hands that bet, while keeping some bluffs in the raising range.`;
    }
    default: {
      const pct = pot > 0 ? Math.round((size / pot) * 100) : null;
      if (pct == null) return '';
      if (pct <= 40) return `A small bet (${pct}% of the pot) works with much of your range when the board suits you: it charges many hands a little and risks little when it is called.`;
      if (pct <= 100) return `A big bet (${pct}% of the pot) is for strong hands and draws: it builds the pot for value and makes draws pay to see the next card.`;
      return `An overbet (${pct}% of the pot) is used when you have many of the very best hands and they have few: strong hands and bluffs only.`;
    }
  }
}
