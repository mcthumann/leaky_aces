import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createGtopenPreflopProvider, GTOPEN_PACKS } from '../src/gtopen-preflop.js';
import { exactBenchmark } from '../src/strategy.js';
import { buildFiftyLibrary, dealPostflop, LATE_PACK_URL } from '../src/fifty-postflop.js';
import { FLOP_PACK_URL } from '../src/flop-packs.js';
import { dealFiftyFifty, FIFTY_TEMPLATES } from '../src/fifty-fifty.js';
import { pairCode, replayPair, pickTag, readPickTag } from '../src/pair-challenge.js';
import { pairHistory } from '../src/hand-line.js';
import { renderFifty } from '../src/fifty-ui.js';
import { guides, puzzles } from '../scripts/study/content.mjs';

const json = url => JSON.parse(readFileSync(new URL('../' + url, import.meta.url)));
const provider = createGtopenPreflopProvider(GTOPEN_PACKS.map(({ url }) => json(url)));
const solve = s => exactBenchmark(s, provider);
let seed = 19;
const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
async function roundTrip(deal, groups) {
  const code = pairCode(deal);
  const replay = await replayPair(code, { solve, loadPreflop() {}, loadGroups: () => groups });
  assert.ok(replay, code);
  assert.equal(pairCode(replay), code);
  assert.equal(pairHistory(replay), pairHistory(deal));
  assert.deepEqual(replay.labels, deal.labels);
  assert.deepEqual(replay.tables.map(t => t.family), deal.tables.map(t => t.family));
  assert.equal(renderFifty({ deal: replay }), renderFifty({ deal }));
  return replay;
}

test('preflop challenges preserve the public deal, order, sizes and solution across templates and stacks', async () => {
  for (const { nodeId } of FIFTY_TEMPLATES) {
    for (const same of [true, false]) {
      const deal = dealFiftyFifty({ solve, random, nodeId, same, budget: 1200 });
      assert.ok(deal, nodeId);
      await roundTrip(deal);
    }
  }
  for (const stackDepth of [40, 200]) {
    const deal = dealFiftyFifty({ solve, random, stackDepth });
    await roundTrip(deal);
  }
});

test('postflop challenges replay every street, including identical cards with different betting lines', async () => {
  for (const url of [FLOP_PACK_URL, LATE_PACK_URL]) {
    const groups = buildFiftyLibrary(json(url));
    for (const street of url === FLOP_PACK_URL ? ['flop'] : ['turn', 'river']) {
      for (const same of [true, false]) {
        await roundTrip(dealPostflop(groups, { street, same, random }), groups);
      }
    }
    if (url === LATE_PACK_URL) {
      const deal = dealPostflop(groups.filter(g => g.pairs), { same: false, random });
      assert.equal((await roundTrip(deal, groups)).change.kind, 'line');
    }
  }
});

test('invalid links and changes to solver output cannot silently replace the pair', async () => {
  for (const code of ['', '1.nope.1.2.23.0', '1.pf-rfi.BAD.BAD.01.a', 'a'.repeat(100)]) {
    assert.equal(await replayPair(code, {}), null);
  }
  const code = pairCode(dealFiftyFifty({ solve, random }));
  assert.equal(await replayPair(code + 'x', { solve, loadPreflop() {} }), null);
  assert.equal(await replayPair(code, { solve: () => null, loadPreflop() {} }), null);
});

test('friend picks are compared only after both tables are answered', () => {
  const deal = dealFiftyFifty({ solve, random });
  const code = pairCode(deal);
  for (const picks of ['00', '01', '10', '11']) assert.equal(readPickTag(code, pickTag(code, picks)), picks);
  assert.equal(readPickTag(code, 'invalid'), null);
  const view = { deal, challenge: code, friend: '10' };
  assert.match(renderFifty(view), /Unranked/);
  assert.doesNotMatch(renderFifty(view), /ff-compare|send-pair|ff-rank/);
  assert.doesNotMatch(renderFifty({ ...view, picks: [deal.plays[0], null] }), /ff-compare|send-pair/);
  const result = renderFifty({ ...view, picks: deal.plays });
  assert.equal(result.match(/class="ff-compare"/g).length, 2);
  assert.match(result, /Send back/);
  assert.match(renderFifty({ deal, picks: deal.plays }), /Share pair/);
});

test('published puzzle and guide links still replay against the shipped solver models', async () => {
  const codes = new Set([...guides, ...puzzles].map(item => new URLSearchParams(item.route).get('pair')).filter(Boolean));
  assert.ok(codes.size > 0);
  for (const code of codes) {
    const deal = await replayPair(code, {
      solve, loadPreflop() {},
      loadGroups: street => buildFiftyLibrary(json(street === 'flop' ? FLOP_PACK_URL : LATE_PACK_URL)),
    });
    assert.ok(deal, code);
    assert.equal(pairCode(deal), code);
  }
});
