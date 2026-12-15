// Pre-solved flops (src/solved-flops.js): opponents, ranges and the hero's grade on solved flops.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { advance, applyHeroAction, heroToAct, newHand, toSpot, villainActionMix } from '../src/simulation.js';
import { lineRange } from '../src/range-recap.js';
import { legalActions } from '../src/game.js';
import { matchesSolverActions } from '../src/solver-routing.js';
import { configureSolvedFlops, solvedFlopMix, solvedFlopRecord, solvedFlopsFor, solvedFlopsLoaded } from '../src/solved-flops.js';

const dir = new URL('../data/solved-flops/', import.meta.url);
const readData = async (path) => JSON.parse(readFileSync(new URL(path, dir)));
const index = JSON.parse(readFileSync(new URL('index.json', dir)));

test('the pack lists every BTN vs BB flop and 200 flops for each other spot', () => {
  assert.equal(index.spots.BTN_BB.boards.length, 1755);
  for (const id of ['CO_BB', 'SB_BB', 'BTN_BB_3B']) assert.equal(index.spots[id].boards.length, 200);
  const { flops } = JSON.parse(readFileSync(new URL('flops/953.json', dir)));
  assert.ok(flops.some((f) => f.spot === 'BTN_BB' && f.b === '9s5s3h'));
  assert.ok(flops.every((f) => [...'953'].every((r) => f.b.includes(r))));
});

/** Plays seeded 6-max hands with solved flops loaded; the hero calls preflop, then mixes plays. */
async function playSolved(seeds, heroes = ['BB', 'BTN', 'SB', 'CO']) {
  const hands = [];
  for (const seed of seeds) {
    const hand = newHand({ players: 6, seed, heroPosition: heroes[seed % heroes.length] });
    await solvedFlopsFor(hand);
    advance(hand);
    let guard = 0;
    while (!hand.complete && guard++ < 30) {
      if (!heroToAct(hand)) { advance(hand); continue; }
      const spot = toSpot(hand);
      const legal = legalActions(spot);
      const r = hand.rng();
      let action;
      // Preflop: open when first in (the solved spots start from an open), otherwise call.
      const firstIn = !hand.log.some((e) => e.type === 'raise');
      if (hand.street === 'preflop') action = (firstIn && legal.find((a) => a.id === 'raise')) || legal.find((a) => a.id === 'call') || legal.find((a) => a.id === 'check');
      else if (spot.toCall > 0) action = legal.find((a) => a.id === (r < 0.7 ? 'call' : 'fold'));
      else if (r < 0.25) action = { id: 'bet-small', size: Math.round(spot.pot * 50) / 100 }; // a 50% bet: between the solve's sizes
      else action = legal.find((a) => a.id === (r < 0.6 ? 'check' : r < 0.8 ? 'bet-small' : 'bet-large'));
      applyHeroAction(hand, action ?? legal[0]);
      advance(hand);
    }
    hands.push(hand);
  }
  return hands;
}

test('balanced opponents play solved flops from the solve, and their range always holds their cards', async () => {
  configureSolvedFlops({ load: readData });
  const hands = await playSolved(Array.from({ length: 600 }, (_, i) => i + 1));
  let solved = 0;
  let checked = 0;
  for (const hand of hands) {
    const hero = hand.seats.find((s) => s.isHero);
    for (const d of hand.decisions ?? []) if (d.solvedFlop) solved += 1;
    for (const seat of hand.seats.filter((s) => !s.isHero && !s.folded)) {
      if (!(hand.decisions ?? []).some((d) => d.position === seat.position && d.solvedFlop)) continue;
      const range = lineRange(hand, seat.position, { dead: [...hero.cards, ...hand.board] });
      const own = range.find((x) => x.cards.every((c) => seat.cards.includes(c)));
      assert.ok(own?.weight > 0, `hand ${hand.id}: ${seat.position}'s real cards are in its solved-flop range`);
      checked += 1;
    }
  }
  assert.ok(solved >= 20, `opponents played ${solved} solved flop decisions`);
  assert.ok(checked >= 10);
});

test('a solved mix is a probability mix with the app\'s bet sizes', async () => {
  configureSolvedFlops({ load: readData });
  const [hand] = await playUntilSolvedOpponent();
  const d = hand.decisions.find((x) => x.solvedFlop);
  const seat = hand.seats.find((s) => s.position === d.position);
  const mix = solvedFlopMix(d.solvedFlop, seat.cards, { pot: d.pot, currentBet: d.currentBet, stackTotal: d.stack + d.committed });
  assert.ok(mix.length >= 1);
  assert.ok(Math.abs(mix.reduce((s, a) => s + a.weight, 0) - 1) < 1e-9);
  for (const a of mix.filter((x) => x.type === 'raise' && d.currentBet === 0)) {
    assert.ok([0.33, 0.75].some((f) => Math.abs(a.to - d.pot * f) < 0.011), `bet ${a.to} into ${d.pot}`);
  }
});

