// Sentences built from measured facts (spot-facts.js): what each range holds at this decision, who
// leads overall and at the top, which hands use a size, and how the hero's hand stands against the
// opponent's range. Every number in these sentences was measured for this spot. A reason that the
// numbers don't support is left out instead of being said anyway.
import { BUCKETS, BUCKET_WORDS, actionFacts, advantages, aggressiveFacts, bucketAggression } from './spot-facts.js';

const pc = (x) => (x > 0 && x < 0.01 ? 'under 1%' : `${Math.round(x * 100)}%`);
const list = (items) => new Intl.ListFormat('en').format(items);
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** A share of hands in plain counts: "about 4 in 10", "2 to 3 in 10", "almost all", "very few". */
export function inTen(x) {
  if (x < 0.001) return 'none';
  if (x < 0.07) return 'very few';
  if (x > 0.999) return 'all';
  if (x > 0.93) return 'almost all';
  const n = x * 10;
  const r = Math.round(n);
  return Math.abs(n - r) <= 0.3 ? `about ${r} in 10` : `${Math.floor(n)} to ${Math.ceil(n)} in 10`;
}

/** How often a hand wins, the same way: "about 3 times in 10", "almost never". */
export function timesInTen(x) {
  if (x < 0.07) return 'almost never';
  if (x > 0.93) return 'almost always';
  const words = inTen(x);
  return words === 'about 1 in 10' ? 'about 1 time in 10' : words.replace(' in 10', ' times in 10');
}

const KIND_LABEL = { 'weaker pairs': 'pairs below top pair', 'no pair': 'no pair' };
/** A kind of hand named against yours: "flushes", "better flushes", "top pair, worse kicker". */
export function kindLabel(kind, side, heroKind) {
  const better = side === 'beatsYou';
  if (kind !== heroKind) return KIND_LABEL[kind] ?? kind;
  if (kind === 'top pair') return `top pair, ${better ? 'better' : 'worse'} kicker`;
  if (kind === 'no pair') return `${better ? 'higher' : 'lower'} cards, no pair`;
  return `${better ? 'better' : 'weaker'} ${KIND_LABEL[kind] ?? kind}`;
}

/** The main kinds on one side in a sentence: "flushes, sets and two pair". '' when nothing is there. */
export function kindWords(facts, side, max = 3) {
  const groups = (facts?.vsHand?.[side] ?? []).filter((g) => g.share >= 0.12).slice(0, max);
  return list(groups.map((g) => ({ 'no pair': 'hands with no pair' }[kindLabel(g.kind, side, facts.heroKind)]
    ?? kindLabel(g.kind, side, facts.heroKind).replace(', ', ' with a ').replace('cards with a no pair', 'cards and no pair'))));
}

/** "40% two pair or better, 36% top pair or an overpair and 17% weaker pairs": the main parts of a mix. */
export function mixWords(mix, { min = 0.12, max = 3 } = {}) {
  const parts = BUCKETS.map((b) => [b, mix[b] ?? 0]).filter(([, x]) => x >= min).sort((a, b) => b[1] - a[1]).slice(0, max);
  return list(parts.map(([b, x]) => `${pc(x)} ${BUCKET_WORDS[b]}`));
}

/** The overall lead in words, with its number: "your range has about 59% equity against theirs". */
export function leadWords(facts, opp = 'their') {
  const { hero, villain } = facts;
  if (hero.eq != null && villain.eq != null) return `your range has about ${pc(hero.eq)} equity against ${opp === 'their' ? 'theirs' : `${opp}'s`}`;
  const made = (s) => s.strong + s.top;
  return `${pc(made(hero))} of your range is top pair or better, against ${pc(made(villain))} of ${opp === 'their' ? 'theirs' : `${opp}'s`}`;
}

const nutWords = (facts, opp) => `${pc(facts.hero.strong)} of your range is two pair or better, against ${pc(facts.villain.strong)} of ${opp === 'their' ? 'theirs' : `${opp}'s`}`;

/**
 * Why the strategy uses this bet or raise size, from the hands that use it and the two ranges.
 * `action` is { id, size } in added chips; returns '' when the picture can't support a sentence.
 */
