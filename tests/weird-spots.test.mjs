// The weird-spots strategy audit (Dec 19, 2026): its acceptance checks, re-run spot by spot.
// 1 paired-board naming, 2 shoves into small pots, 3 multiway, 4 unevaluated panels,
// 5 frequencies that follow EVs, 6 explanations, 7 one rule for leads (postflop-audit.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { defaultSpot, updateSpot } from '../src/game.js';
import { playLine, toSpot } from '../src/simulation.js';
import { calculateStrategy, NOT_EVALUATED_WARNING } from '../src/strategy.js';
import { coherentFrequencies, indifferenceBand } from '../src/solver-routing.js';
import { readSolveResponse, solveWith, wasmRunner, UNREACHED_WARNING } from '../src/real-solver.js';
import { boardWords, handWords } from '../src/lesson.js';
import { blockerEffect, rangeCombos } from '../src/reasoning.js';
import { decisionInsight } from '../src/insight.js';
import { actionMixTable } from '../src/ui.js';

const { instance } = await WebAssembly.instantiate(readFileSync(new URL('../solver/rangelab_solver.wasm', import.meta.url)));
const run = wasmRunner(instance);
const solve = (spot) => solveWith(run, spot);
const act = (result, id) => result.actions.find((a) => a.id === id);
const lead = (result) => result.actions.reduce((m, a) => (a.frequency > m.frequency ? a : m));
const plain = (insight) => [insight.key, ...insight.paragraphs].join(' ').replace(/<[^>]+>/g, '').replace(/\uFE0E/g, '');

const pairedLine = (extra = []) => ({
  players: 9, heroPosition: 'UTG', heroCards: ['Ad', '5d'], board: ['3h', 'Qd', 'Qc', '5h'],
  actions: [['UTG', 'raise', 2.5], ...extra, ['BB', 'call'], ['BB', 'bet', 2.64], ['UTG', 'call'],
    ...(extra.length ? [['LJ', 'call']] : []), ['BB', 'bet', 7.92]],
});

test('1: A-5 on 3-Q-Q-5 is two pair, queens and fives, and heads-up it calls the small turn bet', () => {
  assert.equal(handWords(['Ad', '5d'], ['3h', 'Qd', 'Qc', '5h']), 'two pair, queens and fives (the queens are on the board)');
  assert.equal(handWords(['Ad', '5d'], ['3h', 'Qd', 'Qc', '5h', '8s']), 'two pair, queens and fives (the queens are on the board)');
  // A pocket pair keeps its name.
  assert.equal(handWords(['7c', '7d'], ['Td', 'Ts', '4c']), 'an underpair');
  const spot = toSpot(playLine(pairedLine()));
  const result = calculateStrategy(spot, solve);
  assert.equal(result.exact, true);
  assert.equal(lead(result).id, 'call');
  assert.doesNotMatch(plain(decisionInsight({ spot, result })), /pair below top pair/);
});

test('2: the nut flush does not shove a 5.5 BB pot, and deeper stacks never shove more', () => {
  const bb = { heroPosition: 'BB', opponentPosition: 'BTN', pot: 5.5, toCall: 0, street: 'flop', heroCards: ['Ah', '5h'], board: ['Kh', 'Qh', '6h'] };
  const shove = [40, 100, 200].map((depth) => {
    const spot = updateSpot(defaultSpot(), { ...bb, stackDepth: depth, effectiveStack: depth - 2.5 });
    const result = calculateStrategy(spot);
    assert.doesNotMatch(plain(decisionInsight({ spot, result })), /many worse hands (that )?call a \d{3,}% pot/);
    return act(result, 'all-in').frequency;
  });
  assert.ok(shove[0] >= shove[1] && shove[1] >= shove[2], `all-in by depth ${shove}`);
  assert.ok(shove[1] < 50, `all-in is a minority at 100 BB (${shove[1]}%)`);
});

