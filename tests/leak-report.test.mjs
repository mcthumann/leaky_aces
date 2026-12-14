import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHandHistory } from '../src/hand-history.js';
import { startLesson, advanceLesson } from '../src/coach-lessons.js';
import { buildCoachProfile } from '../src/coach-profile.js';
import { LEAK_THEMES, decisionScore, drillScore, gradeHand, gtoTrend, highLevelLeaks, uploadedReviews, handKey, handDecisions, leakLessonNodes, playSources, spotForHand } from '../src/leak-report.js';
import { actionTone, calculateStrategy } from '../src/strategy.js';
import { GRAPH_NODES } from '../src/knowledge-graph.js';
import { renderLeaksHome } from '../src/leaks-ui.js';

const fixture = readFileSync(new URL('../data/sample-hands/sample-6max-session.txt', import.meta.url), 'utf8');
const imports = parseHandHistory(fixture.replaceAll('25190010', '12990010')).hands;
const demo = parseHandHistory(fixture).hands;

const bbDrill = (good, ts) => ({
  mode: 'preflop', street: 'preflop', spotType: 'blind-defense', position: 'BB', opponentPosition: 'BTN',
  toCall: 1.5, pot: 4, playersInPot: 2, graphNodeId: 'pf-bb-defend', actionId: good ? 'call' : 'fold',
  grade: good ? 'strong' : 'off', actionFreq: good ? 60 : 0, evLoss: good ? 0 : -0.6, ts,
});

test('every curriculum spot belongs to exactly one leak theme', () => {
  const ids = LEAK_THEMES.flatMap((t) => t.nodes);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual([...ids].sort(), GRAPH_NODES.map((n) => n.id).sort());
});

test('sample hands never count as uploaded', () => {
  assert.equal(playSources({ imported: demo }).uploaded.length, 0);
  assert.equal(playSources({ imported: imports }).uploaded.length, imports.length);
});

test('a big-blind leak is named in plain words, says which way, and scopes the Coach to its spots', () => {
  const drills = Array.from({ length: 30 }, (_, i) => bbDrill(i % 5 === 0, 1000 + i));
  const sources = { drills };
  const leaks = highLevelLeaks(buildCoachProfile(sources), sources);
  assert.equal(leaks[0].id, 'blinds');
  assert.equal(leaks[0].headline, 'You fold your big blind too often.');
  assert.match(leaks[0].evidence, /20% of 30 trainer decisions/);
  assert.deepEqual(leakLessonNodes(leaks), ['pf-bb-defend']);
});

test('the price, opponent and pot are captured before each action, regardless of later streets', () => {
  const [first, limped, multiway] = imports;
  assert.deepEqual(handDecisions(first).map(({ decision: d }) => [d.kind, d.pot, d.toCall]),
    [['open', 1.5, 1], ['cbet', 5.5, 0], ['barrel', 9.5, 0]]);
  assert.deepEqual(handDecisions(limped).map((e) => e.decision.kind), ['open']);
  assert.deepEqual(handDecisions(multiway).map((e) => e.decision.kind), ['open']);
  assert.equal(multiway.turnBarrelOpp, false);
  const spot = spotForHand('pf-4bet-oop', imports[7]);
  assert.deepEqual([spot.heroPosition, spot.opponentPosition, spot.pot, spot.toCall, spot.heroCommitted],
    ['CO', 'BTN', 12, 5.5, 2.5]);
  assert.equal(spotForHand('fl-srp-hu-dry', { ...first, board: [] }), null);
  assert.equal(spotForHand('pf-rfi', { ...first, tournament: true }), null);
  assert.equal(spotForHand('pf-rfi', { ...first, heroCards: ['As', 'As'] }), null);
});

test('an all-in raise is never graded as the standard open size', () => {
  const prefix = fixture.split('Hero: raises')[0];
  const [hand] = parseHandHistory(prefix + [
    'Hero: raises $99 to $100 and is all-in', 'MapleLeaf: folds', 'RiverFox: folds',
    'Uncalled bet ($99) returned to Hero', 'Hero collected $2.50 from pot',
  ].join('\n')).hands;
  assert.equal(hand.decisions[0].jam, true);
  const result = gradeHand(hand, {
    spotFor: spotForHand,
    solve: () => ({ exact: true, actions: [{ id: 'raise', frequency: 100, ev: 2 }, { id: 'all-in', frequency: 0, ev: 0 }] }),
    tone: actionTone,
  });
  assert.equal(result.decisions[0].loss, 2);
  assert.equal(result.decisions[0].miss, true);
});

test('calling a flop continuation bet then folding turn is not folding to a flop bet', () => {
  const input = fixture.split('PokerStars Hand #')[6];
  const revised = input.split('Hero: folds')[0] + [
    'Hero: calls $3.00', '*** TURN *** [Qc 8s 4d] [2s]', 'Hero: checks', 'Grinder99: bets $5.00',
    'Hero: folds', 'Uncalled bet ($5.00) returned to Grinder99', 'Grinder99 collected $12.00 from pot',
  ].join('\n');
  const [hand] = parseHandHistory('PokerStars Hand #' + revised).hands;
  assert.ok(hand.foldToCbetOpp);
  assert.equal(hand.foldToCbet, false);
  assert.equal(handDecisions(hand).at(-1).bucket, 'passive');
});

