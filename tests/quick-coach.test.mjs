import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSpotFromGraphNode } from '../src/knowledge-graph.js';
import { calculateStrategy } from '../src/strategy.js';
import { spotFacts } from '../src/coach-lessons.js';
import { renderQuickCoach } from '../src/coach-ui.js';
import { quickAction, quickCue, quickVerdict } from '../src/verdict.js';

const spot = buildSpotFromGraphNode('pf-bb-defend');
const result = calculateStrategy(spot);
const lesson = {
  spot: { ...spot, importedDecision: true, decisionKind: 'vsOpen', heroCommitted: 1 },
  result, facts: spotFacts(spot, result), title: 'Big blind defense', recordedPlay: 'folded', messages: [],
};

test('Coach deals an imported hand with the amount faced, no visible strategy or chat, then one takeaway', () => {
  const before = renderQuickCoach({ lesson });
  assert.match(before, /BTN opens to 2.5 BB/);
  assert.match(before, /data-quick-play="fold".*data-quick-play="call"/s);
  assert.doesNotMatch(before, /quick-verdict|coach-msg|Big blind defense|folded/);
  const after = renderQuickCoach({ lesson, choice: 'fold', drill: 'pf-bb-defend' });
  assert.match(after, /quick-verdict/);
  assert.match(after, /In game you folded/);
  assert.match(after, /Walk me through it/);
  assert.match(after, /data-leak-drill="pf-bb-defend"/);
  assert.doesNotMatch(after, /data-quick-play/);
  const shown = renderQuickCoach({ lesson, choice: 'show' });
  assert.match(shown, /Suggested play/);
  assert.doesNotMatch(shown, /Correct|Poor choice|Defensible/);
});

test('unreliable solutions and unsupported actions cannot earn a quick grade', () => {
  const warning = { ...lesson, result: { ...result, solverMeta: { gradeWarning: 'unreliable' } } };
  assert.doesNotMatch(renderQuickCoach({ lesson: warning }), /data-quick-play|quick-verdict/);
  const off = { ...lesson, result: { ...result, actions: result.actions.map((a) => ({ ...a, offTree: a.id === 'call' })) } };
  assert.doesNotMatch(renderQuickCoach({ lesson: off }), /data-quick-play="call"/);
});

test('short analysis keeps the mix, price and raise-to amount interpretable', () => {
  const best = { id: 'call', frequency: 51, label: 'Call' };
  const raise = { id: 'raise', frequency: 49, label: 'Raise', size: 9 };
  assert.equal(quickAction(spot, raise), 'Raise to 10 BB');
  assert.match(quickCue(spot, best), /27% equity before rake if betting ends here/);
  const html = quickVerdict({ spot, result: { actions: [best, raise] }, best, action: raise, tone: 'good' });
  assert.match(html, /51%.*Raise to 10 BB.*49%/s);
  assert.doesNotMatch(html, /action-mix|insight-more/);
});

test('Coach table says what every seat did, so the opener and the folds are clear', async () => {
  const { seatActions } = await import('../src/coach-ui.js');
  const order = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
  const labels = (spot, hero, villain) => Object.fromEntries([...seatActions(spot, hero, villain, order)].map(([k, v]) => [k, v.label]));
  assert.deepEqual(labels({ street: 'preflop', spotType: 'rfi', toCall: 1, players: 6 }, 'CO', 'BB'),
    { UTG: 'Folded', HJ: 'Folded', BTN: 'To act', SB: 'To act', BB: 'To act' });
  assert.deepEqual(labels({ street: 'preflop', spotType: 'blind-defense', toCall: 1.5, pot: 4, players: 6 }, 'BB', 'BTN'),
    { UTG: 'Folded', HJ: 'Folded', CO: 'Folded', BTN: 'Opens to 2.5', SB: 'Folded' });
  assert.deepEqual(labels({ street: 'preflop', spotType: 'four-bet', toCall: 5.5, pot: 12, players: 6 }, 'CO', 'BTN'),
    { UTG: 'Folded', HJ: 'Folded', CO: 'Opened 2.5', BTN: '3-bets to 8', SB: 'Folded', BB: 'Folded' });
  assert.equal(labels({ street: 'flop', toCall: 0, board: ['Qd', '7s', '2c'], players: 6 }, 'CO', 'BB').BB, 'Checks');
  assert.equal(labels({ street: 'flop', toCall: 3, board: ['Qd', '7s', '2c'], players: 6 }, 'BB', 'CO').CO, 'Bets 3');
});

test('a percentage is shown only when a solve covers the spot', () => {
  const action = result.actions[0];
  const html = (exact) => quickVerdict({ spot, result: { ...result, exact }, action, best: action, tone: 'good' });
  assert.match(html(true), /\d+%/);
  assert.match(html(false).match(/<h2>.*?<\/h2>/s)[0], /Estimate/);
  assert.doesNotMatch(html(false).match(/<h2>.*?<\/h2>/s)[0], /\d+%/);
});
