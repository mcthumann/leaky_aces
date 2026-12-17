// Every screen of one decision has to agree with itself: the grade, the reason sentence, the chart
// line and the numbers (learner review, 16 December 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { lessonFor, mixNote } from '../src/lesson.js';
import { openRangeLine } from '../src/reasoning.js';
import { preflopOpeningRange } from '../src/preflop-gto.js';
import { quickCue } from '../src/verdict.js';
import { MIN_RANGE_COMBOS } from '../src/pre-act-questions.js';

const a = (id, frequency, ev, size) => ({ id, frequency, ev, ...(size ? { size } : {}) });
const rfi = (heroPosition, heroCards) => ({ street: 'preflop', spotType: 'rfi', heroPosition, heroCards, players: 6, stackDepth: 100, board: [] });

test('a hand the chart opens but the strategy folds is never called "a standard open"', () => {
  const line = openRangeLine(rfi('BTN', ['Jc', '8h']), 'fold');
  assert.doesNotMatch(line, /standard open|well inside/);
  assert.match(line, /strategy folds it/);
  assert.match(line, /grade follows the strategy/);
});

test('when chart and strategy agree, the chart line adds the nearest hand instead of repeating the reason', () => {
  const { weights } = preflopOpeningRange('UTG', 6, 100);
  assert.equal((weights.K5o ?? 0) >= 0.5, false);
  const line = openRangeLine(rfi('UTG', ['Kd', '5s']), 'fold');
  assert.doesNotMatch(line, /is outside/);
  assert.match(line, /K-x offsuit|K-high offsuit/);
});

test('every chart-vs-strategy disagreement from every seat is named once, never contradicted', () => {
  for (const pos of ['UTG', 'HJ', 'CO', 'BTN', 'SB']) {
    const { weights } = preflopOpeningRange(pos, 6, 100);
    for (const [hand, w] of Object.entries(weights)) {
      if (hand.length !== 3) continue;
      const cards = [`${hand[0]}${hand[2] === 's' ? 'h' : 'c'}`, `${hand[1]}h`];
      const best = w >= 0.5 ? 'fold' : 'raise';
      const line = openRangeLine(rfi(pos, cards), best);
      assert.match(line, w >= 0.5 ? /strategy folds it/ : /strategy opens it/, `${pos} ${hand}`);
    }
  }
});

test('a bluff raise facing a bet never says the bettor "checked"', () => {
  const spot = { street: 'flop', heroCards: ['6d', '4d'], board: ['9h', 'Kh', '8s'], pot: 32, toCall: 15, heroPosition: 'BB', opponentPosition: 'SB' };
  const actions = [a('fold', 0, 0), a('call', 0, 2.42), a('all-in', 100, 7.36, 91.5)];
  const out = lessonFor({ spot, result: { actions }, best: actions[2], mine: actions[0], tone: 'miss' });
  if (out) assert.doesNotMatch(out.text, /capped after checking/);
});

test('a bluff bet out of position does not claim the opponent checked', () => {
  const spot = { street: 'flop', heroCards: ['Kd', '9c'], board: ['Js', 'Jh', 'Ts'], pot: 5.5, toCall: 0, heroPosition: 'BB', opponentPosition: 'BTN' };
  const actions = [a('check', 36, 1.22), a('bet-small', 64, 1.2, 1.82)];
  const out = lessonFor({ spot, result: { actions }, best: actions[1] });
  assert.ok(out);
  assert.doesNotMatch(out.text, /capped after checking/);
});

test('mixes at equal EV and unused higher-EV rows are explained in words', () => {
  assert.match(mixNote({ actions: [a('fold', 54, 0), a('raise', 46, 0.01)] }), /worth about the same/);
  assert.match(mixNote({ actions: [a('fold', 0, 0), a('raise', 100, 0.05), { ...a('all-in', 0, 0.28), evModel: true }] }), /rough estimate/);
  assert.equal(mixNote({ actions: [a('fold', 100, 0), a('raise', 0, -2)] }), '');
});

test('short review lines answer instead of ending on a question', () => {
  const spot = { street: 'preflop', spotType: 'blind-defense', heroCards: ['Ah', '5h'], heroPosition: 'SB', opponentPosition: 'BTN', players: 6, pot: 4, toCall: 2, effectiveStack: 99.5, board: [] };
  const best = a('raise', 99, 0.82, 9.5);
  for (const line of [quickCue(spot, best), quickCue(spot, best, { actions: [a('fold', 0, 0), a('call', 1, 0.61), best] })]) {
    assert.doesNotMatch(line, /\?$/, line);
  }
});

test('range questions are not asked about a handful of combos', () => {
  assert.ok(MIN_RANGE_COMBOS >= 10);
});

test('the glossary covers the terms the trainer uses and its own labels', async () => {
  const { GLOSSARY, glossaryHtml } = await import('../src/insight.js');
  const keys = GLOSSARY.map(([, key]) => key);
  for (const term of ['3-bet', 'c-bet', 'limp', 'combo', 'suited', 'in position', 'nut advantage', 'range advantage', 'MDF', 'GTO', 'capped', 'outs']) {
    assert.ok(keys.includes(term), term);
  }
  const html = glossaryHtml();
  for (const label of ['Training chart', 'Training estimate', 'BAL', 'Hand strength', 'Exploitative mode']) assert.ok(html.includes(label), label);
});
