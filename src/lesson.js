// The lesson line: the poker reason for a decision, in one or two sentences, for every grade.
// It names what you hold and what the board is, then the mechanism (who folds, who calls, what the
// price needs, what showdown value is worth), then the play and how often yours is acceptable.
// On a miss it speaks to the play you made, not only to the right one. EVs are evidence for the
// sentence, never the sentence (insight.js keeps them under it).
// Pure text from the spot, the strategy result and the measured numbers.
import { getBoardTexture, isInPosition, positionsFor } from './game.js';
import { handKind } from './hand-read.js';
import { heroDraws, pairedBoardTwoPair } from './simulation.js';
import { advantages, factsFor } from './spot-facts.js';
import { rangeCombos } from './reasoning.js';
import { bucketPlayWords, inTen, kindWords, standingWords, timesInTen } from './fact-lines.js';

const RANKS = '23456789TJQKA';
const rv = (card) => RANKS.indexOf(card[0]) + 2;
const RANK_WORD = { A: 'ace', K: 'king', Q: 'queen', J: 'jack', T: 'ten', 9: 'nine', 8: 'eight', 7: 'seven', 6: 'six', 5: 'five', 4: 'four', 3: 'three', 2: 'two' };
const SUIT = { s: '♠', h: '♥', d: '♦', c: '♣' };
const cardText = (c) => `${c[0] === 'T' ? '10' : c[0]}${SUIT[c[1]] ?? ''}`;
const rankText = (c) => (c[0] === 'T' ? '10' : c[0]);
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const pctOf = (x) => `${Math.round(x)}%`;
const pc = (x) => `${Math.round(x * 100)}%`;
const round1 = (x) => Math.round(x * 10) / 10;

export const kindOf = (id = '') => (id === 'fold' ? 'fold' : id === 'check' ? 'check' : id === 'call' ? 'call'
  : id === 'all-in' ? 'shove' : id === 'raise' ? 'raise' : 'bet');
const AGGRESSIVE = new Set(['bet', 'raise', 'shove']);
const AGGRESSIVE_IDS = ['bet', 'raise', 'shove'];
const round2 = (x) => Math.round(x * 100) / 100;

const MADE = {
  'quads or better': 'quads or better', 'full houses': 'a full house', flushes: 'a made flush', straights: 'a made straight',
  sets: 'a set', trips: 'trips', 'two pair': 'two pair', overpairs: 'an overpair', 'top pair': 'top pair',
  underpairs: 'an underpair', 'weaker pairs': 'a pair below top pair', pairs: 'one pair',
};
const STRONG = new Set(['quads or better', 'full houses', 'flushes', 'straights', 'sets', 'trips', 'two pair']);
const MEDIUM = new Set(['overpairs', 'top pair', 'underpairs', 'weaker pairs', 'pairs']);

/** Flush and straight draws the hero's cards take part in (none on the river, none once made). */
export const drawsOf = heroDraws;

/** "a made straight with a flush draw", "an underpair", "king-high with a gutshot". */
export function handWords(hero, board) {
  if (hero.length !== 2 || board.length < 3) return '';
  const kind = handKind(hero, board);
  const draws = drawsOf(hero, board);
  const drawText = draws.flush && draws.straight ? 'a flush draw and a straight draw'
    : draws.flush ? 'a flush draw' : draws.straight === 'open-ended' ? 'an open-ended straight draw'
      : draws.straight === 'gutshot' ? 'a gutshot' : '';
  if (MADE[kind]) {
    const strongFlush = kind === 'straights' && draws.flush ? 'a made straight with a flush redraw' : '';
    const made = pairedBoardTwoPair(hero, board) ?? MADE[kind];
    return strongFlush || (drawText && kind !== 'flushes' ? `${made} with ${drawText}` : made);
  }
  // "Queen-high" only when the hole card is the hand's top card: 3-2 on A-K-7 is not "three-high".
  const high = [...hero].sort((a, b) => rv(b) - rv(a))[0];
  const base = rv(high) >= Math.max(...board.map(rv)) ? `${RANK_WORD[high[0]]}-high` : 'no pair';
  if (drawText) return `${base} with ${drawText}`;
  return base === 'no pair' ? 'no pair and no draw' : `${base} with no draw`;
}

/** "a paired 10♠ 10♦ 4♣ flop", "a dry Q♥ 7♣ 2♦ flop": the real cards, drawn as tiles in the write-up. */
export function boardWords(board, street) {
  if (board.length < 3) return '';
  const texture = getBoardTexture(board);
  const shown = board.map(cardText).join(' ');
  // The texture is read from the flop; later cards can change the suits. "Monotone" means three
  // cards of one suit: four of a suit is a four-flush, and three of a suit on four or five cards a
  // three-flush (weird-spots audit: K-Q-7-2-3 with four hearts was called "monotone").
  const suitMax = Math.max(...[...'shdc'].map((suit) => board.filter((card) => card[1] === suit).length));
  const flushWord = suitMax >= 5 ? 'five-flush' : suitMax === 4 ? 'four-flush'
    : suitMax === 3 && board.length > 3 && texture === 'monotone' ? 'three-flush' : '';
  const word = flushWord || ({ paired: 'paired', monotone: 'monotone', wet: 'wet', dry: 'dry' }[texture] ?? '');
  return `${word ? `a ${word} ` : 'a '}${shown} ${street}`;
}