test('3: a multiway pot with a player behind is a heads-up approximation and is not graded', () => {
  const spot = toSpot(playLine({ players: 9, heroPosition: 'UTG', heroCards: ['Ad', '5d'], board: ['3h', 'Qd', 'Qc'],
    actions: [['UTG', 'raise', 2.5], ['LJ', 'call'], ['BB', 'call'], ['BB', 'bet', 2.64]] }));
  assert.equal(spot.playersInPot, 3);
  const result = calculateStrategy(spot, solve);
  assert.equal(result.solverMeta.headsUpOnly, true);
  assert.match(result.solverMeta.gradeWarning, /heads-up approximation, not a grade/);
  assert.equal(result.confidence.bars, 1);
  assert.match(actionMixTable(result), /Heads-up approximation/);
  // The paired turn three-way is the same.
  assert.equal(calculateStrategy(toSpot(playLine(pairedLine([['LJ', 'call']]))), solve).solverMeta.headsUpOnly, true);
});

test('4: a line the solve never reaches, or an all-zero panel facing a bet, reads "not evaluated" and is not graded', () => {
  const spot = updateSpot(defaultSpot(), { street: 'river', heroPosition: 'CO', opponentPosition: 'BTN', heroCards: ['Ad', 'Ts'],
    board: ['Qd', '8d', '2s', '9d', '3c'], pot: 47.5, toCall: 20, effectiveStack: 60 });
  const request = { stack: 8000 };
  const legal = [{ id: 'fold', size: 0 }, { id: 'call', size: 20 }];
  const response = { ok: true, actions: [['fold', 0], ['call', 0]], strategy: [1, 0], ev: [0, 0], range_strategy: [0.5, 0.5],
    equity: 0, hand_ev: 0, exploitability_pct: 0.1, iterations: 100, memory_mb: 10, picture: { hero: { hands: ['AdTs'], w: [1], eq: [0] }, villain: { hands: [], w: [], eq: [] } } };
  const record = readSolveResponse(spot, request, legal, response);
  assert.equal(record.solverMeta.unreached, true);
  assert.equal(record.solverMeta.gradeWarning, UNREACHED_WARNING);

  const zero = calculateStrategy(spot, () => ({ actions: [
    { id: 'fold', frequency: 100, ev: 0 }, { id: 'call', frequency: 0, ev: 0 }, { id: 'raise', frequency: 0, ev: 0 }, { id: 'all-in', frequency: 0, ev: 0 },
  ], solverOrigin: 'verified', source: 'Test solve' }));
  assert.equal(zero.notEvaluated, true);
  assert.equal(zero.solverMeta.gradeWarning, NOT_EVALUATED_WARNING);
  assert.match(actionMixTable(zero), /Not evaluated/);
  assert.doesNotMatch(actionMixTable(zero), /0\.00/);

  // A river with no bet where the hand never wins: zero EVs are a real answer and stay graded.
  const air = updateSpot(defaultSpot(), { street: 'river', heroPosition: 'CO', opponentPosition: 'BTN', heroCards: ['8s', 'Jd'],
    board: ['Qd', '7s', '2c', '9s', '4h'], pot: 5.5, toCall: 0, effectiveStack: 97.5 });
  const airResult = calculateStrategy(air, () => ({ actions: [
    { id: 'check', frequency: 50, ev: 0 }, { id: 'bet-small', frequency: 50, ev: 0 }, { id: 'bet-large', frequency: 0, ev: 0 }, { id: 'all-in', frequency: 0, ev: 0 },
  ], solverOrigin: 'verified', source: 'Test solve' }));
  assert.equal(airResult.notEvaluated, undefined);
});

