import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFlopPackProvider, FLOP_PACK_URL } from '../src/flop-packs.js';
import { buildFiftyLibrary, linkedFullHand } from '../src/fifty-postflop.js';
import { replayPair } from '../src/pair-challenge.js';
import { advance, applyHeroAction, heroSeat, heroToAct, toSpot } from '../src/simulation.js';
import { puzzles } from '../scripts/study/content.mjs';
import { solveWith, wasmRunner } from '../src/real-solver.js';

const puzzle = puzzles.find(p => p.slug === 'puzzles/monotone-flop');
const params = new URLSearchParams(puzzle.fullHand);

test('the published Full Hand link starts exactly at the 65cc decision and matches its 50/50 solve', async () => {
  assert.equal(params.get('room'), 'hand');
  const hand = linkedFullHand(params.get('spot'));
  assert.equal(hand.players, 6);
  assert.equal(hand.stackDepth, 100);
  assert.equal(hand.heroPosition, 'BTN');
  assert.deepEqual(heroSeat(hand).cards, ['6c', '5c']);
  assert.deepEqual(hand.board, ['Js', '8s', '3s']);
  assert.equal(heroToAct(hand), true);
  assert.equal(toSpot(hand).pot, 5.5);
  assert.equal(toSpot(hand).effectiveStack, 97.5);
  assert.equal(toSpot(hand).toCall, 0);
  assert.equal(new Set([...hand.board, ...hand.deck, ...hand.seats.flatMap(s => s.cards)]).size, 52);
  const pack = JSON.parse(readFileSync(new URL('../' + FLOP_PACK_URL, import.meta.url)));
  const pair = await replayPair(new URLSearchParams(puzzle.route).get('pair'), {
    loadGroups: () => buildFiftyLibrary(pack),
  });
  const table = pair.tables.find(t => t.spot.heroCards.join('') === '6c5c');
  assert.deepEqual(hand.log, table.spot.handLog);
  assert.deepEqual(createFlopPackProvider(pack)(hand.linkedSpot).actions, table.result.actions);
});

test('linked hands play on past the flop without mutating the opening history', () => {
  const hand = linkedFullHand('65cc');
  const opening = structuredClone(hand.log);
  applyHeroAction(hand, { id: 'check' });
  advance(hand);
  assert.equal(hand.street, 'turn');
  assert.equal(heroToAct(hand), true);
  assert.deepEqual(hand.linkedSpot.handLog, opening);
  assert.equal(linkedFullHand('untrusted'), null);
  assert.equal(linkedFullHand(null), null);
});

test('the linked A♠8♣ hand recreates the full BB vs CO river history and solves the actual price', async () => {
  const river = puzzles.find(p => p.slug === 'puzzles/second-pair');
  assert.equal(river.fullHand, '?room=hand&spot=as8c');
  const hand = linkedFullHand(new URLSearchParams(river.fullHand).get('spot'));
  assert.equal(hand.players, 6);
  assert.equal(hand.stackDepth, 100);
  assert.equal(hand.heroPosition, 'BB');
  assert.deepEqual(heroSeat(hand).cards, ['As', '8c']);
  assert.deepEqual(hand.board, ['Ks', '8h', '4c', '6d', '2s']);
  assert.equal(heroToAct(hand), true);
  assert.equal(new Set([...hand.board, ...hand.deck, ...hand.seats.flatMap(s => s.cards)]).size, 52);
  assert.deepEqual(hand.log.map(e => e.type === 'deal' ? [e.street, e.pot] : [e.position, e.type, e.amount]), [
    ['UTG', 'fold', 0], ['HJ', 'fold', 0], ['CO', 'raise', 3], ['BTN', 'fold', 0], ['SB', 'fold', 0], ['BB', 'call', 2],
    ['flop', 6.5], ['BB', 'check', 0], ['CO', 'bet', 2.15], ['BB', 'call', 2.15],
    ['turn', 10.8], ['BB', 'check', 0], ['CO', 'check', 0],
    ['river', 10.8], ['BB', 'check', 0], ['CO', 'bet', 7.15],
  ]);
  for (const spot of [toSpot(hand), hand.linkedSpot]) {
    assert.equal(spot.street, 'river');
    assert.equal(spot.opponentPosition, 'CO');
    assert.equal(spot.pot, 17.95);
    assert.equal(spot.effectiveStack, 94.85);
    assert.equal(spot.toCall, 7.15);
  }
  const wasm = readFileSync(new URL('../solver/rangelab_solver.wasm', import.meta.url));
  const run = wasmRunner((await WebAssembly.instantiate(wasm, {})).instance);
  const result = solveWith(run, hand.linkedSpot, { curve: true });
  assert.equal(result.solverMeta.converged, true);
  assert.deepEqual(result.actions.map(a => a.id), ['fold', 'call', 'raise', 'all-in']);
  assert.equal(result.actions.find(a => a.id === 'call').size, 7.15);
  assert.equal(result.actions.find(a => a.id === 'all-in').size, 94.85);
  const call = result.actions.find(a => a.id === 'call');
  applyHeroAction(hand, call);
  advance(hand);
  assert.equal(hand.complete, true);
  assert.equal(linkedFullHand('__proto__'), null);
});
