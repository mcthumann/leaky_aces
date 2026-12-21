// Verdict visuals shown after each graded decision: the burst over the felt and the compact
// result card under the action buttons. Pure functions from a grade() result to HTML.
import { actionMixTable, actionTones, safe } from './ui.js';
import { handWords, holeWords, lessonFor, mixNote, priceOf } from './lesson.js';
import { positionsFor, preflopCommitted } from './game.js';
import { glossify } from './insight.js';
import { sizeGrade } from './strategy.js';

// The cue reads like the full write-up: poker terms are tappable glossary links and named cards are
// drawn as card tiles (insight.js glossify, card-tiles.js).
const richCue = (text) => glossify([text])[0];

export const VERDICT_WORD = { good: 'Correct', mixed: 'Defensible', miss: 'Poor choice' };

const GLYPH = {
  good: '<path pathLength="1" d="M14 25.5 21.5 33 35 17"/>',
  mixed: '<path pathLength="1" d="M14 21c3.5-3 6.5-3 10 0s6.5 3 10 0M14 29c3.5-3 6.5-3 10 0s6.5 3 10 0"/>',
  miss: '<path pathLength="1" d="m16 16 16 16M32 16 16 32"/>',
};

/** Round emblem whose ring and glyph draw themselves in. */
export function emblem(tone, size = 48) {
  return `<svg class="v-emblem v-${tone}" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true">
    <circle class="v-disc" cx="24" cy="24" r="21"/>
    <circle class="v-ring" cx="24" cy="24" r="21" pathLength="1"/>
    <g class="v-glyph">${GLYPH[tone] ?? GLYPH.mixed}</g>
  </svg>`;
}

const CONFETTI = ['#8ff0c0', '#a88cff', '#ffd27a', '#7cc8ff', '#ffffff', '#ff9fb4'];

/**
 * Burst over the felt. f is the grade() result.
 * Correct: emblem, confetti, combo count. Defensible: emblem and a softer pulse.
 * Poor: emblem shakes, and a streak you just lost is shown struck out.
 */
export function verdictBurst(f) {
  if (!f) return '';
  const { tone, streak = 0, lostStreak = 0, newBest = false } = f;
  const confetti = tone === 'good'
    ? `<span class="v-confetti">${Array.from({ length: 16 }, (_, i) => {
      const angle = (i / 16) * 360 + (i % 2 ? 9 : -9);
      const dist = 70 + (i % 4) * 22;
      return `<i style="--a:${angle}deg;--r:${dist}px;--c:${CONFETTI[i % CONFETTI.length]};--d:${(i % 5) * 25}ms;--s:${i % 3 ? 1 : 1.5}"></i>`;
    }).join('')}</span>` : '';
  let chip = '';
  if (tone !== 'miss' && newBest && streak >= 3) chip = `<span class="v-chip v-chip-best">Best ${streak}</span>`;
  else if (tone !== 'miss' && streak > 1) chip = `<span class="v-chip ${streak >= 5 ? 'v-chip-fire' : ''}">×${streak}</span>`;
  else if (tone === 'miss' && lostStreak > 1) chip = `<span class="v-chip v-chip-lost"><s>×${lostStreak}</s></span>`;
  return `<div class="v-burst v-burst-${tone} ${streak >= 5 && tone !== 'miss' ? 'is-fire' : ''}" aria-hidden="true">
    ${confetti}
    <span class="v-halo"></span>
    ${emblem(tone, 84)}
    <strong class="v-word">${VERDICT_WORD[tone]}</strong>
    ${chip}
  </div>`;
}

/** Last decisions as a row of coloured pips, newest on the right. */
export function trail(history = [], max = 12) {
  const recent = history.slice(-max);
  if (!recent.length) return '';
  const about = `Your last ${recent.length} graded decisions this session, newest on the right: green Correct, amber Defensible, red Poor choice. It shows up to ${max}.`;
  return `<span class="v-trail" title="${about}" aria-label="${about}">${recent.map((t, i) => `<i class="v-pip v-pip-${t} ${i === recent.length - 1 ? 'is-new' : ''}"></i>`).join('')}</span>`;
}

const r2 = (x) => Math.round(x * 100) / 100;
/** Grades and their rules, stated where the grade is shown (strategy.js actionTone). */
export const GRADE_RULES = 'Correct: the most-used play, any play used 40% of the time or more, or one within 0.04 BB of the best EV. Defensible: used 10% of the time or more, or within 0.15 BB. Poor choice: anything costlier.';

// The real gap, not the 0.04 BB allowance: a play with the best EV has none to report.
const closeToBest = (loss) => (loss < 0.005 ? 'Ties the best EV here' : `Only ${r2(loss)} BB below the best EV`);

