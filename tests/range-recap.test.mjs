// After-hand opponent range recap. Owned by Claude.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newHand, advance, applyHeroAction, heroToAct, toSpot } from '../src/simulation.js';
import { classWeights, handRecap, lineRange, equityVsRange } from '../src/range-recap.js';

// Plays a hand where the hero just calls or checks every decision, so it reaches showdown often.
function playPassive(seed) {
  const hand = newHand({ players: 6, seed, heroPosition: 'BB' });
  advance(hand);
  let guard = 0;
  while (!hand.complete && guard++ < 20) {
    if (!heroToAct(hand)) { advance(hand); continue; }
    const spot = toSpot(hand);
    applyHeroAction(hand, { id: spot.toCall > 0 ? 'call' : 'check' });
    advance(hand);
  }
  return hand;
}

test('opponent decisions are recorded with the action they took', () => {
  const hand = playPassive(3);
  assert.ok(hand.decisions.length > 0);
  for (const d of hand.decisions) {
    assert.ok(['fold', 'check', 'call', 'raise'].includes(d.kind));
    const entry = hand.log.slice(d.logIndex).find((e) => e.position === d.position);
    assert.ok(entry, 'each decision points at its log entry');
  }
});

test('the line range always contains the cards the opponent really held', () => {
  let checked = 0;
  for (let seed = 1; seed <= 40 && checked < 8; seed += 1) {
    const hand = playPassive(seed);
    const hero = hand.seats.find((s) => s.isHero);
    for (const seat of hand.seats.filter((s) => !s.isHero && !s.folded)) {
      const range = lineRange(hand, seat.position, { dead: [...hero.cards, ...hand.board] });
      const own = range.find((x) => x.cards.every((c) => seat.cards.includes(c)));
      assert.ok(own && own.weight > 0, `seed ${seed}: ${seat.position}'s real hand is in its range`);
      assert.ok(range.length < 1326, 'the line narrows the range');
      checked += 1;
    }
  }
  assert.ok(checked >= 4, 'enough hands reached later streets');
});

test('recap reports the line, the range and the hero decision equity', () => {
  let found = null;
  for (let seed = 1; seed <= 60 && !found; seed += 1) {
    const hand = playPassive(seed);
    if (hand.showdown) found = { hand, recap: handRecap(hand) };
  }
  assert.ok(found, 'some passive hand reaches showdown');
  const { recap } = found;
  assert.ok(recap.line.length >= 1);
  assert.ok(recap.combos > 0);
  assert.ok(recap.weights.size > 0);
  assert.ok(recap.actual?.cards.length === 2, 'the opponent showed down');
  assert.ok(recap.decision.equity >= 0 && recap.decision.equity <= 100);
});

test('equity against a range is sensible', () => {
  const board = ['2c', '7d', '9h', 'Js', '3s'];
  const nuts = equityVsRange(['Ah', 'Ad'], board, [{ cards: ['Kc', 'Qc'], weight: 1 }]);
  assert.equal(nuts, 1);
  const tie = equityVsRange(['Ah', 'Kd'], board, [{ cards: ['As', 'Kc'], weight: 1 }]);
  assert.equal(tie, 0.5);
  assert.equal(equityVsRange(['Ah', 'Kd'], board, [{ cards: ['Js', 'Kc'], weight: 1 }]), null);
});

test('the range uses the observed bet size', () => {
  const decision = {
    position: 'BB', profile: 'gto', street: 'flop', board: ['Qd', '7s', '2c'],
    players: 6, positions: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'], currentBet: 0, raises: 0,
    preflopAggressor: 'BB', limpers: 0, pot: 12, committed: 0, stack: 90, minRaise: 1, logIndex: 6, kind: 'raise',
  };
  const small = lineRange({ decisions: [{ ...decision, amount: 3.96 }] }, 'BB', { dead: decision.board });
  const large = lineRange({ decisions: [{ ...decision, amount: 9 }] }, 'BB', { dead: decision.board });
  assert.ok(small.some(({ cards }) => cards.includes('Ah') && cards.includes('Ad')));
  const share = (range, a, b) => range.find(({ cards }) => cards.includes(a) && cards.includes(b))?.weight ?? 0;
  // Sizes mix: an overpair bets big less often than small, a set bets big more often than small.
  assert.ok(share(large, 'Ah', 'Ad') < share(small, 'Ah', 'Ad'));
  assert.ok(share(large, '7h', '7d') > share(small, '7h', '7d'));
});