async function playUntilSolvedOpponent() {
  for (let seed = 1; seed < 400; seed += 1) {
    const [hand] = await playSolved([seed]);
    if ((hand.decisions ?? []).some((d) => d.solvedFlop && !d.solvedFlop.forcedCheck)) return [hand];
  }
  throw new Error('no solved opponent decision');
}

test('the hero\'s flop decision gets a solver record that the router accepts', async () => {
  configureSolvedFlops({ load: readData });
  let records = 0;
  for (let seed = 1; seed < 800 && records < 5; seed += 1) {
    const hand = newHand({ players: 6, seed, heroPosition: seed % 2 ? 'BTN' : 'BB' });
    await solvedFlopsFor(hand);
    advance(hand);
    let guard = 0;
    while (!hand.complete && guard++ < 20) {
      if (!heroToAct(hand)) { advance(hand); continue; }
      const spot = toSpot(hand);
      const legal = legalActions(spot);
      const record = solvedFlopRecord(spot, legal);
      if (record) {
        records += 1;
        assert.ok(matchesSolverActions(record, legal));
        assert.equal(record.solverMeta.street, 'flop');
        assert.ok(record.solverMeta.exploitabilityPct > 0);
        const base = record.actions.find((a) => a.id === (spot.toCall > 0 ? 'fold' : 'check'));
        assert.equal(base.ev, 0, 'EVs are relative to checking or folding');
      }
      const action = legal.find((a) => a.id === (hand.street === 'preflop' ? 'call' : 'check')) ?? legal.find((a) => a.id === 'call') ?? legal[0];
      applyHeroAction(hand, action);
      advance(hand);
    }
  }
  assert.ok(records >= 5, `${records} solved hero decisions`);
});

test('without the flop file, or off the solved tree, the app\'s own model decides', async () => {
  configureSolvedFlops({ load: null });
  const [hand] = await playSolved([5]);
  assert.ok((hand.decisions ?? []).every((d) => !d.solvedFlop));

  // A replay of a decision recorded before solved flops existed (no solvedFlop field) uses the model.
  configureSolvedFlops({ load: readData });
  const [solvedHand] = await playUntilSolvedOpponent();
  const d = solvedHand.decisions.find((x) => x.solvedFlop && !x.solvedFlop.forcedCheck);
  const seat = solvedHand.seats.find((s) => s.position === d.position);
  const table = { ...d, seats: [], solvedFlop: null };
  const model = villainActionMix(table, { ...seat, committed: d.committed, stack: d.stack });
  const solved = villainActionMix({ ...table, solvedFlop: d.solvedFlop }, { ...seat, committed: d.committed, stack: d.stack });
  assert.notDeepEqual(model, solved);

  // An overbet leaves the tree: the decision after it is not solved.
  const big = newHand({ players: 6, seed: 11, heroPosition: 'BTN' });
  await solvedFlopsFor(big);
  advance(big);
  let guard = 0;
  while (!big.complete && big.street === 'preflop' && guard++ < 10) {
    if (!heroToAct(big)) { advance(big); continue; }
    applyHeroAction(big, legalActions(toSpot(big)).find((a) => a.id === 'call' || a.id === 'check') ?? { id: 'fold' });
    advance(big);
  }
  if (!big.complete && heroToAct(big) && big.street === 'flop' && toSpot(big).toCall === 0) {
    applyHeroAction(big, { id: 'bet-large', size: toSpot(big).pot * 2 });
    advance(big);
    const after = (big.decisions ?? []).filter((x) => x.street === 'flop' && x.logIndex > 0).at(-1);
    if (after) assert.equal(after.solvedFlop, null);
  }
});

test('a postflop deal knows when its solved flop is still loading', async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  configureSolvedFlops({ load: async (path) => { if (path !== 'index.json') await gate; return readData(path); } });
  for (let seed = 1; seed < 300; seed += 1) {
    const hand = newHand({ players: 6, seed, heroPosition: 'BB' });
    advance(hand);
    if (!heroToAct(hand) || hand.street !== 'preflop') continue;
    const opener = hand.log.find((e) => e.type === 'raise');
    if (opener?.position !== 'BTN' || hand.seats.filter((s) => !s.folded).length !== 2) continue;
    const loading = solvedFlopsFor(hand);
    applyHeroAction(hand, { id: 'call' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(solvedFlopsLoaded(hand), false);
    release();
    await loading;
    assert.equal(solvedFlopsLoaded(hand), true);
    return;
  }
  throw new Error('no BTN vs BB deal found');
});
