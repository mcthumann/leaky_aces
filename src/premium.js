/**
 * @module premium
 * Leaky Aces Premium preview (see docs/PREMIUM_PLAN.md): tokens, the streak multiplier and the
 * top-20% free-month line. Nothing here takes payment. "Subscribe" only flips a local flag so the
 * paywall and the perks can be tried out.
 *
 * Tokens have no cash value. They come from skill, not volume: a graded decision earns what it adds
 * to its ranked streak (1 for Correct, +2 or +1 for the size), a perfect 50/50 pair earns 2, and a
 * mistake earns nothing. Consecutive days on the site multiply what a decision earns, up to 2x.
 */

import { streakPoints } from './leaderboards.js';

export const FREE_SHARE = 0.2;
export const PRICE = 12;
export const FIFTY_PAIR_TOKENS = 2;

// Consecutive days → multiplier. The cap (2x) keeps a long streak from outrunning skill.
export const MULTIPLIER_STEPS = [
  { days: 30, multiplier: 2 },
  { days: 14, multiplier: 1.75 },
  { days: 7, multiplier: 1.5 },
  { days: 3, multiplier: 1.25 },
  { days: 1, multiplier: 1 },
];

export function multiplierFor(days) {
  return MULTIPLIER_STEPS.find((step) => days >= step.days)?.multiplier ?? 1;
}

/** The next step up from `days`, or null at the cap. */
export function nextStep(days) {
  const higher = MULTIPLIER_STEPS.filter((step) => step.days > days);
  return higher.length ? higher[higher.length - 1] : null;
}

const pad = (n) => String(n).padStart(2, '0');
export const localDay = (date = new Date()) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const localMonth = (date = new Date()) => localDay(date).slice(0, 7);

function dayBefore(day) {
  const [y, m, d] = day.split('-').map(Number);
  return localDay(new Date(y, m - 1, d - 1));
}

export function emptyPremium(date = new Date()) {
  return { month: localMonth(date), tokens: 0, lifetime: 0, lastDay: null, days: 0, subscribed: false, goldRim: false };
}

/** Keeps stored data's shape, and starts a new month's count when the month has turned. */
export function normalizePremium(value, date = new Date()) {
  const base = emptyPremium(date);
  if (!value || typeof value !== 'object') return base;
  const num = (n) => Math.max(0, Math.round(Number(n) || 0));
  const lastDay = /^\d{4}-\d{2}-\d{2}$/.test(value.lastDay ?? '') ? value.lastDay : null;
  const today = localDay(date);
  // A streak survives until the end of the day after the last visit.
  const days = lastDay === today || (lastDay && dayBefore(today) === lastDay) ? num(value.days) : 0;
  return {
    month: base.month,
    tokens: value.month === base.month ? num(value.tokens) : 0,
    lifetime: num(value.lifetime),
    lastDay,
    days,
    subscribed: value.subscribed === true,
    goldRim: value.goldRim === true,
  };
}

/** Counts today as a visit: extends the day streak or starts a new one. */
export function markVisit(state, date = new Date()) {
  const s = normalizePremium(state, date);
  const today = localDay(date);
  if (s.lastDay === today) return s;
  const days = s.lastDay && dayBefore(today) === s.lastDay ? s.days + 1 : 1;
  return { ...s, lastDay: today, days };
}

/** Tokens a graded decision earns before the multiplier (0 for a mistake or an ungraded spot). */
export function decisionTokens(feedback) {
  return streakPoints(feedback) ?? 0;
}

/** Adds `base` tokens with today's multiplier. Returns the new state and what was earned. */
export function award(state, base, date = new Date()) {
  const s = markVisit(state, date);
  if (!(base > 0)) return { state: s, earned: 0, multiplier: multiplierFor(s.days) };
  const multiplier = multiplierFor(s.days);
  const earned = Math.round(base * multiplier);
  return { state: { ...s, tokens: s.tokens + earned, lifetime: s.lifetime + earned }, earned, multiplier };
}

// ---------- the free-month line ----------
// Until a shared board exists, the preview ranks you against a fixed field of sample players whose
// month-to-date totals grow with the day of the month. The page labels them as sample players.

function sampleField(size = 199) {
  let seed = 20261219;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  // A long tail: most players earn a little, a few earn a lot. Full-month totals.
  return Array.from({ length: size }, () => Math.round(40 + 2600 * rand() ** 2.4));
}
const FIELD = sampleField();

export function monthProgress(date = new Date()) {
  const daysInMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  return Math.min(1, (date.getDate() - 1 + date.getHours() / 24) / daysInMonth + 1 / daysInMonth / 2);
}

/** Where `tokens` sits in this month's field, and the token total that makes the top 20%. */
export function freeMonthStanding(tokens, date = new Date(), field = FIELD) {
  const progress = monthProgress(date);
  const others = field.map((total) => Math.round(total * progress));
  const players = others.length + 1;
  const freeSpots = Math.max(1, Math.floor(players * FREE_SHARE));
  // You make the top 20% when no more than freeSpots - 1 sample players are above you.
  const line = [...others].sort((a, b) => b - a)[freeSpots - 1];
  const rank = 1 + others.filter((t) => t > tokens).length;
  const qualifies = tokens >= line;
  return {
    players,
    rank,
    freeSpots,
    line,
    qualifies,
    gap: Math.abs(tokens - line),
    topPercent: Math.max(1, Math.ceil((rank / players) * 100)),
  };
}