test('extending a range after removing new board cards matches rebuilding the whole line', () => {
  let hand;
  let position;
  for (let seed = 1; seed <= 20 && !position; seed += 1) {
    hand = playPassive(seed);
    position = hand.seats.find(({ isHero, position: seat }) => !isHero && hand.decisions.filter((d) => d.position === seat).length >= 2)?.position;
  }
  assert.ok(position);
  const [first, next] = hand.decisions.filter((d) => d.position === position);
  const hero = hand.seats.find((seat) => seat.isHero);
  const before = lineRange(hand, position, { dead: [...hero.cards, ...first.board], before: next.logIndex });
  const dead = [...hero.cards, ...hand.board];
  assert.deepEqual(lineRange(hand, position, { dead, prior: before, skip: 1 }), lineRange(hand, position, { dead }));
});

test('range tiles weight only live combinations of each hand class', () => {
  const weights = classWeights([{ cards: ['Ah', 'As'], weight: 1 }], ['Ac', 'Ad']);
  assert.equal(weights.get('AA'), 1);
});

test('narrowSpotRanges carries prior-street hero and opponent ranges into postflop spots', async () => {
  const { narrowSpotRanges } = await import('../src/range-recap.js');
  let target = null;
  for (let seed = 1; seed <= 40 && !target; seed += 1) {
    const hand = newHand({ players: 2, heroPosition: 'BB', seed });
    advance(hand);
    while (!hand.complete && hand.street === 'preflop') {
      if (!heroToAct(hand)) break;
      const spot = toSpot(hand);
      applyHeroAction(hand, { id: spot.toCall > 0 ? 'call' : 'check' });
      advance(hand);
    }
    if (!hand.complete && hand.street !== 'preflop' && heroToAct(hand)) {
      const spot = narrowSpotRanges(toSpot(hand), hand);
      if (spot.narrowedRanges) target = spot;
    }
  }
  assert.ok(target, 'found a postflop spot with narrowed prior-street ranges');
  assert.equal(target.narrowedRanges, true);
  assert.ok(Object.keys(target.opponentRangeWeights).length === 169 || Object.keys(target.heroRangeWeights).length === 169);
});

// ---------- range audit guards ----------
// A range the app shows must never rule out a hand the player could really hold this way.

test('across many lines and every profile, the shown range keeps the opponent’s real hand', async () => {
  const { createRng, PROFILES } = await import('../src/simulation.js');
  const names = Object.keys(PROFILES);
  let checked = 0;
  for (let seed = 1; seed <= 150; seed += 1) {
    const rng = createRng(seed * 31 + 5);
    const profiles = Object.fromEntries(['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'].map((p) => [p, names[Math.floor(rng() * names.length)]]));
    const hand = newHand({ players: 6, seed, profiles });
    advance(hand);
    for (let guard = 0; !hand.complete && guard < 30; guard += 1) {
      if (!heroToAct(hand)) { advance(hand); continue; }
      const hero = hand.seats.find((s) => s.isHero);
      const live = hand.seats.filter((s) => !s.isHero && !s.folded);
      if (live.length === 1 && hand.decisions.some((d) => d.position === live[0].position)) {
        const range = lineRange(hand, live[0].position, { dead: [...hero.cards, ...hand.board] });
        assert.ok(range.some((x) => x.cards.every((c) => live[0].cards.includes(c))), `seed ${seed}: ${live[0].cards.join('')} is in ${live[0].position}'s range`);
        checked += 1;
      }
      const spot = toSpot(hand);
      const u = rng();
      applyHeroAction(hand, spot.toCall > 0
        ? (u < 0.75 ? { id: 'call' } : u < 0.87 ? { id: 'raise', size: Math.max(spot.toCall * 3, 2) } : { id: 'fold' })
        : (u < 0.6 ? { id: 'check' } : { id: 'bet', size: Math.max(1, Math.round(spot.pot * (0.3 + u * 0.8) * 100) / 100) }));
      advance(hand);
    }
  }
  assert.ok(checked >= 150, `enough heads-up decisions (${checked})`);
});

