import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateStrategy, exactBenchmark } from '../src/strategy.js';
import { createGtopenPreflopProvider, GTOPEN_PACKS } from '../src/gtopen-preflop.js';
import { callersOf, dealFiftyFifty, explainFiftyFifty, familyEv, gradeFiftyFifty, lineSpot, pairKey, FIFTY_CLEAR, MULTIWAY_LINES } from '../src/fifty-fifty.js';
import { buildSpotFromGraphNode } from '../src/knowledge-graph.js';
import { renderFifty } from '../src/fifty-ui.js';
import { handClass } from '../src/coach-lessons.js';

const pack = (stack) => JSON.parse(readFileSync(new URL(`../${GTOPEN_PACKS.find((p) => p.stack === stack).url.slice(2)}`, import.meta.url)));
const provider = createGtopenPreflopProvider([pack(100), pack(40), pack(200)]);
const cache = new Map();
const solve = (spot) => {
  const key = JSON.stringify(spot);
  if (!cache.has(key)) cache.set(key, calculateStrategy(spot, provider));
  return cache.get(key);
};
let seed = 7;
const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

test('every 50/50 pair is two solver-backed spots one detail apart with clear plays, same or different', () => {
  const seen = [];
  const kinds = { same: 0, different: 0 };
  for (const [stackDepth, same] of [[100, true], [100, false], [100, true], [100, false], [40, true], [40, false]]) {
    const deal = dealFiftyFifty({ solve, random, stackDepth, avoid: seen, same });
    assert.ok(deal, `a ${same ? 'same' : 'different'} pair at ${stackDepth} BB`);
    seen.push(deal.key);
    const [a, b] = deal.tables;
    assert.equal(deal.same, same);
    assert.equal(a.family === b.family, same);
    kinds[same ? 'same' : 'different'] += 1;
    assert.equal(new Set(deal.plays).size, 2, 'two plays to choose from');
    for (const t of deal.tables) {
      assert.ok(deal.plays.includes(t.family), 'the right play is offered');
      assert.ok(t.result.exact, 'solver-backed');
      assert.ok(t.rate >= FIFTY_CLEAR, `${t.family} ${t.rate}`);
      if (deal.change.kind !== 'stack') assert.equal(t.spot.stackDepth, stackDepth);
      assert.ok(deal.labels[t.family]);
    }
    const callers = (s) => callersOf(s).join();
    const differences = [a.spot.stackDepth !== b.spot.stackDepth, (a.spot.players ?? 6) !== (b.spot.players ?? 6), a.spot.heroPosition !== b.spot.heroPosition, a.spot.opponentPosition !== b.spot.opponentPosition, callers(a.spot) !== callers(b.spot), handClass(a.spot.heroCards) !== handClass(b.spot.heroCards)];
    assert.equal(differences.filter(Boolean).length, 1, 'one detail differs');
    // A small blind that calls instead of folding adds its live half blind to the pot.
    if (deal.change.kind !== 'callers' && !deal.change.seats?.includes('SB')) assert.equal(a.spot.pot, b.spot.pot);
    assert.equal(a.spot.toCall, b.spot.toCall);
  }
  assert.deepEqual(kinds, { same: 3, different: 3 });
  assert.equal(new Set(seen).size, seen.length, 'no pair repeats');
});

test('about half of 50/50 pairs share the right play', () => {
  const deals = Array.from({ length: 24 }, () => dealFiftyFifty({ solve, random, stackDepth: 100 })).filter(Boolean);
  assert.ok(deals.length >= 22);
  const same = deals.filter((d) => d.same).length;
  assert.ok(same >= 6 && same <= deals.length - 6, `${same} of ${deals.length}`);
  for (const d of deals) assert.equal(d.tables[0].family === d.tables[1].family, d.same);
});

test('a 50/50 pick is graded for both tables at once', () => {
  const deal = dealFiftyFifty({ solve, random, stackDepth: 100 });
  const truth = deal.tables.map((t) => t.family);
  assert.deepEqual(gradeFiftyFifty(deal, truth), { right: [true, true], correct: true });
  const wrong = (fam) => deal.plays.find((p) => p !== fam);
  assert.deepEqual(gradeFiftyFifty(deal, truth.map(wrong)), { right: [false, false], correct: false });
  assert.deepEqual(gradeFiftyFifty(deal, [truth[0], wrong(truth[1])]), { right: [true, false], correct: false });
  assert.equal(pairKey(deal.tables[0].spot, deal.tables[1].spot), pairKey(deal.tables[1].spot, deal.tables[0].spot));
});

