/**
 * @module leak-plan
 * The Coach's leak plan: one leak at a time, worked on over many hands. What sets it apart from
 * the hand analysis is that it keeps score. When a plan starts it records how close to GTO the
 * player's decisions at the leak's spots have been (the baseline). It then sends the player to
 * review their own hands, to a 50/50 set and to fresh hands at those spots, and once enough new
 * decisions are in it says whether the leak shrank.
 *
 * Pure code over records the app already keeps: graded trainer decisions (`drillHistory`) and
 * graded uploaded hands (`gradeHand()` results by `handKey`). Every number is an average of real
 * decision scores (0 to 100, from `leak-report.js`), never an estimate.
 */
import { FIFTY_TEMPLATES, withSeats } from './fifty-fifty.js';
import { buildSpotFromGraphNode } from './knowledge-graph.js';
import { drillScore, handKey, playSources } from './leak-report.js';
import { practiceSpotKey, similarSpot } from './practice.js';

/** How many of the player's own hands to review, and how many new decisions a re-check needs. */
export const PLAN_GOALS = Object.freeze({ review: 5, recheck: 10, baseline: 30 });
/** A change this many points or more (out of 100) counts as better or worse; less is "about the same". */
export const PLAN_MOVE = 5;

const avg = (rows) => (rows.length ? Math.round((rows.reduce((t, r) => t + r.score, 0) / rows.length) * 10) / 10 : null);

/**
 * Every scored decision at the leak's spots, oldest first: graded trainer decisions and the
 * decisions in graded uploaded hands. `grades` maps `handKey` to a `gradeHand()` result.
 * @returns {{ ts: number, score: number, from: 'trainer'|'hands' }[]}
 */
export function leakDecisions(sources = {}, grades = new Map(), nodeIds = []) {
  const spots = new Set(nodeIds);
  const { uploaded, drills } = playSources(sources);
  const rows = [];
  for (const d of drills) {
    if (spots.has(d.graphNodeId) && Number.isFinite(d.ts)) rows.push({ ts: d.ts, score: Math.round(drillScore(d) * 10) / 10, from: 'trainer' });
  }
  for (const hand of uploaded) {
    const grade = grades.get(handKey(hand));
    const ts = grade?.ts ?? hand.ts;
    if (!Number.isFinite(ts)) continue;
    for (const d of grade?.decisions ?? []) if (spots.has(d.nodeId)) rows.push({ ts, score: d.score, from: 'hands' });
  }
  return rows.sort((a, b) => a.ts - b.ts);
}

/**
 * A new plan for `leak` (a `myLeaks()` topic), with its baseline: the average score of the last
 * few decisions at its spots before `now`.
 */
export function startPlan(leak, rows = [], now = Date.now()) {
  const before = rows.filter((r) => r.ts < now).slice(-PLAN_GOALS.baseline);
  return {
    leakId: leak.id, title: leak.title, headline: leak.headline, why: leak.why,
    nodeIds: [...leak.nodeIds], drill: leak.drill ?? null, tentative: Boolean(leak.tentative), startedAt: now, ownHands: Boolean(leak.reviewKeys?.length),
    baseline: { avg: avg(before), n: before.length },
  };
}

/**
 * Where a plan stands. `log` is the Coach's lesson log (`{ nodeId, ts }` per quick question or
 * lesson), `focus` the saved 50/50 sets by spot (`{ right, played, ts }`).
 * @returns {{ steps: object[], after: { avg: number|null, n: number }, change: number|null,
 *   verdict: 'waiting'|'better'|'same'|'worse', done: boolean }}
 */
export function planStatus(plan, { rows = [], log = [], focus = {} } = {}) {
  const inPlan = (nodeId) => plan.nodeIds.includes(nodeId);
  const reviewed = log.filter((e) => inPlan(e.nodeId) && e.ts >= plan.startedAt).length;
  const set = plan.drill ? focus[plan.drill] : null;
  const practiced = Boolean(set && Number.isFinite(set.ts) && set.ts >= plan.startedAt);
  const fresh = rows.filter((r) => r.ts >= plan.startedAt);
  const after = { avg: avg(fresh), n: fresh.length };
  const ready = fresh.length >= PLAN_GOALS.recheck;
  const change = ready && plan.baseline.avg != null ? Math.round((after.avg - plan.baseline.avg) * 10) / 10 : null;
  const verdict = !ready ? 'waiting'
    : change == null ? 'same'
      : change >= PLAN_MOVE ? 'better' : change <= -PLAN_MOVE ? 'worse' : 'same';
  const steps = [
    {
      id: 'review', title: plan.ownHands ? 'Review your own hands' : 'Review hands at this spot', done: reviewed >= PLAN_GOALS.review,
      detail: `${Math.min(reviewed, PLAN_GOALS.review)} of ${PLAN_GOALS.review} reviewed`,
    },
    ...(plan.drill ? [{
      id: 'practice', title: 'Practice 50/50', done: practiced,
      detail: practiced ? `${set.right} of ${set.played} pairs right` : '3 pairs that hinge on this leak',
    }] : []),
    {
      id: 'play', title: 'Play new hands at these spots', done: ready,
      detail: ready ? `${fresh.length} new decisions scored` : `${fresh.length} of ${PLAN_GOALS.recheck} new decisions for a re-check`,
    },
  ];
  const next = steps.find((step) => !step.done) ?? null;
  return { steps, next: next && { id: next.id, label: NEXT_LABEL[next.id]({ reviewed, fresh: fresh.length }) }, after, change, verdict, done: ready, reviewed, fresh: fresh.length };
}

/** The one thing to do next, worded the same in My game and in the plan. */
const NEXT_LABEL = {
  review: ({ reviewed }) => `Review hand ${reviewed + 1} of ${PLAN_GOALS.review}`,
  practice: () => 'Play the 50/50 set',
  play: ({ fresh }) => (fresh ? `Re-check: decision ${fresh + 1} of ${PLAN_GOALS.recheck}` : 'Start your re-check'),
};

/**
 * A fresh decision for the re-check: the spot being worked on with new cards, and before the flop
 * a new seat where the price stays the same. `seen` holds `practiceSpotKey`s already dealt.
 */
export function recheckSpot(nodeId, stackDepth = 100, { seen = new Set(), random = Math.random } = {}) {
  const template = buildSpotFromGraphNode(nodeId, stackDepth);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const seats = FIFTY_TEMPLATES.find((t) => t.nodeId === nodeId) ?? {};
  let base = template;
  if (seats.openerSeats) base = withSeats(template, { opener: pick(seats.openerSeats) });
  else if (seats.heroSeats) base = withSeats(template, { hero: pick(seats.heroSeats) });
  else if (seats.pairs) { const [hero, opener] = pick(seats.pairs); base = withSeats(template, { hero, opener }); }
  let spot = base;
  for (let i = 0; i < 24; i += 1) {
    // Two steps away from the example, so ten decisions don't all look like it.
    spot = similarSpot(similarSpot(base, base, random).spot, base, random).spot;
    if (!seen.has(practiceSpotKey(spot))) break;
  }
  return { ...spot, graphNodeId: nodeId, activePositions: base.activePositions };
}
