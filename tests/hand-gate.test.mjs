import assert from 'node:assert/strict';
import test from 'node:test';
import { UNLOCK_HANDS, countsTowardUnlock, handGate, renderLockedLeaks, unlockNudge } from '../src/hand-gate.js';
import { renderLeaksHome } from '../src/leaks-ui.js';

test('My game unlocks at 300 uploaded hands or 300 Random full hands, not a mix', () => {
  assert.equal(UNLOCK_HANDS, 300);
  assert.equal(handGate({ uploaded: 0, played: 0 }).unlocked, false);
  assert.equal(handGate({ uploaded: 299, played: 299 }).unlocked, false);
  assert.equal(handGate({ uploaded: 300 }).unlocked, true);
  assert.equal(handGate({ played: 300 }).unlocked, true);
  assert.deepEqual(handGate({ uploaded: 40, played: 88 }), { need: 300, uploaded: 40, played: 88, unlocked: false, remaining: 212, uploadRemaining: 260 });
});

test('only Random full hands played to the end count', () => {
  assert.equal(countsTowardUnlock({ room: 'hand', dealMode: 'random' }), true);
  assert.equal(countsTowardUnlock({ room: 'hand', dealMode: 'playable' }), false);
  assert.equal(countsTowardUnlock({ room: 'preflop', dealMode: 'random' }), false);
  assert.equal(countsTowardUnlock({ room: 'hand', dealMode: 'random', stopAfter: 'flop' }), false);
});

test('the table shows progress on the first hand, every 25 hands and at the target', () => {
  assert.match(unlockNudge(1), /1 \/ 300 hands · 299 more/);
  assert.equal(unlockNudge(2), '');
  assert.match(unlockNudge(25), /275 more to unlock/);
  assert.match(unlockNudge(300), /unlocked in My game/);
  assert.equal(unlockNudge(301), '');
  assert.equal(unlockNudge(325), '');
});

test('a locked My game says how many more hands to play and hides leaks and the chart', () => {
  const gate = handGate({ uploaded: 0, played: 88 });
  assert.match(renderLockedLeaks(gate), /Play 212 more hands to unlock your leaks/);
  assert.match(renderLockedLeaks(handGate()), /Play 300 hands to unlock your leaks/);
  const leak = { id: 'x', title: 'Leak title', headline: 'Too loose', why: 'why', nodeIds: [] };
  const html = renderLeaksHome({ counts: { app: 88, uploaded: 0, decisions: 4 }, leaks: [leak], trend: { enough: false, total: 0 }, source: 'app', range: 100, gate });
  assert.match(html, /212 more hands/);
  assert.doesNotMatch(html, /Leak title|Decision score/);
  const open = renderLeaksHome({ counts: { app: 300, uploaded: 0, decisions: 4 }, leaks: [leak], trend: { enough: false, total: 0 }, source: 'app', range: 100, gate: handGate({ played: 300 }) });
  assert.match(open, /Leak title/);
});
