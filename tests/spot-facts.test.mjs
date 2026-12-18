import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFiftyLibrary, LATE_PACK_URL } from '../src/fifty-postflop.js';
import { FLOP_PACK_URL } from '../src/flop-packs.js';
import { actionFacts, advantages, factsFor } from '../src/spot-facts.js';
import { sizeFactsLine } from '../src/fact-lines.js';
import { lessonFor } from '../src/lesson.js';
import { sizeReason } from '../src/sizing-teach.js';
import { createSpot, updateSpot } from '../src/game.js';
import { calculateStrategy } from '../src/strategy.js';

const load = (url) => JSON.parse(readFileSync(new URL('../' + url, import.meta.url)));
const tables = [FLOP_PACK_URL, LATE_PACK_URL].flatMap((url) => buildFiftyLibrary(load(url))).flatMap((g) => g.tables ?? g.pairs.flat());

test('every solved 50/50 table carries both ranges, and the facts add up', () => {
  assert.ok(tables.length > 50);
  for (const { spot, result } of tables) {
    const f = factsFor(spot, result);
    assert.ok(f, `${spot.board.join('')} has a picture`);
    for (const side of [f.hero, f.villain]) {
      const sum = side.strong + side.top + side.weak + side.draw + side.air;
      assert.ok(Math.abs(sum - 1) < 1e-6);
    }
    const shares = f.byAction.reduce((s, a) => s + a.share, 0);
    assert.ok(Math.abs(shares - 1) < 0.01, `strategies sum to 1 (${shares})`);
    const v = f.vsHand;
    assert.ok(Math.abs(v.better + v.tie + v.worse - 1) < 1e-6);
  }
});

test('a size is called polarized only when its hands are', () => {
  let polar = 0;
  for (const { spot, result } of tables) {
    const f = factsFor(spot, result);
    for (const a of result.actions.filter((x) => x.size > 0 && x.id !== 'call')) {
      const line = sizeFactsLine(spot, f, a);
      if (!/polarized/.test(line)) continue;
      polar += 1;
      const m = actionFacts(f, a).mix;
      assert.ok(m.strong >= 0.3 && m.draw + m.air >= 0.2 && m.top + m.weak <= 0.25, line);
    }
  }
  assert.ok(polar > 0);
});

test('a bluff only calls their range capped when it has few of the strongest hands', () => {
  for (const { spot, result } of tables) {
    const best = [...result.actions].sort((a, b) => b.frequency - a.frequency)[0];
    const text = lessonFor({ spot, result, best })?.text ?? '';
    if (!/few of the strongest hands/.test(text)) continue;
    const f = factsFor(spot, result);
    assert.ok(advantages(f).nuts === 'hero' || f.villain.strong <= 0.05, text);
  }
});

test('a river size reason never mentions the next card, solved or not', () => {
  const spot = createSpot('river-thin-value');
  const result = calculateStrategy(spot);
  for (const size of [3, 8, 16, 30]) assert.doesNotMatch(sizeReason(spot, size, 0, result), /next card|draws pay/);
});

test('a preflop reraise bluff claims blockers only with an ace or a king', () => {
  const qj = updateSpot(createSpot('preflop-bb-defense'), { heroCards: ['Qd', 'Jd'] });
  const result = calculateStrategy(qj);
  const raise = result.actions.find((a) => a.id === 'raise');
  const text = lessonFor({ spot: qj, result, best: raise })?.text ?? '';
  assert.doesNotMatch(text, /blocks|less likely/);
});
