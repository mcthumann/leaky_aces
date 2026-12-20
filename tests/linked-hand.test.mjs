import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFlopPackProvider, FLOP_PACK_URL } from '../src/flop-packs.js';
import { buildFiftyLibrary, linkedFullHand } from '../src/fifty-postflop.js';
import { replayPair } from '../src/pair-challenge.js';
import { advance, applyHeroAction, heroSeat, heroToAct, toSpot } from '../src/simulation.js';
import { puzzles } from '../scripts/study/content.mjs';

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