test('the policy is an exact mix: weights add to 1 in every spot', async () => {
  const { villainActionMix } = await import('../src/simulation.js');
  for (let seed = 1; seed <= 30; seed += 1) {
    const hand = playPassive(seed);
    for (const d of hand.decisions) {
      const seat = { position: d.position, profile: d.profile, committed: d.committed, stack: d.stack, cards: ['Ah', 'Kd'].some((c) => d.board.includes(c)) ? ['2c', '2d'] : ['Ah', 'Kd'] };
      const mix = villainActionMix({ ...d, seats: [] }, seat);
      assert.ok(Math.abs(mix.reduce((n, a) => n + a.weight, 0) - 1) < 1e-9);
    }
  }
});

const cbetSpot = (extra = {}) => ({
  position: 'UTG', profile: 'gto', street: 'flop', board: ['Qd', '4s', '3c'],
  players: 6, positions: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'], currentBet: 0, raises: 0,
  preflopAggressor: 'UTG', limpers: 0, pot: 5.5, committed: 0, stack: 97.5, minRaise: 1, logIndex: 6, ...extra,
});

test('a big flop c-bet keeps top pair and overpairs, not only sets and bluffs', () => {
  const big = lineRange({ decisions: [{ ...cbetSpot(), kind: 'raise', amount: 4.13 }] }, 'UTG', { dead: ['Qd', '4s', '3c'] });
  const w = classWeights(big, ['Qd', '4s', '3c']);
  for (const cls of ['AQo', 'AQs', 'KK', 'AA', '44']) assert.ok(w.get(cls) > 0.1, `${cls} bets 75% sometimes`);
});

test('calling ranges hold the hands that really call: underpairs vs a small bet, second pair vs a big one', () => {
  const facing = (amount) => cbetSpot({ position: 'BB', preflopAggressor: 'UTG', currentBet: amount, pot: 5.5 + amount, kind: 'call', amount });
  const small = classWeights(lineRange({ decisions: [facing(1.82)] }, 'BB', { dead: ['Qd', '4s', '3c'] }), ['Qd', '4s', '3c']);
  const big = classWeights(lineRange({ decisions: [facing(4.13)] }, 'BB', { dead: ['Qd', '4s', '3c'] }), ['Qd', '4s', '3c']);
  assert.ok(small.get('99') > 0.3, 'an underpair calls a third-pot bet');
  assert.ok((big.get('A4s') ?? 0) > 0.1, 'second pair calls a 75% bet sometimes');
  assert.ok((big.get('AQo') ?? 0) > 0.9, 'top pair calls');
  assert.equal(big.get('76o') ?? 0, 0, 'no pair, no draw folds');
});

test('your own range survives any bet size you choose', async () => {
  const { perceivedRange } = await import('../src/pre-act-questions.js');
  for (const fraction of [0.5, 1]) {
    let found = 0;
    for (let seed = 1; seed <= 200 && found < 5; seed += 1) {
      const hand = newHand({ players: 6, seed, heroPosition: 'BTN' });
      advance(hand);
      for (let guard = 0; !hand.complete && guard < 20; guard += 1) {
        if (!heroToAct(hand)) { advance(hand); continue; }
        const spot = toSpot(hand);
        if (hand.board.length >= 3 && spot.toCall === 0) {
          applyHeroAction(hand, { id: 'bet', size: Math.round(spot.pot * fraction * 100) / 100 });
          const range = perceivedRange(hand) ?? [];
          assert.ok(range.reduce((n, x) => n + x.weight, 0) > 3, `seed ${seed}: a ${fraction * 100}% bet leaves a range`);
          found += 1;
          break;
        }
        applyHeroAction(hand, hand.street === 'preflop' && hand.raises === 0 ? { id: 'raise', size: 2.5 } : { id: spot.toCall > 0 ? 'call' : 'check' });
        advance(hand);
      }
    }
    assert.ok(found >= 5);
  }
});