/** Why this decision got its grade, in one line. */
export function gradeReason({ tone, action, best, loss = 0 }) {
  const freq = r2(action?.frequency ?? 0);
  if (tone === 'good') {
    if (action?.id === best?.id) return 'The strategy’s most-used play here.';
    if (freq >= 40) return `A main part of the mix (${freq}%).`;
    return `${closeToBest(loss)}, though the strategy picks it only ${freq}% of the time.`;
  }
  if (tone === 'mixed') return freq >= 10 ? `Part of the mix (${freq}%), ${r2(loss)} BB below the best play.` : `${r2(loss)} BB below the best play: inside the 0.15 BB allowance, but the strategy picks it only ${freq}% of the time.`;
  if (tone === 'miss') return `${r2(loss)} BB below the best play, and the strategy picks it ${freq < 1 ? 'almost never' : `only ${freq}% of the time`}.`;
  return '';
}

/**
 * Result card under the action buttons: one word, where your pick sits in the strategy,
 * the EV it cost, and the trail of recent results. Words are kept to labels.
 */
export function verdictCard(f, { history = [], review = '' } = {}) {
  if (!f) return '';
  const { tone, action, best, result, loss = 0 } = f;
  const actions = result?.actions ?? [];
  const total = actions.reduce((sum, a) => sum + Math.max(0, a.frequency), 0) || 1;
  let offset = 0;
  const segments = actions.map((a) => {
    const width = (Math.max(0, a.frequency) / total) * 100;
    const seg = { a, left: offset, width };
    offset += width;
    return seg;
  });
  const mine = segments.find((s) => s.a.id === action.id);
  const markerAt = mine ? mine.left + mine.width / 2 : 100;
  const bar = `<div class="v-bar" aria-hidden="true">
      ${segments.map((s) => `<span class="v-seg tone-${actionTones[s.a.id] || 'violet'} ${s.a.id === action.id ? 'is-mine' : ''} ${s.a.id === best?.id ? 'is-best' : ''}" style="left:${s.left}%;width:${s.width}%"></span>`).join('')}
      ${mine?.width > 0 ? `<span class="v-marker v-marker-${tone}" style="left:${Math.min(98, Math.max(2, markerAt))}%"></span>` : ''}
    </div>`;
  const gap = loss > 0.005 ? `<span class="v-ev v-action-loss" title="EV given up versus the best action" aria-label="${safe(loss)} big blinds of expected value given up">−${safe(loss)} BB</span>` : '';
  return `<div class="feedback v-card v-card-${tone}">
    <div class="v-card-head">${emblem(tone, 30)}<strong class="v-card-word" role="status">${VERDICT_WORD[tone]}</strong>${gap}${trail(history)}</div>
    ${bar}
    ${reviewMix(f)}
    <details class="v-grade-reason"><summary>How grades work</summary><p>${safe(gradeReason(f))}</p><p>${GRADE_RULES}</p></details>
    ${review}
  </div>`;
}

// One concrete cue, shared by the end-of-decision review and the Coach.
// Keep pot odds conditional. Future bets and rake change the break-even point.
export function quickCue(spot, best, result = null) {
  // With the strategy result in hand, the short line is the same reason the full analysis gives
  // (lesson.js), so every room answers the question instead of only asking it.
  if (result?.actions?.length && best) {
    let lesson = null;
    try { lesson = lessonFor({ spot, result, best }); } catch { lesson = null; }
    const note = mixNote(result);
    if (lesson?.text) return note ? `${lesson.text} ${note}` : lesson.text;
    if (note) return note;
  }
  const pre = spot.street === 'preflop';
  const cards = spot.heroCards ?? [];
  const hand = pre ? holeWords(cards) : handWords(cards, spot.board ?? []);
  const price = priceOf(spot);
  if (pre && spot.spotType === 'rfi') {
    const seats = positionsFor(spot.players ?? 6);
    const left = seats.length - seats.indexOf(spot.heroPosition) - 1;
    const behind = left === 1 ? 'Only the big blind remains' : `${left} players still have cards`;
    if (best.id === 'fold') return `${behind}. Be selective with ${hand} from ${spot.heroPosition}.`;
    if (best.id === 'call') return `Completing with ${hand} lets you play against the big blind for half a blind more.`;
    return left <= 2 ? `With only ${left === 1 ? 'the big blind' : 'the blinds'} left, you can open a wider range here.`
      : `From ${spot.heroPosition}, ${hand} can open even with ${left} players behind you.`;
  }
  if (['call', 'fold'].includes(best.id)) {
    if (!price || price.toCall > spot.effectiveStack) return 'Use only the pot you can win when working out your calling price.';
    const need = Math.round(price.need);
    if (spot.street === 'river') return `You need ${need}% equity to call before rake: call when at least that share of ${spot.opponentPosition}'s betting hands are bluffs or worse hands you beat.`;
    const reminder = price.toCall === spot.effectiveStack ? '' : ' More bets can still come, so a hand needs a little more than that to call.';
    return `Calling ${r2(price.toCall)} BB needs ${need}% equity before rake if betting ends here.${reminder}`;
  }
  if (pre) return `Reraising ${hand} folds out many of ${spot.opponentPosition}'s weaker hands, and when called by better ones it still plays well after the flop.`;
  if (best.id === 'check') return `You have ${hand}. A bet would be called mostly by better hands, so check.`;
  if (hand.includes('no pair') || hand.includes('-high')) return `You have ${hand}. It rarely wins at showdown, so a bet works by folding out better hands.`;
  return `You have ${hand}. Bet because enough worse hands call or better hands fold to make it pay.`;
}