test('the 50/50 tab shows two tables with both plays under each, then the answer', () => {
  const deal = dealFiftyFifty({ solve, random, stackDepth: 100 });
  const before = renderFifty({ deal, picks: null, score: { right: 0, played: 0 } });
  assert.equal((before.match(/class="ff-table"/g) ?? []).length, 2);
  assert.equal((before.match(/data-fifty-pick=/g) ?? []).length, 4);
  assert.doesNotMatch(before, / is-answer|ff-next/);
  const half = renderFifty({ deal, picks: [deal.tables[0].family, null] });
  assert.equal((half.match(/ is-picked/g) ?? []).length, 1, 'one table picked, nothing revealed');
  assert.doesNotMatch(half, / is-answer(?!ed)|ff-next/);
  const after = renderFifty({ deal, picks: deal.tables.map((t) => t.family), score: { right: 1, played: 1, streak: 1 } });
  assert.equal((after.match(/ is-answer(?!ed)/g) ?? []).length, 2);
  assert.match(after, /data-command="fifty-next"/);
  assert.match(renderFifty({ deal: null, loading: true }), /ff-spinner/);
});

test('the 50/50 explanation names what decides the pair and uses the solver\'s own numbers', () => {
  for (const same of [true, false, true, false, false]) {
    const deal = dealFiftyFifty({ solve, random, stackDepth: 100, same });
    const why = explainFiftyFifty(deal);
    assert.match(why.headline, same ? /^Same play at both\./ : / flips it/);
    assert.ok(why.why.length > 40 && why.why.length < 320, why.why);
    assert.doesNotMatch(why.headline + why.why, /undefined|NaN|null/);
    why.tables.forEach((t, i) => {
      const table = deal.tables[i];
      assert.equal(t.play, deal.labels[table.family]);
      assert.equal(t.rate, Math.round(table.rate));
      const ev = familyEv(table.result, table.family);
      assert.equal(t.ev, `${ev > 0 ? '+' : ev < 0 ? '−' : ''}${Math.abs(ev).toFixed(2)}`);
    });
    const html = renderFifty({ deal, picks: deal.tables.map((t) => t.family), why: true, explain: why });
    assert.match(html, /class="ff-why-body"/);
    assert.match(html, /data-command="fifty-next"/);
    assert.match(html, /aria-expanded="true"/);
  }
});

test('the round pop-up offers Next and Why, and steps aside to show the tables', () => {
  const deal = dealFiftyFifty({ solve, random, stackDepth: 100 });
  const picks = deal.tables.map((t) => t.family);
  const pop = renderFifty({ deal, picks });
  assert.match(pop, /ff-next-big/);
  assert.match(pop, /data-command="fifty-why"/);
  assert.doesNotMatch(pop, /class="ff-why-body"/);
  const peek = renderFifty({ deal, picks, peek: true });
  assert.match(peek, /class="ff-peek"/);
  assert.doesNotMatch(peek, /ff-pop-card/);
});