test('Coach reviews the actual flagged upload even when another hand has the same topic', () => {
  const hand = imports[10];
  const key = handKey(hand);
  const grades = new Map([[key, { key, decisions: [{ nodeId: 'pf-bb-defend', miss: true, score: 0, estimate: true }] }]]);
  const [review] = uploadedReviews(imports, grades);
  assert.deepEqual(review.reviewKeys, [key]);
  assert.match(review.evidence, /1 of 1 decision worth reviewing · 1 estimate/);
  const ctx = { profile: buildCoachProfile({ imported: imports }), solve: (spot) => calculateStrategy(spot), reviewKeys: review.reviewKeys, topic: review.title };
  const lesson = startLesson(review.nodeIds[0], ctx);
  assert.equal(lesson.origin, 'imported');
  assert.deepEqual(lesson.spot.heroCards, hand.heroCards);
  assert.equal(lesson.spot.opponentPosition, 'CO');
  assert.equal(lesson.facts.toCall, 1.5);
  assert.equal(lesson.facts.bet.risk, lesson.facts.mix.find((a) => a.id === 'raise').size);
  assert.equal(advanceLesson(lesson, { choice: 'thought:0' }, ctx).concept, 'price');
  assert.equal(uploadedReviews(imports, new Map()).length, 0);
});

test('empty grades are excluded from the trend, including the EV loss denominator', () => {
  const grades = new Map(imports.map((h, i) => [handKey(h), { decisions: i < 15 ? [{ score: 90, loss: 1, estimate: true }] : [] }]));
  const trend = gtoTrend({ imported: imports }, { source: 'uploaded', grades });
  assert.deepEqual([trend.enough, trend.total, trend.current, trend.estimates, trend.lostPer100], [true, 15, 90, 15, 100]);
});

test('a decision scores 100 when free and 0 at a tenth of the pot lost', () => {
  assert.equal(decisionScore(0, 10), 100);
  assert.equal(decisionScore(0.5, 10), 50);
  assert.equal(decisionScore(1, 10), 0);
  assert.equal(decisionScore(5, 10), 0);
  // Trainer decisions with no EV to compare fall back on their grade.
  assert.equal(drillScore({ grade: 'off', evLoss: 0, pot: 4 }), 0);
  assert.equal(drillScore({ grade: 'mixed', evLoss: 0, pot: 4 }), 50);
  assert.equal(drillScore({ grade: 'strong', evLoss: 0, pot: 4 }), 100);
});

test('the in-app trend is a rolling average of decision scores, with bb lost per 100', () => {
  // 20 costly misses, then 20 free decisions: the line climbs from 0 to 100.
  const drills = Array.from({ length: 40 }, (_, i) => bbDrill(i >= 20, i));
  const trend = gtoTrend({ drills }, { source: 'app', last: 0 });
  assert.equal(trend.enough, true);
  assert.equal(trend.points.at(-1).value, 100);
  assert.equal(trend.low, 0);
  assert.ok(trend.change > 0);
  assert.equal(Math.round(trend.lostPer100), 30); // 20 misses × 0.6 bb over 40 decisions
  const recent = gtoTrend({ drills }, { source: 'app', last: 10 });
  assert.equal(recent.points.length, 10);
  assert.equal(recent.lostPer100, 0);
});

test('uploaded hands are graded decision by decision and charted once enough are graded', () => {
  const grader = { spotFor: spotForHand, solve: (spot) => calculateStrategy(spot), tone: actionTone };
  const aks = imports.find((h) => h.heroCards.join('') === 'AsKs' && h.rfiAttempt);
  const graded = gradeHand(aks, grader);
  assert.deepEqual(gradeHand(aks, { ...grader, solve: () => ({ solverMeta: { gradeWarning: "Unreliable solve" }, actions: [{ id: "raise" }] }) }).decisions, []);
  assert.equal(graded.decisions[0].nodeId, 'pf-rfi');
  assert.equal(graded.decisions[0].score, 100);
  for (const d of graded.decisions) assert.ok(d.score >= 0 && d.score <= 100);
  const many = Array.from({ length: 2 }, (_, k) => imports.map((h, i) => ({ ...h, id: `${h.id}-${k}`, ts: k * 1000 + i }))).flat();
  const grades = new Map(many.map((h) => { const g = gradeHand(h, grader); return [g.key, g]; }));
  assert.equal(gtoTrend({ imported: many }, { source: 'uploaded' }).enough, false);
  const trend = gtoTrend({ imported: many }, { source: 'uploaded', last: 0, grades });
  assert.equal(trend.enough, true);
  assert.ok(trend.lostPer100 >= 0);
  for (const p of trend.points) assert.ok(p.value >= 0 && p.value <= 100);
});

test('the tab shows both hand counts, the leaks and the Work on my leaks button', () => {
  const drills = Array.from({ length: 30 }, (_, i) => bbDrill(i % 5 === 0, 1000 + i));
  const sources = { drills };
  const leaks = highLevelLeaks(buildCoachProfile(sources), sources);
  const html = renderLeaksHome({
    counts: { app: 12, uploaded: 0, decisions: 30 }, leaks, trend: gtoTrend(sources), source: 'app', range: 100,
  });
  assert.match(html, /Hands played in app/);
  assert.match(html, /Hands uploaded/);
  assert.match(html, /You fold your big blind too often/);
  assert.match(html, /data-leaks-command="coach"/);
  assert.match(html, /data-gto-plot/);
  const empty = renderLeaksHome({ counts: { app: 0, uploaded: 0, decisions: 0 }, leaks: [], trend: gtoTrend({}), source: 'app', range: 100 });
  assert.doesNotMatch(empty, /data-leaks-command="coach"/);
});
