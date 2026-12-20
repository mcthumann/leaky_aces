// The hidden hand solver (src/hand-solver.js): card parsing, replaying an entered line, share
// links, the answer checks, and a brute-force run over the shipped solver data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { actionOptions, bruteForce, checkAnswer, decodeSetup, encodeSetup, foldToHero, opponentsPlay, parseCards, randomSetup, replayHand } from '../src/hand-solver.js';
import { calculateStrategy, createDatasetProvider } from '../src/strategy.js';
import { createGtopenPreflopProvider } from '../src/gtopen-preflop.js';
import { createFlopPackProvider } from '../src/flop-packs.js';
import { configureSolvedFlops, solvedFlopRecord, solvedFlopsFor } from '../src/solved-flops.js';

const json = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));

test('cards parse in the usual spellings and reject bad input', () => {
  assert.deepEqual(parseCards('Ah Kd'), ['Ah', 'Kd']);
  assert.deepEqual(parseCards('td9D'), ['Td', '9d']);
  assert.deepEqual(parseCards('A♥ 10♣'), ['Ah', 'Tc']);
  assert.deepEqual(parseCards(''), []);
  assert.throws(() => parseCards('Ax'));
  assert.throws(() => parseCards('Ah Ah'));
  assert.throws(() => parseCards('Ah Kd Qc', { max: 2 }));
});

test('an entered line replays to the hero decision with the given board', () => {
  let setup = { players: 6, heroPosition: 'BTN', heroCards: ['Ah', 'Kd'], board: ['Qs', '7h', '2c'], actions: [] };
  setup.actions = foldToHero(setup);
  assert.deepEqual(setup.actions, [['UTG', 'fold'], ['HJ', 'fold'], ['CO', 'fold']]);
  let r = replayHand(setup);
  assert.equal(r.error, null);
  assert.equal(r.decisions.length, 1);
  assert.equal(r.decisions[0].spot.spotType, 'rfi');
  setup = { ...setup, actions: [...setup.actions, ['BTN', 'raise', 2.5], ['SB', 'fold'], ['BB', 'call'], ['BB', 'check']] };
  r = replayHand(setup);
  assert.equal(r.error, null);
  assert.deepEqual(r.hand.board, ['Qs', '7h', '2c']);
  assert.equal(r.decisions.length, 2);
  const flop = r.decisions[1].spot;
  assert.equal(flop.street, 'flop');
  assert.equal(flop.pot, 5.5);
  assert.equal(flop.spotType, 'continuation-bet');
  assert.equal(r.decisions[0].action.label, 'Raise 2.5');
  assert.ok(actionOptions(r.hand).options.some((o) => o.type === 'check'));
});

test('an illegal line stops where it goes wrong', () => {
  const r = replayHand({ players: 6, heroPosition: 'BTN', heroCards: ['Ah', 'Kd'], actions: [['UTG', 'fold'], ['BTN', 'raise', 3]] });
  assert.match(r.error, /BTN is not next to act/);
  assert.equal(r.applied, 1);
  assert.match(replayHand({ heroCards: ['Ah', 'Kd'], board: ['Ah', '7h', '2c'] }).error, /twice/);
});

test('opponents play to the hero, and a share link round-trips', () => {
  const setup = { players: 6, heroPosition: 'BB', heroCards: ['9s', '8s'], board: [], actions: [] };
  const actions = opponentsPlay(setup);
  const r = replayHand({ ...setup, actions });
  assert.ok(r.hand.complete || r.hand.queue[0] === 'BB');
  const decoded = decodeSetup(encodeSetup({ ...setup, actions }));
  assert.deepEqual(decoded.actions, replayHand({ ...setup, actions }).setup.actions);
  assert.equal(decodeSetup('not a link'), null);
});

test('random hands replay exactly', () => {
  for (let seed = 1; seed <= 40; seed += 1) {
    const setup = randomSetup({ seed, players: 2 + (seed % 8) });
    const r = replayHand(setup);
    assert.equal(r.error, null, `seed ${seed}`);
    assert.equal(r.applied, setup.actions.length);
  }
});

test('the answer checks catch broken references', () => {
  const legal = [{ id: 'fold' }, { id: 'call' }, { id: 'raise' }];
  assert.deepEqual(checkAnswer([{ id: 'fold', frequency: 20, ev: 0 }, { id: 'call', frequency: 80, ev: 1 }, { id: 'raise', frequency: 0, ev: 0.5 }], { legal, toCall: 2, pot: 5 }).errors, []);
  const bad = checkAnswer([{ id: 'check', frequency: 50, ev: NaN }, { id: 'call', frequency: 40, ev: 1 }], { legal, toCall: 2 });
  assert.ok(bad.errors.some((e) => /add up/.test(e)));
  assert.ok(bad.errors.some((e) => /not a number/.test(e)));
  assert.ok(bad.errors.some((e) => /Check offered/.test(e)));
  assert.ok(checkAnswer([{ id: 'call', frequency: 90, ev: -2 }, { id: 'fold', frequency: 10, ev: 0 }], { legal, toCall: 2, pot: 5 }).warnings.some((w) => /worse/.test(w)));
});

test('brute force: random hands give no contract errors from any shipped source', async () => {
  configureSolvedFlops({ load: async (path) => json(`data/solved-flops/${path}`) });
  const sources = [
    { name: 'River reference', lookup: createDatasetProvider(json('data/solver-drills/river-100bb.json'), { verified: true }) },
    { name: 'GTOpen preflop', lookup: createGtopenPreflopProvider([json('data/solver-packs/gtopen-preflop-6max-100bb.json')]) },
    { name: 'Flop pack', lookup: createFlopPackProvider(json('data/solver-packs/flop-srp-6max-100bb.json')) },
    { name: 'Solved flops', lookup: (spot) => solvedFlopRecord(spot) },
  ];
  const report = await bruteForce({
    count: 120, seed: 1000, players: 6, sources,
    estimate: (spot) => calculateStrategy(spot, () => null).actions,
    prepareHand: (hand) => solvedFlopsFor(hand, 3000),
  });
  configureSolvedFlops({ load: null });
  assert.equal(report.hands, 120);
  assert.ok(report.decisions > 120);
  assert.ok(report.bySource['GTOpen preflop'] > 0);
  const errors = report.problems.filter((p) => p.level === 'error');
  assert.deepEqual(errors.map((p) => `${p.seed}:${p.index} ${p.source}: ${p.text}`), []);
});