test('ranked pairs agree on frequency and EV across every shipped stack and pay the correct raise-to price', () => {
  const lookup = createGtopenPreflopProvider([pack(40), pack(100), pack(200)]);
  let state = 627;
  const rng = () => ((state = state * 16807 % 2147483647) / 2147483647);
  const solve = (spot) => exactBenchmark(spot, lookup);
  for (const stackDepth of [40, 100, 200]) {
    const seen = [];
    const templates = new Set();
    let same = 0;
    for (let i = 0; i < 120; i++) {
      const deal = dealFiftyFifty({ solve, random: rng, stackDepth, avoid: seen.slice(-60) });
      assert.ok(deal, `Deal ${i} at ${stackDepth} BB`);
      assert.ok(!seen.slice(-60).includes(deal.key));
      seen.push(deal.key);
      templates.add(deal.nodeId);
      if (deal.same) same++;
      const lesson = explainFiftyFifty(deal);
      assert.doesNotMatch(lesson.headline + lesson.why + lesson.takeaway, /NaN|undefined|null|dominated more often/);
      if (deal.change.kind === 'opener-seat') { assert.match(lesson.takeaway, /opens (about|nearly|more)/); assert.doesNotMatch(lesson.lead + lesson.takeaway, /%/); assert.match(lesson.history, /\d+% of hands/); }
      for (const t of deal.tables) {
        assert.equal(t.result.solverMeta.gradeWarning, null);
        const ev = familyEv(t.result, t.family);
        for (const a of t.result.actions) {
          if (a.id !== t.family) assert.ok(ev - a.ev >= 0.05);
          if (a.id === 'raise' && deal.labels.raise) {
            const sunk = t.spot.stackDepth - t.spot.effectiveStack;
            assert.equal(deal.labels.raise, `Raise to ${a.size + sunk}`);
          }
        }
        if (deal.nodeId === 'pf-4bet-oop') {
          assert.ok(t.result.solverMeta.priorOpen >= 10);
          assert.equal(t.spot.pot, 11.5);
          assert.equal(t.spot.toCall, 5);
        }
      }
    }
    assert.ok(same >= 40 && same <= 80, `${same}/120 shared answers`);
    // Multiway lines are solved at 100 BB only.
    assert.equal(templates.size, stackDepth === 100 ? 5 : 4);
  }
});

test('the lesson compares relative EV, even when both actions earn more at the same table', () => {
  const deal = dealFiftyFifty({ solve, random, same: false });
  deal.plays = ['raise', 'call'];
  deal.labels = { raise: 'Raise', call: 'Call' };
  deal.tables = deal.tables.map((t, i) => ({
    ...t, family: i ? 'call' : 'raise',
    result: { actions: [{ id: 'raise', ev: i ? 3 : 2 }, { id: 'call', ev: i ? 4 : 1 }] },
  }));
  assert.match(explainFiftyFifty(deal).headline, /Raise gains 2.00 BB relative to call/);
  const picks = ['raise', 'call'];
  const html = renderFifty({ deal, picks, score: { best: 2, streak: 2 }, newBest: true });
  assert.match(html, /New best/);
  assert.match(html, /ff-why-tables/);
  assert.match(html, /data-board-tab="fifty"/);
  assert.doesNotMatch(renderFifty({ deal, picks: ['raise', null] }), /ff-why-tables|ff-why-text|Different plays/);
});

test('a focused practice set stays on the lesson and can deal either answer pattern', () => {
  for (const nodeId of ['pf-bb-defend', 'pf-rfi', 'pf-3bet-ip', 'pf-4bet-oop', 'pf-3way-coldcall']) {
    for (const same of [true, false]) {
      const deal = dealFiftyFifty({ nodeId, same, random, solve: (spot) => exactBenchmark(spot, provider) });
      assert.equal(deal?.nodeId, nodeId);
      assert.equal(deal.same, same);
      const html = renderFifty({ deal, goal: 3, topic: 'Lesson', score: { right: 1, played: 3 }, picks: deal.tables.map((t) => t.family) });
      assert.match(html, /Set complete · 1\/3 perfect pairs/);
      assert.doesNotMatch(html, /data-command="open-boards"/);
    }
  }
});

test('the two plays always sit in the same order, passive on the left', async () => {
  const { orderPlays } = await import('../src/fifty-fifty.js');
  assert.deepEqual(orderPlays(['bet', 'check']), ['check', 'bet']);
  assert.deepEqual(orderPlays(['raise', 'fold']), ['fold', 'raise']);
  assert.deepEqual(orderPlays(['call', 'raise']), ['call', 'raise']);
});

