import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import '../promo/pairs.js';
import { exactBenchmark, calculateStrategy } from '../src/strategy.js';
import { createGtopenPreflopProvider, GTOPEN_PACKS } from '../src/gtopen-preflop.js';
import { buildFiftyLibrary, LATE_PACK_URL } from '../src/fifty-postflop.js';
import { clearRead, explainFiftyFifty, familyEv, lineSpot, streetLine } from '../src/fifty-fifty.js';
import { buildSpotFromGraphNode } from '../src/knowledge-graph.js';
import { updateSpot } from '../src/game.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const load = (url) => JSON.parse(read(url.replace('./', '')));
const preflop = createGtopenPreflopProvider([load(GTOPEN_PACKS.find((p) => p.stack === 100 && (p.players ?? 6) === 6).url)]);
const defend = (opener, callers, cards) => {
  const spot = updateSpot(lineSpot(buildSpotFromGraphNode('pf-bb-defend', 100), 'BB', opener, callers), { heroCards: cards.split(' ') });
  const result = exactBenchmark(spot, preflop);
  return { spot, result, ...clearRead(result) };
};
const late = buildFiftyLibrary(load(LATE_PACK_URL));
const solved = late.flatMap((g) => g.tables ?? g.pairs.flat());
const postflop = (board, cards, line = null) => solved.find((t) => t.spot.board.join(' ') === board
  && [...t.spot.heroCards].sort().join() === cards.split(' ').sort().join() && (!line || streetLine(t.spot) === line));

const pairs = globalThis.PROMO_PAIRS;
const SOURCES = [
  [(t) => defend('UTG', [], t.hand), (t) => defend('BTN', [], t.hand)],
  [(t) => postflop(pairs[1].board, t.hand), (t) => postflop(pairs[1].board, t.hand)],
  [(t) => postflop(pairs[2].board, t.hand, t.fact), (t) => postflop(pairs[2].board, t.hand, t.fact)],
  [(t) => defend('BTN', [], t.hand), (t) => defend('BTN', ['SB'], t.hand)],
];
const family = (label) => label.toLowerCase();

test('every play, percentage, price and gap in the promo quiz matches the shipped solves', () => {
  assert.equal(pairs.length, SOURCES.length);
  pairs.forEach((pair, p) => pair.tables.forEach((table, i) => {
    const at = `pair ${p + 1}, table ${i + 1}`;
    const { spot, result, family: right, rate } = SOURCES[p][i](table);
    assert.equal(family(pair.plays[table.best]), right, at);
    assert.ok(Math.abs(rate - table.rate) < 0.06, `${at}: ${rate}% in the solve, ${table.rate}% on the page`);
    const other = family(pair.plays[1 - table.best]);
    const gap = familyEv(result, right) - familyEv(result, other);
    assert.ok(Math.abs(gap - table.gap) < 0.0101, `${at}: ${gap} BB in the solve, ${table.gap} on the page`);
    assert.ok(table.why.includes(`${table.gap} BB`), `${at} says its gap`);
    assert.equal(spot.pot, table.pot, at);
    if (spot.toCall > 0) assert.ok(table.said.startsWith(`${spot.toCall} BB`), at);
  }));
});

test('the reasons on the promo page quote the solve', () => {
  const [utg, btn] = pairs[0].tables.map((t, i) => SOURCES[0][i](t).result.solverMeta.openerRate);
  assert.ok(pairs[0].tables[0].why.includes(`${Math.round(utg)}%`));
  assert.ok(pairs[0].tables[1].why.includes(`${Math.round(btn)}%`));
  const tables = pairs[2].tables.map((t, i) => SOURCES[2][i](t));
  const { takeaway } = explainFiftyFifty({ tables, plays: ['fold', 'call'], labels: { fold: 'Fold', call: 'Call' }, change: { kind: 'line' } });
  assert.match(takeaway, /29% equity/);
  assert.match(takeaway, /71% (two pair or better )?at table 2/);
});

test('the promo river chart shows the exact sizes the app shows for that hand', () => {
  const html = read('promo/index.html');
  for (const text of ['Call 7.15', 'Raise to 23.47', 'Raise to 35.75', 'Shove 94.85']) assert.ok(html.includes(text), text);
  assert.ok(html.indexOf('spot=as8c') < html.indexOf('Shove 94.85'), 'you can play the hand before its answer');
});

test('every promo link opens a room the app knows, and local files exist', () => {
  const html = read('promo/index.html') + read('promo/promo.js');
  const rooms = new Set(['hand', 'preflop', 'postflop', 'fifty', 'daily', 'coach', 'import']);
  for (const [, room] of html.matchAll(/\?room=([a-z]+)/g)) assert.ok(rooms.has(room), room);
  for (const [, src] of read('promo/index.html').matchAll(/src="([\w./-]+)"/g)) assert.ok(existsSync(new URL(`../promo/${src}`, import.meta.url)), src);
});