/** Hands like "7-7", "J-10 offsuit", "A-Q suited" for preflop text. */
export function holeWords(hero) {
  if (hero.length !== 2) return '';
  const [a, b] = [...hero].sort((x, y) => rv(y) - rv(x));
  if (a[0] === b[0]) return `${rankText(a)}-${rankText(b)}`;
  return `${rankText(a)}-${rankText(b)} ${a[1] === b[1] ? 'suited' : 'offsuit'}`;
}

/** Seats still to act behind the hero preflop (they can still raise). */
function playersBehindPreflop(spot) {
  const order = positionsFor(spot.players ?? 6);
  const i = order.indexOf(spot.heroPosition);
  if (i < 0) return [];
  return order.slice(i + 1);
}

const EARLY = new Set(['UTG', 'UTG+1', 'UTG+2', 'MP', 'LJ']);

/**
 * The share of the opponent's range that dominates an unpaired hand: holds one of its ranks with a
 * better other card (A-Q against A-J, K-9 against Q-9). Null for a pair or without a range.
 */
export function dominatedShare(spot) {
  const hero = spot.heroCards ?? [];
  if (hero.length !== 2 || hero[0][0] === hero[1][0] || !spot.opponentPosition) return null;
  const combos = rangeCombos(spot.opponentRange ?? 'balanced', spot.opponentPosition, spot.opponentRangeWeights, spot.players, hero);
  let total = 0; let dom = 0;
  const [h, l] = hero.map(rv).sort((a, b) => b - a);
  for (const { cards, weight } of combos) {
    total += weight;
    const [a, b] = cards.map(rv).sort((x, y) => y - x);
    if (a === b) continue;
    const shares = [a, b].filter((r) => r === h || r === l);
    if (shares.length !== 1) continue;
    const other = a === shares[0] ? b : a;
    const mineOther = shares[0] === h ? l : h;
    if (other > mineOther) dom += weight;
  }
  return total > 0 ? dom / total : null;
}

/** Required equity for a call: what you put in over the final pot. */
export function priceOf(spot) {
  const toCall = spot?.toCall ?? 0;
  const pot = spot?.pot ?? 0;
  if (!(toCall > 0) || !(pot > 0)) return null;
  return { toCall, final: pot + toCall, need: (toCall / (pot + toCall)) * 100 };
}

/**
 * What bridges equity that beats the price to a fold (or equity under the price to a call): the
 * reasons raw equity is not what a hand realizes. Each one named only when it applies.
 */
function preflopBridges(spot, { kind, pair, small }) {
  const out = [];
  const behind = playersBehindPreflop(spot);
  const oop = spot.heroPosition === 'SB' || spot.heroPosition === 'BB' || !isInPosition(spot);
  if (oop) out.push('you play the rest of the hand out of position, so you realize well under your raw equity');
  if (behind.length && spot.heroPosition !== 'BB') out.push(`${behind.length === 1 ? `the ${behind[0]} is` : `${behind.join(' and ')} are`} still to act behind you and can raise`);
  // Measured, not assumed from the seat: how much of their range shares a card with yours and kicks it.
  const dom = !pair ? dominatedShare(spot) : null;
  if (dom != null && dom >= 0.2) out.push(`${Math.round(dom * 100)}% of ${spot.opponentPosition}'s range shares a card with yours and has a better kicker`);
  else if (dom == null && EARLY.has(spot.opponentPosition) && !pair) out.push(`an early-position range like ${spot.opponentPosition}'s holds many hands that dominate yours`);
  if (pair && small) out.push('a small pair mostly wins by flopping a set (about 1 flop in 8), and the rest of the time it faces overcards and more bets');
  if (kind === 'fold' && !out.length) out.push('the equity figure is against their whole range, and the hands that continue against you are stronger');
  return out;
}

const list = (items) => new Intl.ListFormat('en').format(items);

/** How often the strategy uses the player's action, as words, for a pick graded fine. */
function acceptance(mine, best, actions) {
  const freq = mine?.frequency ?? 0;
  const close = Number.isFinite(mine?.ev) && Number.isFinite(best?.ev) && Math.abs(best.ev - mine.ev) <= Math.max(0.05, Math.abs(best.ev) * 0.02);
  if (freq >= 40) return 'is one of the strategy\'s main plays here';
  if (freq >= 10) return `is part of the mix here (${round1(freq)}%)`;
  if (close) return `has nearly the same EV, so it is not a mistake, but the strategy chooses it only ${round1(freq)}% of the time`;
  return `is used only ${round1(freq)}% of the time`;
}

/**
 * The lesson for a decision: { text, rule } or null. The decision review leads with `text`.
 */
export function lessonFor(args) {
  const out = lessonCore(args);
  return out ? { ...out, price: /needs about \d+% equity|break-even price|has to win/.test(out.text) } : null;
}