test('every multiway line is solver-backed, with the squeeze sized like a 3-bet', () => {
  const base = buildSpotFromGraphNode('pf-3way-coldcall', 100);
  assert.equal(MULTIWAY_LINES.length, 35);
  for (const [hero, opener, callers] of MULTIWAY_LINES) {
    const spot = lineSpot(base, hero, opener, callers);
    const result = solve(spot);
    assert.ok(result.exact, `${hero} vs ${opener} + ${callers}`);
    assert.deepEqual(result.solverMeta.callers, callers);
    const raise = result.actions.find((a) => a.id === 'raise');
    const inPosition = !['SB', 'BB'].includes(hero);
    assert.equal(raise.size + spot.heroCommitted, 2.5 * (inPosition ? 3 : 4), `${hero} squeeze size`);
  }
  // A heads-up spot never borrows a multiway answer, and the reverse.
  const headsUp = lineSpot(base, 'BB', 'CO', []);
  assert.deepEqual(solve(headsUp).solverMeta.callers, []);
  assert.equal(lineSpot(base, 'BB', 'CO', ['UTG']), null, 'a caller acts after the opener');
});

test('multiway 50/50 pairs change one seat, a caller, or the hand, and say so', () => {
  const kinds = new Set();
  for (let i = 0; i < 16; i++) {
    const deal = dealFiftyFifty({ solve, random, nodeId: 'pf-3way-coldcall', same: i % 2 === 0 });
    assert.ok(deal, `multiway deal ${i}`);
    kinds.add(deal.change.kind);
    assert.ok(deal.tables.some((t) => t.spot.playersInPot >= 3));
    const lesson = explainFiftyFifty(deal);
    assert.doesNotMatch(lesson.headline + lesson.why + lesson.takeaway, /NaN|undefined|null/);
    if (deal.change.kind === 'callers') assert.match(lesson.takeaway, /makes the pot/);
    const html = renderFifty({ deal, picks: null });
    assert.match(html, / called · /);
  }
  assert.ok(kinds.has('callers'), [...kinds].join());
});

test('a 50/50 pair can change only the stack depth, and says so', () => {
  const deals = Array.from({ length: 40 }, () => dealFiftyFifty({ solve, random, stackDepth: 100 })).filter(Boolean);
  const stack = deals.filter((d) => d.change.kind === 'stack');
  assert.ok(stack.length >= 1, `${stack.length} of ${deals.length}`);
  for (const d of stack) {
    const [a, b] = d.tables.map((t) => t.spot);
    assert.notEqual(a.stackDepth, b.stackDepth);
    assert.equal(a.heroPosition, b.heroPosition);
    assert.equal(handClass(a.heroCards), handClass(b.heroCards));
    const lesson = explainFiftyFifty(d);
    assert.match(lesson.takeaway, /BB/);
    assert.match(renderFifty({ deal: d }), /BB deep/);
  }
});

test('50/50 explanations say what the line leaves the opponent, not the line itself', () => {
  const deals = Array.from({ length: 12 }, () => dealFiftyFifty({ solve, random, stackDepth: 100 })).filter(Boolean);
  for (const d of deals) {
    const { history } = explainFiftyFifty(d);
    if (history) assert.match(history, /opens \d+% of hands/, history);
    assert.doesNotMatch(String(history), /folds to you|opened to|undefined|NaN/);
  }
});

test('seats still to act stay lit; only seats that already folded are dimmed', () => {
  for (const nodeId of ['pf-rfi', 'pf-bb-defend', 'pf-3bet-ip']) {
    const deal = dealFiftyFifty({ solve, random, nodeId });
    if (!deal) continue;
    const html = renderFifty({ deal, picks: null });
    const seats = [...html.split('<section class="ff-side')[1].matchAll(/<div class="ff-seat ([^"]*)"[\s\S]*?<span class="ff-plate">([^<]+)<\/span>/g)]
      .map(([, cls, pos]) => ({ pos, role: cls.trim().split(/\s+/)[0] }));
    const spot = deal.tables[0].spot;
    const order = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'].slice(6 - (spot.players ?? 6));
    const hero = order.indexOf(spot.heroPosition);
    for (const { pos, role } of seats) {
      if (role === 'is-hero' || role === 'is-villain') continue;
      const i = order.indexOf(pos);
      if (spot.spotType === 'rfi') assert.equal(role, i > hero ? 'is-waiting' : 'is-folded', `${nodeId} ${pos}`);
      else if (i > Math.max(hero, order.indexOf(spot.opponentPosition))) assert.equal(role, 'is-waiting', `${nodeId} ${pos}`);
    }
    if (spot.spotType === 'rfi') assert.ok(!seats.some((s) => s.role === 'is-villain'), 'no one is in the hand yet');
  }
});
