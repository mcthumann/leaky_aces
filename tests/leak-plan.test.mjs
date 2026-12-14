import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAN_GOALS, leakDecisions, planStatus, startPlan } from '../src/leak-plan.js';

const leak = { id: 'opening', title: 'Opening preflop', headline: 'You open too many hands.', why: 'Weak opens lose.', nodeIds: ['pf-rfi'], drill: 'pf-rfi' };
const drill = (ts, good, node = 'pf-rfi') => ({ graphNodeId: node, ts, grade: good ? 'strong' : 'off', evLoss: good ? 0 : -0.15, pot: 1.5 });

test('a plan keeps only decisions at its spots, from trainer drills and graded uploaded hands', () => {
  const hand = { site: 'x', id: '1', ts: 50 };
  const grades = new Map([['x|1', { ts: 50, decisions: [{ nodeId: 'pf-rfi', score: 80 }, { nodeId: 'pf-bb-defend', score: 10 }] }]]);
  const rows = leakDecisions({ drills: [drill(10, false), drill(20, true, 'pf-bb-defend')], imported: [hand] }, grades, leak.nodeIds);
  assert.deepEqual(rows.map((r) => [r.ts, r.score, r.from]), [[10, 0, 'trainer'], [50, 80, 'hands']]);
});

test('a plan sets its baseline from decisions before it starts', () => {
  const rows = leakDecisions({ drills: [drill(1, false), drill(2, true), drill(3, false), drill(500, true)] }, new Map(), leak.nodeIds);
  const plan = startPlan(leak, rows, 100);
  assert.equal(plan.startedAt, 100);
  assert.deepEqual(plan.baseline, { avg: 33.3, n: 3 });
  assert.equal(plan.drill, 'pf-rfi');
});

test('a plan waits for enough new decisions, then says whether the leak shrank', () => {
  const plan = startPlan(leak, leakDecisions({ drills: [drill(1, false), drill(2, false)] }, new Map(), leak.nodeIds), 100);
  const some = leakDecisions({ drills: [drill(1, false), drill(2, false), ...Array.from({ length: 4 }, (_, i) => drill(200 + i, true))] }, new Map(), leak.nodeIds);
  const waiting = planStatus(plan, { rows: some });
  assert.equal(waiting.verdict, 'waiting');
  assert.equal(waiting.change, null);
  assert.match(waiting.steps.at(-1).detail, /4 of 10/);

  const many = leakDecisions({ drills: [drill(1, false), drill(2, false), ...Array.from({ length: PLAN_GOALS.recheck }, (_, i) => drill(200 + i, i % 5 !== 0))] }, new Map(), leak.nodeIds);
  const done = planStatus(plan, {
    rows: many,
    log: Array.from({ length: 5 }, (_, i) => ({ nodeId: 'pf-rfi', ts: 150 + i })),
    focus: { 'pf-rfi': { right: 2, played: 3, ts: 160 } },
  });
  assert.equal(done.verdict, 'better');
  assert.equal(done.change, 80);
  assert.deepEqual(done.steps.map((s) => [s.id, s.done]), [['review', true], ['practice', true], ['play', true]]);
});

test('reviews and 50/50 sets from before the plan do not count toward it', () => {
  const plan = startPlan(leak, [], 100);
  const status = planStatus(plan, { log: [{ nodeId: 'pf-rfi', ts: 50 }], focus: { 'pf-rfi': { right: 3, played: 3, ts: 50 } } });
  assert.equal(status.steps[0].done, false);
  assert.equal(status.steps[1].done, false);
  assert.equal(plan.baseline.avg, null);
});