function lessonCore({ spot, result, best, mine = null, tone = null, nums = {} }) {
  if (!spot || !best) return null;
  const hero = spot.heroCards ?? [];
  const board = spot.board ?? [];
  const street = spot.street ?? (board.length >= 5 ? 'river' : board.length === 4 ? 'turn' : board.length === 3 ? 'flop' : 'preflop');
  const actions = result?.actions ?? [];
  const b = kindOf(best.id);
  const m = mine ? kindOf(mine.id) : null;
  const missed = Boolean(mine && tone === 'miss' && m !== b);
  const okOther = Boolean(mine && m !== b && tone && tone !== 'miss');
  const opp = spot.opponentPosition ? `${spot.opponentPosition}` : 'they';
  const oppRange = spot.opponentPosition ? `${spot.opponentPosition}'s range` : 'their range';
  const oppHands = spot.opponentPosition ? `${spot.opponentPosition}'s hands` : 'their hands';
  const price = priceOf(spot);
  const tail = (text) => (okOther ? `${text} Your ${m === 'shove' ? 'all-in' : m} ${acceptance(mine, best, actions)}.` : text);
  const play = { fold: 'fold', check: 'check', call: 'call', bet: 'bet', raise: 'raise', shove: 'go all-in' }[b];

  if (street === 'preflop' || board.length < 3) return preflopLesson({ spot, result, best, mine, b, m, missed, okOther, price, tail, opp, actions });

  const kind = handKind(hero, board);
  const draws = drawsOf(hero, board);
  const hand = handWords(hero, board);
  // Measured facts about both ranges at this decision, when the solve gave them (spot-facts.js).
  // A reason below is only stated when these numbers support it.
  const F = factsFor(spot, result);
  const vs = F?.vsHand ?? null;
  const oppWord = spot.opponentPosition ?? 'their';
  const standing = F ? standingWords(F, oppWord) : '';
  const topOfRange = F?.heroRank == null || F.heroRank >= 0.75;
  const evOf = (id) => actions.find((a) => kindOf(a.id) === id && Number.isFinite(a.ev))?.ev;
  const boardText = boardWords(board, street);
  const strong = STRONG.has(kind);
  const medium = MEDIUM.has(kind);
  const drawing = draws.flush || draws.straight === 'open-ended';
  const facing = (spot.toCall ?? 0) > 0;
  const betShare = facing && spot.pot > spot.toCall ? Math.round((spot.toCall / (spot.pot - spot.toCall)) * 100) : null;
  const rest = street === 'river' ? '' : ', with more betting still to come';
  // The price, always with the required equity next to the measured one, and what bridges any gap
  // between them and the play (FB-07): realization, implied odds, or a plain "this is close".
  const closes = street === 'river' || nums.closes;
  const need = price ? Math.round(price.need) : null;
  // On the river the share of betting hands you beat is the equity, so a stored solve that carries
  // both ranges but no equity still gets its price compared.
  const equity = nums.equity ?? (vs && street === 'river' ? Math.round((vs.worse + vs.tie / 2) * 100) : null);
  const margin = price && equity != null ? equity - need : null;
  let priceBase = price && equity != null ? `a call needs about ${need}% equity (${round1(price.toCall)} BB into a final pot of ${round1(price.final)} BB) and you have about ${equity}%` : '';
  let priceLine = priceBase;
  // With the opponent's hands known, the hands say why (they are listed next to the text), and the
  // price is how often the call has to win, not two equity percentages to compare.
  if (vs && priceBase) {
    const often = timesInTen(equity / 100);
    const same = often === timesInTen(need / 100);
    const wins = !same ? `you win ${often}` : margin < 0 ? 'you win a little less often than that'
      : margin > 0 ? 'you win a little more often than that' : 'you win about that often';
    priceBase = `calling ${round1(price.toCall)} BB for a final pot of ${round1(price.final)} BB has to win ${timesInTen(need / 100)}, and ${wins}`;
    priceLine = priceBase;
  }
  if (priceBase && b === 'call' && margin < 0) {
    priceLine = closes && vs
      ? `${priceBase}. The strategy still calls, but it is close and depends on how often they bluff`
      : closes
      ? `the strategy still calls, but the available equity estimate (${equity}%) falls below the ${need}% break-even price, so treat this as a close call that depends on how often they bluff`
      : `${priceBase}, short of the price now, but improving on later streets wins more (implied odds) and they will sometimes give up`;
  } else if (priceBase && b === 'call' && margin <= 3) {
    priceLine = `${priceBase}. Thin call: a little less bluffing from them would make it a fold`;
  } else if (priceBase && b === 'fold' && margin >= 0) {
    priceLine = closes
      ? `${priceBase}, so this fold is close: the strategy expects fewer bluffs than the price needs`
      : `${priceBase}, which beats the price now, but more betting is coming and you will often have to give up before showdown, so you realize much less than that`;
  }

  // Facing a bet.
  if (facing) {
    if ((b === 'raise' || b === 'shove') && strong) {
      let text = `${cap(hand)} on ${boardText} is near the top of your range: ${b === 'shove' ? 'get the stacks in' : 'raise'} to build the pot while worse made hands and draws will pay you, and to charge the cards that could beat you.`;
      if (vs) {
        const pays = [];
        if (vs.worsePairs >= 0.08) pays.push(`${inTen(vs.worsePairs)} are worse made hands that can pay you`);
        if (street !== 'river' && vs.worseDraws >= 0.08) pays.push(`${inTen(vs.worseDraws)} are draws that a raise charges to see the next card`);
        text = `${cap(hand)} on ${boardText} beats ${inTen(vs.worse)} of the hands that bet here: ${b === 'shove' ? 'get the stacks in' : 'raise'} to build the pot${pays.length ? `. ${cap(list(pays))}` : ''}.`;
      }
      if (missed && m === 'fold') return { text: `You folded ${hand} on ${boardText} to a ${betShare ? `${betShare}% pot ` : ''}bet. ${text} Never fold a hand this strong to a bet this size.`, rule: `Raise strong made hands for value; never fold them to a small bet.` };
      if (missed && m === 'call') return { text: `Calling with ${hand} lets ${opp} see the next card cheaply. ${text}`, rule: 'Raise strong made hands on draw-heavy boards: calling gives free cards and leaves value behind.' };
      return { text: tail(text), rule: 'Raise strong made hands for value.' };
    }
    if (b === 'fold') {
      const beatsYou = kindWords(F, 'beatsYou');
      const why = vs
        ? `${inTen(vs.better)} of the hands that bet here beat you${beatsYou ? `, mostly ${beatsYou}` : ''}.${priceLine ? ` ${cap(priceLine)}${margin >= 0 ? '' : `${rest}, so fold`}.`
          : vs.worseDraws >= 0.15 ? ' Many of the hands you beat are draws that can still pass you, and more betting is still to come.' : ' More betting is still to come.'}`
        : priceLine
        ? (margin >= 0 ? `${priceLine}.` : `${priceLine}${rest}, so the price does not cover it.`)
        : `too much of ${oppRange} beats ${hand} at this price${rest}.`;
      const text = `${cap(hand)} on ${boardText} facing a ${betShare ? `${betShare}% pot ` : ''}bet: ${why}`;
      if (missed && m === 'call') return { text: `Your call paid for a hand that is behind. ${text}`, rule: 'Compare the price with your equity: when equity is short and more bets are coming, fold.' };
      if (missed) return { text: `${text} Raising turns ${hand} into a bluff against a range that has already shown strength.`, rule: 'Do not raise weak hands into a betting range; fold them when the price is short.' };
      return { text: tail(text), rule: 'Fold when your equity is short of the price and more bets are coming.' };
    }
    if (b === 'call') {
      const youBeat = kindWords(F, 'youBeat');
      const ahead = !vs ? '' : drawing && !strong && !medium ? 'most hands that bet are ahead of you now, but your draw can still improve.'
        : `you beat ${inTen(vs.worse)} of the hands that bet here${youBeat && vs.worse >= 0.05 ? `, mostly ${youBeat}` : ''}.`;
      const why = vs ? `${ahead}${priceLine ? ` ${cap(priceLine)}.` : ''}` : priceLine ? `${priceLine}.`
        : drawing ? 'your draw has enough outs to continue at this price.'
          : `${oppRange} bets with plenty of worse hands here.`;
      const weak = !strong && !medium;
      const close = priceLine && margin < 0 && closes;
      const weakWhy = !weak || vs ? ''
        : ` ${cap(oppRange)} is wider and weaker than it looks after this bet, so ${hand} has enough equity to continue.`;
      const beaten = strong && vs?.better >= 0.005 ? ` ${cap(inTen(vs.better))} beat you${vs.betterExamples?.length ? ` (${list(vs.betterExamples)})` : ''}.` : '';
      const text = close ? `${cap(hand)} on ${boardText}: ${why}` : `${cap(hand)} on ${boardText} is good enough to call: ${why}${weakWhy}${beaten}`;
      if (missed && m === 'fold') return { text: `Folding gives up a profitable call. ${text}`, rule: 'Call when the price is lower than your equity against their betting range.' };
      if (missed && (m === 'raise' || m === 'shove')) return { text: `${m === 'shove' ? 'Going all-in' : 'Raising'} with ${hand} folds out the worse hands you beat and gets called by the better ones. ${text}`, rule: 'Medium hands call; raising them only isolates you against better hands.' };
      return { text: tail(text), rule: 'Call when your equity beats the price; raise only hands that want a bigger pot.' };
    }
    if ((b === 'raise' || b === 'shove') && drawing) {
      const text = `${cap(hand)} on ${boardText} is a strong semi-bluff: a raise wins the pot when ${opp} folds and your draw can still improve when called.`;
      if (missed) return { text: `${m === 'fold' ? 'Folding throws away a draw with plenty of equity' : 'Calling is fine but passive'}. ${text}`, rule: 'Raise big draws as semi-bluffs: fold equity plus outs.' };
      return { text: tail(text), rule: 'Raise big draws as semi-bluffs.' };
    }
  }

  // Not facing a bet.
  if (b === 'check') {
    const behind = (spot.playersInPot ?? 2) > 2 ? ', with another player still to act behind you' : '';
    let text;
    let rule;
    const them = opp === 'they' ? 'them' : opp;
    const lastToAct = street === 'river' && isInPosition(spot) && (spot.playersInPot ?? 2) <= 2;
    const betEv = AGGRESSIVE_IDS.map(evOf).filter(Number.isFinite).sort((x, y) => y - x)[0];
    const checkEv = evOf('check');
    const evLine = Number.isFinite(betEv) && Number.isFinite(checkEv) && checkEv - betEv >= 0.05
      ? ` For this hand, checking is worth ${round2(checkEv)} BB and the best bet ${round2(betEv)} BB.` : '';
    if (medium) {
      text = `${cap(hand)} on ${boardText} has showdown value${behind}: a bet folds out the worse hands and gets called or raised by better ones, so check and let ${them} ${street === 'river' ? 'bluff into you or check it down' : 'bluff or take a free card'}.`;
      if (vs) {
        // The claim holds when the worse hands are mostly ones that fold and a real share beats you.
        const folders = vs.worseAir + vs.worseDraws;
        text = vs.better >= 0.2 && folders >= vs.worsePairs
          ? `${cap(hand)} on ${boardText} has showdown value${behind}: ${standing}. A bet mostly folds out the worse hands with no pair and gets called by the better ones, so check${lastToAct ? ' and take the showdown' : ` and let ${them} ${street === 'river' ? 'bluff into you or check it down' : 'bluff or take a free card'}`}.`
          : `${cap(hand)} on ${boardText}: ${standing}. The strategy ${bucketPlayWords(F, false) || 'checks this hand'}.${evLine}`;
      }
      rule = 'With showdown value and no value target, check and keep the pot small.';
    } else if (strong) {
      text = `${cap(hand)} on ${boardText} is strong, but checking here keeps ${oppRange}'s bluffs and weaker hands in and protects your checking range.`;
      if (vs) {
        const nothing = vs.worseAir + vs.worseDraws;
        const plays = bucketPlayWords(F, false);
        if (vs.worsePairs < 0.15 && lastToAct) {
          text = `${cap(hand)} on ${boardText} is strong, but ${inTen(vs.worsePairs)} of ${oppHands} are worse made hands that could call a bet, so checking behind takes the showdown.${evLine}`;
        } else if (vs.worsePairs < 0.15 && nothing >= 0.25 && !lastToAct) {
          text = `${cap(hand)} on ${boardText} is strong, but ${inTen(vs.worsePairs)} of ${oppHands} are worse made hands that could call a bet. Checking lets the ones with no pair or a draw bet into you.${evLine}`;
        } else {
          text = `${cap(hand)} on ${boardText} is strong (${standing}), and the strategy still ${plays || 'checks it'}.${/checks/.test(plays) ? '' : ' Checking some strong hands means your checks are not all weak, so a bet into you is not free.'}${evLine}`;
        }
      }
      rule = 'Strong hands sometimes check to keep weaker hands and bluffs in.';
    } else if (drawing && street !== 'river') {
      // A real draw has equity (an open-ender is about a third to the river): it checks because a bet
      // does not win enough by folds here, not because it has nothing.
      text = `${cap(hand)} on ${boardText} has real equity as a draw, but a bet here does not fold out enough to beat checking, so check and see the next card.${evLine}`;
      rule = 'Draws can check when a bet does not win enough by folds; the draw keeps its equity.';
    } else {
      text = `${cap(hand)} on ${boardText} has little equity, and a bet here does not fold out enough better hands to pay for itself, so check.`;
      if (vs) text = `${cap(hand)} on ${boardText}: ${inTen(vs.better)} of ${oppHands} beat you, and a bet does not fold out enough of them to pay for itself, so check.${evLine}`;
      rule = 'Without equity or enough fold equity, check rather than bluff.';
    }
    if (missed) {
      const betting = m === 'shove' ? 'Going all-in' : 'Betting';
      return { text: `${betting} turns ${hand} into a bet that only better hands call. ${text}`, rule };
    }
    return { text: tail(text), rule };
  }
  if (AGGRESSIVE.has(b)) {
    const size = best.size > 0 && spot.pot > 0 ? Math.round((best.size / spot.pot) * 100) : null;
    const foldNeed = best.size > 0 && spot.pot > 0 ? Math.round((100 * best.size) / (spot.pot + best.size)) : null;
    let text;
    let rule;
    const valueHand = strong || kind === 'overpairs' || (kind === 'top pair' && street !== 'river');
    if (valueHand) {
      // An overbet or all-in is called by few worse hands: never claim "many worse hands call" a bet
      // several times the pot (weird-spots audit: "many worse hands can call a 1773% pot bet").
      const huge = b === 'shove' || (size ?? 0) > 150;
      const sizeWords = size ? ` a ${size}% pot ${b === 'shove' ? 'all-in' : 'bet'}` : '';
      // Made hands this strong have little to protect: "deny equity to overcards" is for pairs.
      const protect = street !== 'river' && !['full houses', 'quads or better', 'flushes', 'straights'].includes(kind);
      text = huge
        ? `${cap(hand)} on ${boardText} is near the top of your range. ${cap(sizeWords.trim())} is called mostly by the strongest hands in ${oppRange}, so it wins about what a smaller bet wins; the strategy uses it because those hands still pay.`
        : `${cap(hand)} on ${boardText} is near the top of your range, and ${oppRange} has many worse hands that call${sizeWords}, so bet for value${protect ? ' and to deny equity to overcards and draws' : ''}.`;
      if (vs) {
        const nothing = vs.worseAir + vs.worseDraws;
        const where = topOfRange ? 'is near the top of your range and ' : '';
        const such = vs.worseMadeExamples?.length ? ` such as ${list(vs.worseMadeExamples)}` : '';
        const callers = !huge && vs.worsePairs >= 0.12 ? `, including worse made hands${such} that can call${sizeWords}` : '';
        const deny = protect && nothing >= 0.25 ? ` ${cap(inTen(nothing))} have no pair yet, and a bet makes those hands pay to see more cards or fold.` : '';
        // Name what beats a strong hand (higher full houses, a better flush): it is never 100%.
        const beaten = vs.better >= 0.005 ? ` ${cap(inTen(vs.better))} beat you${vs.betterExamples?.length ? ` (${list(vs.betterExamples)})` : ''}.` : '';
        text = `${cap(hand)} on ${boardText} ${where}beats ${inTen(vs.worse)} of ${oppHands}${callers}, so bet${callers ? ' for value' : ''}.${beaten}${deny}`;
      }
      rule = 'Bet strong hands for value when worse hands call.';
    } else if (medium && street !== 'river') {
      text = `${cap(hand)} on ${boardText} is ahead of much of ${oppRange} but vulnerable: a ${size ? `${size}% pot ` : ''}bet gets called by worse pairs and draws and denies a free card to the overcards that beat you.`;
      if (vs) {
        const nothing = vs.worseAir + vs.worseDraws;
        const parts = [];
        if (vs.worsePairs >= 0.1) parts.push(`${inTen(vs.worsePairs)} are worse made hands that can call`);
        if (nothing >= 0.2) parts.push(`${inTen(nothing)} have no pair yet and would otherwise see a free card`);
        text = `${cap(hand)} on ${boardText} beats ${inTen(vs.worse)} of ${oppHands} and loses to ${inTen(vs.better)}${parts.length ? `: ${list(parts)}` : ''}.`;
      }
      rule = 'Bet vulnerable medium hands for thin value and protection when worse hands call.';
    } else if (drawing) {
      text = `${cap(hand)} on ${boardText} is a semi-bluff: the bet wins now when ${opp === 'they' ? 'they fold' : `${opp} folds`}, and your draw can still improve when called.`;
      rule = 'Bet draws as semi-bluffs: they win by folds or by improving.';
    } else if (street === 'river' && medium && vs && vs.worsePairs >= 0.1) {
      // River thin value: a pair that still beats enough made hands that call.
      const such = vs.worseMadeExamples?.length ? ` such as ${list(vs.worseMadeExamples)}` : '';
      text = `${cap(hand)} on ${boardText} beats ${inTen(vs.worse)} of ${oppHands}, including worse made hands${such} that can call${size ? ` a ${size}% pot bet` : ''}, so bet thin for value. ${cap(inTen(vs.better))} beat you${vs.betterExamples?.length ? ` (mostly ${list(vs.betterExamples)})` : ''}.`;
      rule = 'On the river, bet a medium hand for thin value when enough worse made hands call.';
    } else if (street === 'river') {
      return null;
    } else {
      const blocker = hero.find((c) => board.some((x) => x[0] === c[0]) || c[0] === 'A' || c[0] === 'K');
      // Measured when the solve gave the ranges: only claim the blocker when it removes clearly more
      // of their strong hands than of their weak ones.
      const blockerText = F?.blocks
        ? (F.blocks.value >= 0.1 && F.blocks.value >= 1.4 * F.blocks.bluff ? ` Your cards also remove ${pc(F.blocks.value)} of their strong hands, against ${pc(F.blocks.bluff)} of their weak ones.` : '')
        : blocker ? ` Your ${cardText(blocker)} also makes some of their strongest hands less likely.` : '';
      const adv = F ? advantages(F) : null;
      const weakShare = F ? F.villain.weak + F.villain.draw + F.villain.air : null;
      // What the opponent did this street decides the reason: a check caps their range, a bet does not.
      const them = opp === 'they' ? 'them' : opp;
      const need = foldNeed ? `: a ${facing ? 'raise' : 'bet'} this size needs ${them} to fold about ${foldNeed}% of the time to break even${street === 'river' ? '' : ' if you never win after a call'}` : '';
      if (facing) {
        text = `${cap(hand)} on ${boardText} has little showdown value, so a raise wins only when ${opp === 'they' ? 'they fold' : `${opp} folds`}${need}. The strategy expects enough folds from the weaker part of ${oppRange}, but this is a bluff into a betting range: when called, it almost always loses.${blockerText}`;
        rule = 'Raise as a bluff only with hands that cannot win at showdown, and only when the betting range folds often enough.';
      } else if (F) {
        const capped = adv.nuts === 'hero' || F.villain.strong <= 0.05;
        const top = capped ? ` ${cap(oppRange)} has few of the strongest hands (${pc(F.villain.strong)} two pair or better, against ${pc(F.hero.strong)} of yours).` : '';
        const weak = foldNeed && weakShare * 100 >= foldNeed ? ` ${cap(pc(weakShare))} of ${oppRange} is weak pairs, draws or nothing, hands that struggle to call.` : '';
        text = `${cap(hand)} on ${boardText} has little showdown value, so the bet works by making ${them} fold${need}.${top}${weak}${blockerText}`;
        rule = capped ? 'Bluff with hands that have little showdown value when their range is capped.' : 'Bluff with hands that have little showdown value when their range has many weak hands.';
      } else if (isInPosition(spot) && (spot.playersInPot ?? 2) <= 2) {
        text = `${cap(hand)} on ${boardText} has little showdown value, but ${oppRange} is capped after checking${need ? `${need}, and it folds out better weak hands more often than that` : ' and folds often'}.${blockerText}`;
        rule = 'Bluff with hands that have little showdown value when their range is capped.';
      } else {
        text = `${cap(hand)} on ${boardText} has little showdown value, so the bet works by making ${them} fold${need ? `${need}, and ${oppRange} has enough weak hands on this board to fold that often` : ''}.${blockerText}`;
        rule = 'Bluff with hands that have little showdown value when their range has many weak hands.';
      }
    }
    if (missed) {
      const passive = m === 'check' ? 'Checking gives up' : m === 'fold' ? 'Folding gives up' : 'Your play gives up';
      return { text: `${passive} ${valueHand || medium ? 'value from the worse hands that would call' : drawing ? 'the fold equity your draw needs' : 'the pot to hands you can make fold'}. ${text}`, rule };
    }
    if (okOther && kindOf(mine.id) === 'check' && (mine.frequency ?? 0) < 10) {
      return { text: `${text.replace(/\.$/, '')}. Checking ${acceptance(mine, best, actions)}: bet your strong hands most of the time.`, rule };
    }
    return { text: tail(text), rule };
  }
  return null;
}

