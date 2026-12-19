import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { award, decisionTokens, freeMonthStanding, markVisit, multiplierFor, nextStep, normalizePremium } from '../src/premium.js';
import { premiumDialog, tokenCounter } from '../src/premium-ui.js';

const day = (d, h = 12) => new Date(2026, 11, d, h);

test('tokens come from skill: a mistake or an ungraded spot earns nothing', () => {
  assert.equal(decisionTokens({ tone: 'good', sizeGraded: false }), 1);
  assert.equal(decisionTokens({ tone: 'good', sizeGraded: true, sizeTone: 'good' }), 3);
  assert.equal(decisionTokens({ tone: 'good', sizeGraded: true, sizeTone: 'mixed' }), 2);
  assert.equal(decisionTokens({ tone: 'miss' }), 0);
  assert.equal(decisionTokens({ tone: 'ungraded' }), 0);
  assert.equal(decisionTokens(null), 0);
});

test('the streak multiplier steps up and caps at 2x', () => {
  assert.deepEqual([1, 2, 3, 7, 14, 29, 30, 365].map(multiplierFor), [1, 1, 1.25, 1.5, 1.75, 1.75, 2, 2]);
  assert.deepEqual(nextStep(5), { days: 7, multiplier: 1.5 });
  assert.equal(nextStep(30), null);
});

test('consecutive days extend the streak, a missed day resets it', () => {
  let s = markVisit(null, day(1));
  assert.equal(s.days, 1);
  s = markVisit(s, day(1, 20));
  assert.equal(s.days, 1);
  s = markVisit(s, day(2));
  s = markVisit(s, day(3));
  assert.equal(s.days, 3);
  assert.equal(normalizePremium(s, day(4)).days, 3);
  assert.equal(normalizePremium(s, day(5)).days, 0);
  assert.equal(markVisit(s, day(5)).days, 1);
});

test('the multiplier applies to what a decision earns, and the month resets the count', () => {
  let s = { ...markVisit(null, day(1)), days: 7, lastDay: '2026-12-01' };
  const step = award(s, 3, day(1));
  assert.equal(step.multiplier, 1.5);
  assert.equal(step.earned, 5);
  assert.equal(step.state.tokens, 5);
  assert.equal(award(step.state, 0, day(1)).earned, 0);
  const next = normalizePremium(step.state, new Date(2027, 0, 1));
  assert.equal(next.tokens, 0);
  assert.equal(next.lifetime, 5);
});

test('the free-month line is the top 20% of the field', () => {
  const field = Array.from({ length: 9 }, (_, i) => (i + 1) * 100);
  const end = new Date(2026, 11, 31, 23);
  const low = freeMonthStanding(0, end, field);
  assert.equal(low.players, 10);
  assert.equal(low.freeSpots, 2);
  assert.equal(low.qualifies, false);
  const high = freeMonthStanding(low.line, end, field);
  assert.equal(high.qualifies, true);
  assert.equal(high.rank, 2);
});

test('the Premium screen says it is a preview and takes no payment', () => {
  const s = normalizePremium(null, day(19));
  const html = premiumDialog(s, day(19));
  assert.match(html, /no payment is taken/);
  assert.match(html, /no cash value/);
  assert.match(html, /data-command="premium-subscribe"/);
  assert.match(premiumDialog({ ...s, subscribed: true }, day(19)), /You're a member/);
  assert.match(tokenCounter({ ...s, tokens: 42, days: 7 }), /42<\/strong> tokens[\s\S]*1\.5×/);
});

test('the build and the service worker ship the Premium files', async () => {
  const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  const build = await readFile(new URL('../scripts/build.mjs', import.meta.url), 'utf8');
  const index = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  for (const f of ['./premium.css', './src/premium.js', './src/premium-ui.js']) assert.ok(sw.includes(`'${f}'`), f);
  assert.ok(build.includes("'premium.css'"));
  assert.ok(index.includes('./premium.css'));
});