test('5: frequencies follow the EVs shown beside them', () => {
  assert.equal(indifferenceBand(5.5), 0.055);
  assert.equal(indifferenceBand(1), 0.05);
  // A majority call at a stated loss beyond the band becomes a fold.
  const call = coherentFrequencies([{ id: 'fold', frequency: 42, ev: 0 }, { id: 'call', frequency: 58, ev: -0.1 }], 7.32);
  assert.deepEqual(call.map((a) => a.frequency), [100, 0]);
  assert.equal(call[1].solvedFrequency, 58);
  // The best EV never sits at ~0% when nothing else is within the band.
  const best = coherentFrequencies([{ id: 'check', frequency: 0.2, ev: 8.67 }, { id: 'bet-small', frequency: 99.8, ev: 8.4 }], 5.5);
  assert.deepEqual(best.map((a) => a.frequency), [100, 0]);
  // An equal-EV mix is left exactly as solved (the A♠9♦ 76/24 at +2.03).
  const mix = [{ id: 'check', frequency: 24, ev: 2.03 }, { id: 'bet-small', frequency: 76, ev: 2.03 }];
  assert.equal(coherentFrequencies(mix, 5.5), mix);
  // Off-tree rows keep their place.
  const offTree = [{ id: 'check', frequency: 100, ev: 1.4 }, { id: 'bet-small', frequency: 0, ev: 1.4, offTree: true }];
  assert.equal(coherentFrequencies(offTree, 5.5), offTree);

  // Live river bluff-catcher facing a third-pot bet: no majority call at a negative EV.
  const spot = updateSpot(defaultSpot(), { street: 'river', heroPosition: 'CO', opponentPosition: 'BTN', heroCards: ['8c', '8d'],
    board: ['Qd', '7s', '2c', '9s', 'Kh'], pot: 7.32, toCall: 1.82, effectiveStack: 97.5 });
  const result = calculateStrategy(spot, solve);
  for (const a of result.actions) assert.ok(!(a.frequency > 50 && a.ev < 0), `${a.id} ${a.frequency}% at ${a.ev}`);
  const top = Math.max(...result.actions.map((a) => a.ev));
  for (const a of result.actions) if (a.frequency > 0) assert.ok(top - a.ev <= indifferenceBand(spot.pot) + 1e-9, `${a.id} mixes at ${a.ev} vs ${top}`);
});

test('6: board and blocker words: a four-flush is not monotone, the nut flush removes nothing that beats it, J-10 does beat 10-high', () => {
  assert.match(boardWords(['Kh', 'Qh', '7h', '2c', '3h'], 'river'), /^a four-flush /);
  assert.match(boardWords(['Kh', 'Qh', '7h', '2c'], 'turn'), /^a three-flush /);
  assert.match(boardWords(['Kh', 'Qh', '7h'], 'flop'), /^a monotone /);
  const board = ['Kh', 'Qh', '7h', '2c', '3h'];
  const opp = rangeCombos('balanced', 'BTN', {}, 6, board);
  const nuts = blockerEffect(['Ah', '9d'], board, opp);
  assert.equal(nuts.beats.share, 0);
  assert.deepEqual(nuts.beats.hands, []);
  // 9-8-7-6-2: K-10 makes the 10-high straight and J-10 the jack-high one above it.
  const straight = blockerEffect(['Ts', 'Kd'], ['9c', '8d', '7s', '6h', '2c'], rangeCombos('balanced', 'BTN', {}, 6, ['9c', '8d', '7s', '6h', '2c']));
  assert.ok(straight.beats.hands.some((h) => /^JT/.test(h)), straight.beats.hands.join(','));
  // A draw that checks is not called "little equity".
  const draw = updateSpot(defaultSpot(), { street: 'flop', heroPosition: 'BB', opponentPosition: 'BTN', heroCards: ['7c', '2d'],
    board: ['9h', '8c', '6h'], pot: 5.5, toCall: 0, effectiveStack: 97.5 });
  const drawResult = calculateStrategy(draw);
  if (lead(drawResult).id === 'check') assert.doesNotMatch(plain(decisionInsight({ spot: draw, result: drawResult })), /little equity/);
});