function preflopLesson({ spot, result, b, m, missed, price, tail, opp, actions = [] }) {
  const hero = spot.heroCards ?? [];
  if (hero.length !== 2) return null;
  const name = holeWords(hero);
  const [hi, lo] = [...hero].sort((x, y) => rv(y) - rv(x));
  const pair = hi[0] === lo[0];
  const small = pair && rv(hi) <= 8;
  const pos = spot.heroPosition ? `the ${spot.heroPosition}` : 'this seat';
  if (spot.spotType === 'rfi') {
    const behind = playersBehindPreflop(spot).length;
    const evRaise = actions.find((a) => a.id === 'raise')?.ev;
    const evFold = actions.find((a) => a.id === 'fold')?.ev ?? 0;
    // Chart EVs are a formula's estimate (preflop-gto.js), so an EV is only quoted from a real solve.
    const solvedEv = Boolean(result?.exact) && !/Chart/i.test(result?.solverMeta?.algorithm ?? '');
    const edge = solvedEv && Number.isFinite(evRaise) ? Math.round((evRaise - evFold) * 100) / 100 : null;
    if (b === 'raise' || b === 'shove') {
      const why = pair ? 'Pairs win unimproved against overcards, flop sets, and play well against the hands that call'
        : hi[1] === lo[1] ? 'Suited hands make flushes and play well postflop'
          : rv(lo) >= 10 ? 'High cards make top pair with good kickers'
            : '';
      const worth = edge != null && edge > 0 ? ` Opening is worth about ${edge} BB more than folding.` : '';
      const text = `${name} from ${pos} is a profitable open: ${why ? `${why.toLowerCase()}, and ` : ''}raising first in wins the blinds outright when the ${behind} player${behind === 1 ? '' : 's'} behind fold${behind === 1 ? 's' : ''}.${worth}`;
      if (missed && m === 'fold') return { text: `Folding gives up a profitable open. ${text}`, rule: `Open ${pair ? 'pairs' : 'hands like this'} from ${pos}: first-in raises profit from the blinds and from position.` };
      if (missed && m === 'call') return { text: `Limping lets the blinds see a cheap flop and gives up the initiative. ${text}`, rule: 'Raise first in rather than limp.' };
      return { text: tail(text), rule: `Open ${pair ? 'pairs' : 'hands like this'} from ${pos}.` };
    }
    if (b === 'fold') {
      const raiseFreq = actions.find((a) => a.id === 'raise')?.frequency ?? 0;
      const text = raiseFreq >= 10
        ? `${name} from ${pos} is at the edge of the opening range: the strategy folds it ${Math.round(100 - raiseFreq)}% of the time and opens it ${Math.round(raiseFreq)}%. At the edge of a range both plays are worth about the same, so neither is a real mistake.`
        : `${name} from ${pos} is outside the opening range${edge != null && edge < 0 ? `: opening it loses about ${Math.abs(edge)} BB on average with ${behind} player${behind === 1 ? '' : 's'} still to act` : `, with ${behind} player${behind === 1 ? '' : 's'} still to act`}.`;
      if (missed) return { text: `${text} Opening it costs chips on average.`, rule: `Fold hands outside ${pos}'s opening range: the players behind you have better.` };
      return { text: tail(text), rule: `Fold hands outside ${pos}'s opening range.` };
    }
    return null;
  }
  // Facing a raise.
  const eq = Number.isFinite(result?.equity) ? Math.round(result.equity) : null;
  if (!price) return null;
  const need = Math.round(price.need);
  const priceText = `a call needs about ${need}% equity (${round1(price.toCall)} BB to win a final pot of ${round1(price.final)} BB)`;
  const eqText = eq != null ? `${name} has about ${eq}% equity against ${opp}'s raising range` : '';
  if (b === 'fold') {
    if (eq != null && eq >= need) {
      const bridges = preflopBridges(spot, { kind: b, pair, small });
      const text = `${eqText}, and ${priceText}. That raw edge does not survive: ${list(bridges)}. So the hand folds.`;
      const errorText = missed && m === 'call' ? `Your call looked priced in, but it is not. ` : missed ? `${m === 'shove' ? 'Going all-in' : 'Reraising'} gets called only by hands that beat you. ` : '';
      return { text: tail(`${errorText}${text}`), rule: 'Equity above the price is not enough out of position or with players behind: you realize less than your raw equity.' };
    }
    const text = `${eqText ? `${eqText}, short of the ${need}% the price needs` : `At this price ${priceText}, and ${name} is behind too much of ${opp}'s range`}. Fold.`;
    if (missed) return { text: `${m === 'call' ? 'Calling pays for a hand that is behind' : 'Reraising this hand gets called only by better hands'}. ${text}`, rule: 'Fold when your equity against their range is short of the price.' };
    return { text: tail(text), rule: 'Fold when your equity is short of the price.' };
  }
  if (b === 'call') {
    const realize = isInPosition(spot) ? 'you have position after the flop' : 'the price is good enough to make up for playing out of position';
    const setMine = pair ? ' A pair also flops a set about 1 time in 8 and wins big pots when it does.' : '';
    const text = `${eqText ? `${eqText} and ${priceText}` : cap(priceText)}, and ${realize}.${setMine} It is strong enough to continue but not to reraise.`;
    if (missed && m === 'shove') return { text: `Going all-in with ${name} gets called only by the hands that crush it (bigger pairs and the best aces), while the hands you beat fold. Calling keeps their weaker hands in. ${text}`, rule: 'Do not jam medium hands into a raise: only better hands call.' };
    if (missed && m === 'raise') return { text: `Reraising ${name} folds out the hands it beats and gets called or re-raised by better ones. ${text}`, rule: 'Call, do not reraise, hands that are strong enough to continue but not to get value.' };
    if (missed && m === 'fold') return { text: `Folding gives up a profitable call. ${text}`, rule: 'Call when your equity and position beat the price.' };
    return { text: tail(text), rule: 'Call when equity and position beat the price.' };
  }
  if (b === 'raise' || b === 'shove') {
    // Equity against the opening range can't say whether worse hands call a reraise, so the text
    // doesn't call it value or a bluff: it gives the number and what the cards actually do.
    const value = eq != null && eq >= 58;
    const text = value
      ? `${eqText}, enough to reraise and build the pot. The hands that continue are stronger than that whole range, so expect closer to even when called.`
      : `${eqText ? `${eqText}. ` : ''}${name} can reraise: ${bluffReasons(hi, lo, opp)}.`;
    if (missed) return { text: `${m === 'fold' ? 'Folding' : 'Just calling'} misses a profitable reraise. ${text}`, rule: value ? 'Reraise your strongest hands.' : 'Some reraises come from hands that play well when called and make the strongest hands less likely.' };
    return { text: tail(text), rule: value ? 'Reraise your strongest hands.' : 'Some reraises come from hands that block the strongest hands.' };
  }
  return null;
}

