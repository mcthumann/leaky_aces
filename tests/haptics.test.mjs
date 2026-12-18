// Haptics (Claude, per Cole): a short buzz on each graded decision, matching the sounds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PATTERNS, verdictPattern } from '../src/haptics.js';

test('each grade maps to the pattern that matches its sound', () => {
  assert.equal(verdictPattern({ tone: 'good', streak: 1 }), 'good');
  assert.equal(verdictPattern({ tone: 'good', streak: 5 }), 'hot');
  assert.equal(verdictPattern({ tone: 'good', streak: 4, newBest: true }), 'best');
  assert.equal(verdictPattern({ tone: 'good', streak: 2, newBest: true }), 'good');
  assert.equal(verdictPattern({ tone: 'mixed', streak: 3 }), 'mixed');
  assert.equal(verdictPattern({ tone: 'miss', lostStreak: 1 }), 'miss');
  assert.equal(verdictPattern({ tone: 'miss', lostStreak: 4 }), 'broken');
  assert.equal(verdictPattern({ tone: 'ungraded' }), null);
  assert.equal(verdictPattern(), null);
});

test('patterns stay short: under half a second, and at most three iPhone ticks', () => {
  for (const [name, p] of Object.entries(PATTERNS)) {
    const total = p.vibrate.reduce((a, b) => a + b, 0);
    assert.ok(total < 500, `${name} runs ${total} ms`);
    assert.ok(p.ticks >= 1 && p.ticks <= 3, `${name} has ${p.ticks} ticks`);
  }
});