export function quickAction(spot, action) {
  if (action.id === 'raise' && action.size > 0) return `Raise to ${r2(preflopCommitted(spot) + action.size)} BB`;
  if (action.id.startsWith('bet') && action.size > 0) return `Bet ${r2(action.size)} BB`;
  return action.label;
}

export function quickVerdict({ spot, result, action, best, tone, sizeWord }) {
  const other = result.actions.filter((a) => !a.offTree && a.id !== best.id && a.frequency >= 20)
    .sort((a, b) => b.frequency - a.frequency)[0];
  const picked = action && action.id !== best.id ? ` · You chose ${safe(action.label)}` : '';
  const describe = (a) => `${safe(quickAction(spot, a))} <span>${Math.round(a.frequency)}%</span>`;
  return `<section class="quick-verdict" role="status">
    <div class="quick-grade">${action ? `${emblem(tone, 34)}<strong>${VERDICT_WORD[tone]}</strong>${picked}${sizeWord ? ' · ' + safe(sizeWord) : ''}` : 'Suggested play'}</div>
    <h2>${describe(best)}${other ? `<small>or ${describe(other)}</small>` : ''}</h2>
    <p>${richCue(quickCue(spot, best, result))}</p>
  </section>`;
}

// The slider grades "bet or check" separately from the size. An aggregate bet
// frequency is never the frequency of the individual wager the player entered.
function reviewMix({ spot, result, action }) {
  const tree = result.exploitActive ? null : result.sizeActions;
  const rows = tree ?? result.actions;
  const selected = tree && result.sizingMeta
    ? rows.find((a) => !['call', 'fold', 'check'].includes(a.id) && a.size === result.sizingMeta.size)
    : action;
  const actions = rows.map((a) => {
    // Standalone verdict cards may lack the spot and its blind commitments.
    if (!spot || (result.grouped && !tree)) return a;
    const label = a.id === 'all-in' && a.size > 0 ? `All-in ${r2(preflopCommitted(spot) + a.size)} BB`
      : a.id === 'call' && a.size > 0 ? `${a.label} ${r2(a.size)} BB` : quickAction(spot, a);
    return { ...a, label };
  });
  return actionMixTable({ ...result, actions }, { chosenId: selected?.id ?? '' });
}

/**
 * What your bet or raise size was worth, in one sentence of the analysis text. Empty without a
 * size grade: no slider was used, or betting itself was the wrong play.
 */
export function sizeLine({ spot, result, sizeGraded, tone }) {
  const grade = sizeGraded && tone !== 'miss' ? sizeGrade(result?.sizingMeta, result?.sizingGuide) : null;
  if (!grade) return '';
  const raise = spot.street === 'preflop' || spot.toCall > 0;
  const total = (size) => r2(preflopCommitted(spot) + size);
  const mine = `${raise ? 'raise to' : 'bet of'} ${total(grade.size)} BB`;
  const about = Math.round(total(grade.bestSize) * 10) / 10;
  const best = `${about} BB`;
  if (total(grade.size) === total(grade.bestSize) || (grade.tone === 'good' && total(grade.size) === about)) return `Your ${mine} is the best size.`;
  if (grade.tone === 'good') return `Your ${mine} is as good as the best size, about ${best}.`;
  const cost = grade.loss >= 0.05 ? ` and costs about ${r2(grade.loss)} BB` : '';
  return grade.tone === 'mixed' ? `Your ${mine} is a fine size${cost}; the best is about ${best}.`
    : `Your ${mine} is too ${grade.size > grade.bestSize ? 'big' : 'small'}${cost}; the best size is about ${best}.`;
}

/** The primary review keeps the numbers visible and longer coaching optional. */
export function analysisVerdict(f) {
  const { tone, best, result, spot, action, loss = 0 } = f;
  const family = result.grouped && (best.id === 'raise' || best.id.startsWith('bet'));
  const lead = family ? best.label : quickAction(spot, best);
  const differs = action.id !== best.id;
  const cue = differs && tone === 'good' && action.frequency < 40 && !action.evModel
    ? `Your ${action.label.toLowerCase()} ${loss < 0.005 ? 'ties the best EV' : `is only ${r2(loss)} BB below the best EV`}, even though ${best.label.toLowerCase()} is more common.`
    : quickCue(spot, best, result);
  return `<section class="quick-verdict analysis-verdict">
    <div class="quick-grade" role="status">${emblem(tone, 32)}
      <strong>${differs ? `<small>You chose ${safe(action.label)}</small>` : ''}${VERDICT_WORD[tone]}</strong>
      <span>${differs ? '<small>Most used</small>' : ''}${safe(lead)} · ${r2(best.frequency)}%</span>
    </div>
    ${reviewMix(f)}
    <p>${richCue([cue, sizeLine(f)].filter(Boolean).join(' '))}</p>
  </section>`;
}