export function sizeFactsLine(spot, facts, action, { opp = 'their' } = {}) {
  if (!facts || !(spot?.pot > 0)) return '';
  const act = actionFacts(facts, action);
  if (!act || act.share < 0.001) return '';
  const adv = advantages(facts);
  const facing = (spot.toCall ?? 0) > 0;
  const pct = Math.round((act.size / spot.pot) * 100);
  const big = action.id === 'all-in' || act.id === 'all-in' || (!facing && pct >= 60);
  const small = !facing && pct <= 40;
  const verb = facing ? 'raises' : 'bets';
  const out = [`The strategy ${verb} this size with ${pc(act.share)} of its range, and those ${facing ? 'raises' : 'bets'} are ${mixWords(act.mix)}.`];
  const m = act.mix;
  if (m.strong >= 0.3 && m.draw + m.air >= 0.2 && m.top + m.weak <= 0.25) {
    out.push(`That is a polarized ${facing ? 'raise' : 'bet'}: strong hands for value and weak hands as bluffs, with few one-pair hands${big ? ', which is the kind of range a big size suits' : ''}.`);
  } else if (m.top + m.weak >= 0.55) {
    out.push(small ? 'Most of it is one-pair hands betting thin, and a small size is what worse hands can still call.'
      : `Most of it is one-pair hands.`);
  }
  const mine = facts.heroBucket;
  if (mine && (m[mine] ?? 0) >= 0.05) out.push(`Your hand is in the ${BUCKET_WORDS[mine]} part.`);
  if (big && adv.nuts === 'hero') {
    out.push(`You hold more of the strongest hands (${nutWords(facts, opp)}), which is what lets a big size work: ${opp === 'their' ? 'they' : opp} can't have enough strong hands to push back.`);
  } else if (big && adv.nuts === 'villain') {
    out.push(`${cap(opp === 'their' ? 'they' : opp)} ${opp === 'their' ? 'hold' : 'holds'} more of the strongest hands (${nutWords(facts, opp)}), so this size is used mostly by your very best hands and bluffs.`);
  } else if (small && adv.range === 'hero' && adv.nuts !== 'hero') {
    out.push(`Your range leads overall (${leadWords(facts, opp)}) but not at the very top, the usual case for a small bet with many hands.`);
  } else if (small && adv.range === 'hero') {
    out.push(`Your range leads overall (${leadWords(facts, opp)}) and at the top, so even a small bet gets through often.`);
  } else if (small && adv.range !== 'hero') {
    out.push(`It isn't a range advantage: ${leadWords(facts, opp)}, so the strategy bets small with only part of its range.`);
  }
  return out.join(' ');
}

/**
 * The hero's hand against the opponent's range at this decision, in one clause:
 * "about 4 in 10 of BB's hands beat you, and most of what you beat has no pair". The hands
 * themselves are listed next to the text (hand-lists.js).
 */
export function standingWords(facts, opp = 'their') {
  const s = facts?.vsHand;
  if (!s) return '';
  const lead = `${inTen(s.better)} of ${opp === 'their' ? 'their' : `${opp}'s`} hands beat you`;
  if (s.worse < 0.05) return lead;
  const parts = [['is worse made hands', s.worsePairs], ['is draws', s.worseDraws], ['has no pair', s.worseAir]].sort((a, b) => b[1] - a[1]);
  if (parts[0][1] >= s.worse * 0.6) return `${lead}, and most of what you beat ${parts[0][0]}`;
  const names = { 'is worse made hands': 'worse made hands', 'is draws': 'draws', 'has no pair': 'hands with no pair' };
  return `${lead}, and what you beat is mostly ${names[parts[0][0]]} and ${names[parts[1][0]]}`;
}

const BUCKET_HANDS = {
  strong: 'two-pair-or-better hands', top: 'top-pair and overpair hands', weak: 'hands with a weaker pair', draw: 'draws', air: 'hands with no pair',
};

/** How the strategy plays the hero's kind of hand here: "bets 82% of its two pair or better hands". */
export function bucketPlayWords(facts, facing) {
  const b = facts?.heroBucket;
  const agg = b && bucketAggression(facts, b);
  if (!agg) return '';
  const verb = facing ? 'raises' : 'bets';
  return agg.aggressive >= 0.5
    ? `${verb} ${pc(agg.aggressive)} of its ${BUCKET_HANDS[b]} here`
    : `${facing ? 'calls or folds' : 'checks'} ${pc(agg.passive)} of its ${BUCKET_HANDS[b]} here`;
}

export { advantages, aggressiveFacts };
