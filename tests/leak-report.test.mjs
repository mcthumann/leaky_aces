import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeProfile, parseHandHistory } from '../src/hand-history.js';
import { buildCoachProfile } from '../src/coach-profile.js';
import { LEAK_THEMES, decisionScore, drillScore, gradeHand, gtoTrend, highLevelLeaks, leakLessonNodes, playSources, spotForHand } from '../src/leak-report.js';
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
  assert.match(leaks[0].evidence, /solver/);
  assert.deepEqual(leakLessonNodes(leaks), ['pf-bb-defend']);
});

test('hand-history stat leaks join their theme', () => {
  const sources = { imported: imports };
  const stats = analyzeProfile(playSources(sources).uploaded);
  const leaks = highLevelLeaks(buildCoachProfile(sources), sources, stats.leaks);
  for (const leak of leaks) {
    assert.ok(leak.headline.endsWith('.'));
    assert.ok(leak.nodeIds.length > 0);
  }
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
