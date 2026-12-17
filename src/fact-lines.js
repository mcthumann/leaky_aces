// Sentences built from measured facts (spot-facts.js): what each range holds at this decision, who
// leads overall and at the top, which hands use a size, and how the hero's hand stands against the
// opponent's range. Every number in these sentences was measured for this spot. A reason that the
// numbers don't support is left out instead of being said anyway.
import { BUCKETS, BUCKET_WORDS, actionFacts, advantages, aggressiveFacts, bucketAggression } from './spot-facts.js';

const pc = (x) => (x > 0 && x < 0.01 ? 'under 1%' : `${Math.round(x * 100)}%`);
const list = (items) => new Intl.ListFormat('en').format(items);
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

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
  } else if (m.top + m.weak >= 0.5) {
    out.push(small ? 'Most of it is one-pair hands betting thin, and a small size is what worse hands can still call.'
      : `Most of it is one-pair hands ${facing ? 'raising' : 'betting'} for value.`);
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

/** Before acting: the two numbers that decide sizing, without this hand's answer. */
export function sizingHint(facts, opp = 'their') {
  if (!facts) return '';
  return `Here ${leadWords(facts, opp)}, and ${nutWords(facts, opp)}. Small bets suit a range that leads overall; big bets need more of the strongest hands.`;
}

/**
 * The hero's hand against the opponent's range at this decision, in one clause:
 * "38% of BB's range beats you, 21% are worse pairs and 35% have no pair".
 */
export function standingWords(facts, opp = 'their') {
  const s = facts?.vsHand;
  if (!s) return '';
  const who = opp === 'their' ? 'their range' : `${opp}'s range`;
  const parts = [`${pc(s.better)} of ${who} beats you`];
  if (s.worsePairs >= 0.03) parts.push(`${pc(s.worsePairs)} ${s.worsePairs >= 0.995 ? 'is' : 'are'} worse made hands`);
  if (s.worseDraws >= 0.03) parts.push(`${pc(s.worseDraws)} worse draws`);
  if (s.worseAir >= 0.03) parts.push(`${pc(s.worseAir)} worse hands with no pair`);
  return list(parts);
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
