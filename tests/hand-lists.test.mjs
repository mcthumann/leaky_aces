import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateHand } from '../src/simulation.js';
import { createSpot, updateSpot } from '../src/game.js';
import { factsFor } from '../src/spot-facts.js';
import { inTen, timesInTen } from '../src/fact-lines.js';
import { lessonFor } from '../src/lesson.js';
import { handLists } from '../src/hand-lists.js';

const board = ['Qd', '7s', '2c', '9s', '3s'];
const villain = ['AsKs', 'KsJs', '7h7d', '9h7h', 'QcTc', 'AcKc'];
const spot = { ...updateSpot(createSpot('river-bluff-catch'), { heroCards: ['Ah', 'Qh'], board }), street: 'river', pot: 39, toCall: 17, opponentPosition: 'BB' };
const picture = (w) => ({ actions: [{ id: 'fold' }, { id: 'call' }], hero: { hands: ['AhQh'], w: [1], f: [1, 0] }, villain: { hands: villain, w } });
const actions = [{ id: 'fold', label: 'Fold', frequency: 100, ev: 0 }, { id: 'call', label: 'Call', frequency: 0, ev: -16 }];

test('every hand is listed on the side it belongs to', () => {
  const { vsHand } = factsFor(spot, { actions, picture: picture([5, 5, 3, 3, 1, 1]) });
  const score = (cards) => evaluateHand([...cards, ...board]).score;
  assert.ok(villain.slice(0, 4).every((k) => score([k.slice(0, 2), k.slice(2)]) > score(spot.heroCards)));
  assert.deepEqual(vsHand.beatsYou.map((g) => [g.kind, g.hands]), [['flushes', ['A♠K♠', 'K♠J♠']], ['sets', ['77']], ['two pair', ['97s']]]);
  assert.deepEqual(vsHand.youBeat.map((g) => g.hands).flat().sort(), ['AKs', 'QTs']);
});

test('a river fold names the hands and the price in counts, not equity percentages', () => {
  const result = { actions, picture: picture([5, 5, 3, 3, 0.3, 0.3]) };
  const { text } = lessonFor({ spot, result, best: actions[0], mine: actions[1], tone: 'miss', nums: { equity: 3, need: 30, closes: true } });
  assert.match(text, /almost all of the hands that bet here beat you, mostly flushes, sets,? and two pair/);
  assert.match(text, /has to win about 3 times in 10, and you win almost never, so fold/);
  assert.doesNotMatch(text, /equity|\b3%|\b30%/);
  const html = handLists(spot, result);
  assert.match(html, /Hands that beat you <small>almost all of BB’s betting hands/);
  assert.match(html, /top pair, worse kicker/);
  assert.match(html, /aria-label="pair of sevens"/);
});

test('no lists without the opponent\'s solved hands', () => {
  assert.equal(handLists(spot, { actions }), '');
});

test('counts stay honest at the edges', () => {
  assert.equal(inTen(0), 'none');
  assert.equal(inTen(0.03), 'very few');
  assert.equal(inTen(0.25), '2 to 3 in 10');
  assert.equal(inTen(0.997), 'almost all');
  assert.equal(inTen(1), 'all');
  assert.equal(timesInTen(0.3), 'about 3 times in 10');
});