/** Why a hand works as a preflop reraise bluff: only the reasons its cards actually have. */
function bluffReasons(hi, lo, opp) {
  const out = [];
  const blocks = [hi, lo].filter((c) => c[0] === 'A' || c[0] === 'K').map((c) => c[0]);
  if (blocks.length) {
    const names = blocks.includes('A') ? 'AA and AK' : 'KK and AK';
    out.push(`your ${blocks.includes('A') ? 'ace' : 'king'} makes ${opp}'s ${names} less likely`);
  }
  if (hi[1] === lo[1]) out.push('it is suited, so it can make flushes when called');
  if (rv(hi) - rv(lo) <= 2 && rv(hi) !== rv(lo)) out.push('it is connected, so it can make straights');
  if (!out.length) out.push('the strategy expects enough folds from the hands that open');
  return list(out);
}

const MIX_WORD = (a) => (a.id === 'fold' ? 'folding' : a.id === 'check' ? 'checking' : a.id === 'call' ? 'calling'
  : a.id === 'all-in' ? 'going all-in' : a.id === 'raise' ? 'raising' : 'betting');

/**
 * Plain words for the two things a frequency table cannot say on its own:
 *  - a real mix at equal EV ("54% fold, 46% raise: so what do I do?"): either play is fine;
 *  - a row the strategy never uses that shows a higher EV than the play it uses (an estimate
 *    outside the solved tree, or noise at low confidence): the frequencies are the advice.
 * Returns '' when neither applies.
 */
