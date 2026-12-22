import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFiftyLibrary, dealPostflop, LATE_PACK_URL } from '../src/fifty-postflop.js';
import { FLOP_PACK_URL } from '../src/flop-packs.js';
import { clearRead, explainFiftyFifty, pairKey } from '../src/fifty-fifty.js';
import { renderFifty } from '../src/fifty-ui.js';
import { getGraphNode } from '../src/knowledge-graph.js';

const load = (url) => JSON.parse(readFileSync(new URL('../' + url, import.meta.url)));
const groups = [FLOP_PACK_URL, LATE_PACK_URL].flatMap((url) => buildFiftyLibrary(load(url)));
const random = () => 0.36;

for (const [street, length] of [['flop', 3], ['turn', 4], ['river', 5]]) {
  test(`50/50 ${street} changes just one card and supports both answer patterns`, () => {
    const avoid = [];
    for (const same of [true, false, true, false]) {
      const deal = dealPostflop(groups, { street, same, avoid, random });
      const [a, b] = deal.tables;
      assert.equal(a.family === b.family, same);
      assert.equal(new Set(deal.plays).size, 2);
      assert.equal(a.spot.heroCards[0], b.spot.heroCards[0]);
      assert.notEqual(a.spot.heroCards[1], b.spot.heroCards[1]);
      assert.deepEqual(a.spot.board, b.spot.board);
      assert.equal(a.spot.board.length, length);
      assert.equal(a.spot.pot, b.spot.pot);
      assert.equal(a.spot.toCall, b.spot.toCall);
      assert.equal(deal.key, pairKey(b.spot, a.spot));
      assert.ok(!avoid.includes(deal.key));
      avoid.push(deal.key);
      for (const t of deal.tables) {
        assert.equal(new Set([...t.spot.board, ...t.spot.heroCards]).size, length + 2);
        assert.equal(clearRead(t.result).family, t.family);
        assert.ok(deal.plays.includes(t.family));
        assert.ok(t.result.solverMeta.exploitabilityPct <= 0.25);
      }
      const html = renderFifty({ deal });
      assert.equal(html.match(/class="ff-board"/g)?.length, 2);
      assert.doesNotMatch(html, /ff-chip|is-answer/);
      const picks = deal.tables.map((t) => t.family);
      assert.match(renderFifty({ deal, picks, why: true }), /Postflop solver/);
      assert.doesNotMatch(JSON.stringify(explainFiftyFifty(deal)), /undefined|NaN/);
    }
  });
}

test('every advertised postflop drill has enough pairs for three consecutive matches or switches', () => {
  const topics = new Set(groups.map((g) => g.nodeId).filter(Boolean));
  assert.ok(topics.size >= 5);
  for (const nodeId of topics) for (const same of [true, false]) {
    const avoid = [];
    for (let i = 0; i < 3; i++) {
      const deal = dealPostflop(groups, { nodeId, street: getGraphNode(nodeId).street, same, random, avoid });
      assert.equal(deal.nodeId, nodeId);
      avoid.push(deal.key);
    }
  }
});

test('a changed solve tree or an excessive exploitability gap invalidates a postflop drill', () => {
  const pack = load(LATE_PACK_URL);
  for (const spot of pack.spots) spot.tree.pot = -1;
  assert.deepEqual(buildFiftyLibrary(pack), []);
  const loose = load(LATE_PACK_URL);
  for (const spot of loose.spots) for (const hand of Object.values(spot.hands)) hand.exploitabilityPct = 1;
  assert.deepEqual(buildFiftyLibrary(loose), []);
});

test('50/50 postflop tables show the hand that led to them, with the ranges that line leaves', async () => {
  const { fiftyBase } = await import('../src/fifty-postflop.js');
  const { pairHistory } = await import('../src/hand-line.js');
  for (const id of ['flop-dry-cbet', 'flop-wet-cbet', 'turn-overcard-barrel', 'river-bluff-catch', 'river-thin-value']) {
    const spot = fiftyBase(id);
    assert.ok(spot.handLog?.length, id);
    assert.doesNotMatch(pairHistory({ tables: [{ spot }, { spot }] }), /estimated/, id);
    if (spot.street !== 'flop') assert.ok(Object.keys(spot.opponentRangeCombos ?? {}).length > 20, id);
  }
});

test('50/50 turn and river deals come from many boards, not just one or two', () => {
  const boards = (street) => new Set(groups.filter((g) => g.street === street).map((g) => (g.tables ?? g.pairs[0])[0].spot.board.join('')));
  assert.ok(boards('turn').size >= 5, `turn boards: ${boards('turn').size}`);
  assert.ok(boards('river').size >= 5, `river boards: ${boards('river').size}`);
});

const who = (s, hero) => (hero === s.heroPosition ? 'You' : hero);
const FACTS = {
  cbet: (s) => `${who(s, 'CO')} bet flop · Turn checked`,
  delay: (s) => `Flop checked · ${who(s, 'CO')} bet turn`,
};
test('a history pair keeps the board, cards and price and changes only the line', () => {
  const history = groups.filter((g) => g.pairs);
  assert.ok(history.length >= 1, 'history pairs are in the pack');
  for (const same of [false, true, false]) {
    const deal = dealPostflop(history, { street: 'river', same, random: Math.random });
    if (!deal && same) continue;
    assert.ok(deal, `a ${same ? 'same' : 'different'} history pair`);
    const [a, b] = deal.tables.map((t) => t.spot);
    assert.equal(deal.change.kind, 'line');
    assert.deepEqual(a.board, b.board);
    assert.deepEqual([...a.heroCards].sort(), [...b.heroCards].sort());
    assert.equal(a.pot, b.pot);
    assert.equal(a.toCall, b.toCall);
    assert.notEqual(a.id, b.id);
    assert.equal(deal.tables[0].family === deal.tables[1].family, same);
    const lesson = explainFiftyFifty(deal);
    assert.match(lesson.takeaway, /\d+% equity to call either way|Same cards, board and price/);
    assert.match(lesson.history, /At table 1: .*At table 2: /);
    assert.doesNotMatch(lesson.history, /opened to/, 'the line itself is left to the History button');
    const html = renderFifty({ deal });
    // The one difference is visible before answering, in the same order as the tables, with no ranges.
    const facts = [...html.matchAll(/<mark>([^<]*)<\/mark>/g)].map((m) => m[1]);
    assert.deepEqual(facts, [a, b].map((s) => (/after-cbet/.test(s.id) ? FACTS.cbet : FACTS.delay)(s)));
    assert.doesNotMatch(html, /two pair or better|equity|Same play|Different plays/);
    assert.equal(html.match(/<strong>Table [12]<\/strong>/g)?.length, 2, 'the history dialog shows both lines');
  }
});