export function mixNote(result) {
  const { tie, unused } = mixNotes(result);
  return [tie, unused].filter(Boolean).join(' ');
}

/** The two notes separately: { tie, unused }, each a sentence or ''. */
export function mixNotes(result) {
  const out = { tie: '', unused: '' };
  const actions = (result?.actions ?? []).filter((a) => Number.isFinite(a.frequency));
  if (actions.length < 2) return out;
  const sorted = [...actions].sort((a, b) => b.frequency - a.frequency);
  const [top, second] = sorted;
  const fine = (x) => Number.isFinite(x?.ev);
  if (second && second.frequency >= 20 && fine(top) && fine(second) && Math.abs(top.ev - second.ev) < 0.05 && MIX_WORD(top) !== MIX_WORD(second)) {
    out.tie = (`${cap(MIX_WORD(top))} and ${MIX_WORD(second)} are worth about the same here, so either is a good play. The strategy splits between them so your hands stay hard to read; at the table, pick one and you lose almost nothing.`);
  }
  const unused = actions.filter((a) => a.frequency < 1 && fine(a) && fine(top) && a.ev - top.ev >= 0.1)
    .sort((a, b) => b.ev - a.ev)[0];
  if (unused) {
    out.unused = (unused.evModel || unused.offTree
      ? `${cap(MIX_WORD(unused))} shows a higher EV, but that figure (marked ≈) is a rough estimate from outside the solved strategy. The strategy never chooses it, so follow the frequencies, not that number.`
      : `${cap(MIX_WORD(unused))} shows a higher EV than the play the strategy uses, which happens when the numbers are approximate. Follow the frequencies; the EVs are a guide to how close the options are.`);
  }
  return out;
}
