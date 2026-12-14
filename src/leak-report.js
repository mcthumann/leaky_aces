/**
 * @module leak-report
 * The "My game" tab's numbers: how much the player has played, their few high-level leaks in plain
 * words, and how close to GTO their recent play has been.
 *
 * Pure code over records the app already keeps (imported hands, trainer hands, graded trainer
 * decisions) and the Coach profile (`coach-profile.js`). No number here is invented: each leak
 * names its sample, and each chart point is a rate over real decisions or hands.
 */
import { GRAPH_NODES, buildPersonalGraph, buildSpotFromGraphNode, classifyHandToGraphEvents } from './knowledge-graph.js';
import { updateSpot } from './game.js';
import { STAT_LEAK_NODES } from './coach-profile.js';
import { isSampleHand } from './profile-practice.js';

/**
 * High-level leak themes. Each groups curriculum spots, and says in plain words what it means to
 * do one kind of action too often there. `agg` is raising or betting, `passive` calling,
 * checking or limping, and `fold` folding.
 */
export const LEAK_THEMES = Object.freeze([
  {
    id: 'opening', title: 'Opening preflop', nodes: ['pf-rfi', 'pf-bvb-open'],
    too: {
      agg: ['You open too many hands when it folds to you.', 'Weak opens get 3-bet or played out of position, and they lose more than the blinds they win.'],
      passive: ['You limp into pots instead of raising or folding.', 'A limp gives up the chance to win the blinds right away and invites everyone in cheaply.'],
      fold: ['You fold too many hands when it folds to you.', 'Each fold passes up the blinds. Late position especially can open far wider.'],
    },
  },
  {
    id: 'blinds', title: 'Defending your big blind', nodes: ['pf-bb-defend', 'pf-3way-coldcall'],
    too: {
      agg: ['You 3-bet too often from the big blind.', 'Big 3-bets out of position with hands that should call bloat pots you play at a disadvantage.'],
      passive: ['You call too much from the big blind and rarely 3-bet.', 'Calling with hands that should 3-bet or fold leaves you guessing out of position.'],
      fold: ['You fold your big blind too often.', 'You already have 1 BB in. Folding this much lets players open almost anything against you for profit.'],
    },
  },
  {
    id: 'three-bet', title: '3-betting', nodes: ['pf-3bet-ip'],
    too: {
      agg: ['You 3-bet too often.', 'Opponents fold their weak hands and continue with strong ones, so loose 3-bets get punished.'],
      passive: ['You flat-call opens when you should 3-bet or fold.', 'Calls let the blinds in cheaply and give away the initiative.'],
      fold: ['You fold too much against opens and rarely fight back.', 'Players who open into you win the pot without a contest.'],
    },
  },
  {
    id: 'vs-three-bet', title: 'Facing 3-bets', nodes: ['pf-4bet-oop'],
    too: {
      agg: ['You 4-bet or jam too often after being 3-bet.', 'Against a 3-bet range, only a narrow set of hands can raise again.'],
      passive: ['You call 3-bets with too many hands.', 'Calling out of position in a big pot with dominated hands loses a lot over time.'],
      fold: ['You fold too often when someone 3-bets you.', 'Folding most of your opens to a 3-bet lets opponents 3-bet any two cards.'],
    },
  },
  {
    id: 'flop-betting', title: 'Betting the flop', nodes: ['fl-srp-hu-dry', 'fl-srp-hu-wet', 'fl-srp-3way-cbet', 'fl-3bp-ip-cbet', 'fl-4bp-oop-cbet', 'fl-bvb-donk'],
    too: {
      agg: ['You c-bet too many flops.', 'Betting every flop, especially wet or multiway ones, burns chips and leaves your checks weak.'],
      passive: ['You check too many flops where betting wins.', 'Checking hands that want a bet gives free cards and lets opponents take the pot.'],
      fold: ['You give up on the flop too easily.', 'Many of these pots can be won with a small bet.'],
    },
  },
  {
    id: 'flop-defense', title: 'Facing flop bets', nodes: ['fl-srp-hu-xr', 'fl-srp-3way-middle'],
    too: {
      agg: ['You check-raise or raise flop bets too often.', 'Raising too much turns hands with showdown value into bluffs.'],
      passive: ['You call too many flop bets.', 'Calling with hands that rarely improve pays off value bets on later streets.'],
      fold: ['You fold to flop bets too often.', 'Opponents can bet any two cards on the flop and show a profit against you.'],
    },
  },
  {
    id: 'turn', title: 'Turn play', nodes: ['tn-double-barrel', 'tn-delayed-cbet', 'tn-probe-oop', 'tn-xr-barrel', 'tn-3way-barrel', 'tn-3bp-geo'],
    too: {
      agg: ['You keep firing on the turn too often.', 'Barrelling turns that do not help your range runs into the hands that called the flop.'],
      passive: ['You check the turn too often after betting the flop.', 'Giving up on good barrel cards lets opponents realize their equity for free.'],
      fold: ['You fold on the turn too often.', 'Opponents can win by simply firing a second bet.'],
    },
  },
  {
    id: 'river', title: 'River decisions', nodes: ['rv-bluff-catch', 'rv-thin-value', 'rv-3bp-jam', 'rv-3way-showdown'],
    too: {
      agg: ['You bet or raise the river too often.', 'River bets get called by better hands more often than worse ones when the range is not there.'],
      passive: ['You call the river too often.', 'Paying off river bets with hands that only beat bluffs is one of the costliest habits.'],
      fold: ['You fold the river too often.', 'If you fold this much, any river bluff profits against you.'],
    },
  },
]);

const THEME_OF = new Map(LEAK_THEMES.flatMap((theme) => theme.nodes.map((id) => [id, theme])));
const VERB = { agg: 'raise or bet', passive: 'call or check', fold: 'fold' };

/** The records split by where they came from. Sample hands never count. */
export function playSources({ imported = [], simulated = [], drills = [] } = {}) {
  const uploaded = imported.filter((hand) => hand && hand.source !== 'training' && !isSampleHand(hand));
  return { uploaded, app: simulated.filter(Boolean), drills: drills.filter(Boolean) };
}

/** The biggest gap between the player's action mix and the strategy's at one spot. */
function mixGap(stat) {
  if (!stat?.heroMix || !stat.gtoMix) return null;
  let best = null;
  for (const bucket of ['agg', 'passive', 'fold']) {
    const gap = stat.heroMix[bucket] - stat.gtoMix[bucket];
    if (!best || gap > best.gap) best = { bucket, gap, hero: stat.heroMix[bucket], gto: stat.gtoMix[bucket] };
  }
  return best && best.gap >= 8 ? best : null;
}

/** Which way a hand-history stat leak points, so it can be worded like the rest. */
const STAT_DIRECTION = {
  'leak-vpip-pfr-gap': 'passive', 'leak-vpip-high': 'agg', 'leak-vpip-low': 'fold', 'leak-utg-wide': 'agg',
  'leak-3bet-low': 'passive', 'leak-3bet-high': 'agg', 'leak-fold-3bet': 'fold',
  'leak-bb-overfold': 'fold', 'leak-bb-overcall': 'passive', 'leak-cbet-high': 'agg', 'leak-cbet-low': 'passive',
  'leak-fold-cbet': 'fold', 'leak-af-low': 'passive', 'leak-wtsd-high': 'passive', 'leak-wtsd-low': 'fold',
};

/**
 * The player's high-level leaks, biggest first: one per theme, each a plain sentence with why it
 * costs and what it is based on.
 * @param {object} profile  `buildCoachProfile()` result.
 * @param {object} sources  `{ imported, simulated, drills }` as given to the Coach profile.
 * @param {object[]} [statLeaks]  `analyzeProfile().leaks` over the player's hands, when there are any.
 */
export function highLevelLeaks(profile, sources = {}, statLeaks = []) {
  const { uploaded, app, drills } = playSources(sources);
  const graph = buildPersonalGraph(drills, [...uploaded, ...app]);
  const themes = new Map();
  const theme = (t) => themes.get(t.id) ?? themes.set(t.id, { theme: t, score: 0, nodes: [], nodeBucket: {}, votes: {}, evidence: [] }).get(t.id);

  for (const leak of profile?.leaks ?? []) {
    const t = THEME_OF.get(leak.nodeId);
    if (!t) continue;
    const entry = theme(t);
    entry.score += leak.score;
    entry.nodes.push(leak.nodeId);
    const gap = mixGap(graph.nodeStats[leak.nodeId]);
    const stat = graph.nodeStats[leak.nodeId];
    if (gap && stat?.status === 'leak') {
      entry.votes[gap.bucket] = (entry.votes[gap.bucket] ?? 0) + gap.gap;
      entry.nodeBucket[leak.nodeId] = gap.bucket;
      entry.evidence.push({ weight: gap.gap, bucket: gap.bucket, text: `You ${VERB[gap.bucket]} ${gap.hero}% of the time in ${lower(nodeTitle(leak.nodeId))}; the solver does about ${gap.gto}%. Based on ${stat.seen} spots.` });
    }
    const node = profile.nodes?.find((n) => n.id === leak.nodeId);
    if (node?.drills?.n >= 4 && node.drills.accuracy != null) {
      entry.evidence.push({ weight: 0, text: `${node.drills.accuracy}% of your ${node.drills.n} trainer decisions in ${lower(node.title)} matched the solver.` });
    }
  }
  for (const leak of statLeaks ?? []) {
    const nodeId = STAT_LEAK_NODES[leak.id];
    const t = nodeId && THEME_OF.get(nodeId);
    if (!t) continue;
    const entry = theme(t);
    if (!entry.nodes.includes(nodeId)) entry.nodes.push(nodeId);
    const bucket = STAT_DIRECTION[leak.id];
    if (bucket) entry.votes[bucket] = (entry.votes[bucket] ?? 0) + 20;
    if (bucket && !entry.nodeBucket[nodeId]) entry.nodeBucket[nodeId] = bucket;
    entry.evidence.push({ weight: 20, bucket, text: leak.metricDetail ? `${leak.metricDetail.replace(/\s*\(recency-weighted[^)]*\)/i, '')} (typical ${leak.target}).` : `${leak.title}: ${leak.actual} (typical ${leak.target}).` });
  }

  return [...themes.values()]
    .filter((entry) => entry.score > 0 || entry.evidence.length)
    .map((entry) => {
      const bucket = Object.entries(entry.votes).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      const [headline, why] = bucket ? entry.theme.too[bucket]
        : [`Your ${lower(entry.theme.title)} decisions often differ from the solver.`, 'Mistakes here repeat in many hands, so they add up fast.'];
      const evidence = entry.evidence
        .filter((e) => !bucket || !e.bucket || e.bucket === bucket)
        .sort((a, b) => b.weight - a.weight)[0]?.text ?? '';
      return {
        id: entry.theme.id,
        title: entry.theme.title,
        headline,
        why,
        evidence,
        // Spots that lean the other way are a different leak; the Coach keeps to this one.
        nodeIds: [...new Set(entry.nodes)].filter((id) => !bucket || !entry.nodeBucket[id] || entry.nodeBucket[id] === bucket),
        score: Math.round((entry.score + Object.values(entry.votes).reduce((t, v) => t + v, 0) / 20) * 100) / 100,
      };
    })
    .sort((a, b) => b.score - a.score);
}

const nodeTitle = (id) => GRAPH_NODES.find((n) => n.id === id)?.title ?? id;
const lower = (text = '') => text.charAt(0).toLowerCase() + text.slice(1);

// ---------------------------------------------------------------------------------------------
// Scoring a decision. Like the solver tools (GTO Wizard grades each move by the EV it gives up,
// as a share of the pot), a decision scores 100 when it costs nothing, and the score falls in a
// straight line to 0 at a tenth of the pot lost or more.
// ---------------------------------------------------------------------------------------------

/** EV lost, as a share of the pot, at which a decision scores 0. */
export const SCORE_ZERO_AT = 0.10;

/** 0 to 100 for one decision that lost `loss` big blinds in a pot of `pot` big blinds. */
export function decisionScore(loss, pot) {
  const lost = Math.max(0, Number(loss) || 0);
  const base = Math.max(1, Number(pot) || 0);
  return Math.max(0, Math.min(100, 100 * (1 - lost / (SCORE_ZERO_AT * base))));
}

/**
 * A graded trainer decision's score. Where the strategy had no EV to compare (the trainer then
 * grades by frequency alone and records no loss), the grade stands in: 100, 50 or 0.
 */
export function drillScore(drill = {}) {
  const loss = Math.abs(Number(drill.evLoss) || 0);
  if (!loss && drill.grade === 'off') return 0;
  if (!loss && drill.grade === 'mixed') return 50;
  return decisionScore(loss, drill.pot);
}

/** The key an uploaded hand's grade is saved under. */
export const handKey = (hand) => `${hand.site}|${hand.id}`;

/**
 * The hero decisions an uploaded hand history records, as curriculum spots and what the hero did
 * (raise or bet, call or check, fold). Postflop spots come from the hand's preflop action, since
 * the history keeps only the final pot.
 */
export function handDecisions(hand = {}) {
  const out = [];
  const preflop = classifyHandToGraphEvents(hand).filter((ev) => ev.nodeId.startsWith('pf-'));
  out.push(...preflop.map((ev) => ({ nodeId: ev.nodeId, bucket: ev.bucket })));
  if (hand.sawFlop && (hand.board?.length ?? 0) >= 3 && !(hand.playersInPot >= 3)) {
    const threeBet = hand.threeBetAttempt || (hand.foldTo3BetOpp && !hand.foldTo3Bet);
    if (hand.cbetOpp) out.push({ nodeId: threeBet ? 'fl-3bp-ip-cbet' : 'fl-srp-hu-dry', bucket: hand.cbetAttempt ? 'agg' : 'passive' });
    else if (hand.foldToCbetOpp && !threeBet) out.push({ nodeId: 'fl-srp-hu-xr', bucket: hand.foldToCbet ? 'fold' : 'passive' });
    if (hand.turnBarrelOpp && (hand.board?.length ?? 0) >= 4) out.push({ nodeId: threeBet ? 'tn-3bp-geo' : 'tn-double-barrel', bucket: hand.turnBarrelAttempt ? 'agg' : 'passive' });
  }
  return out;
}

const BOARD_CARDS = { preflop: 0, flop: 3, turn: 4, river: 5 };

/**
 * The spot of one decision in an uploaded hand: the curriculum spot's line and pot, with the hand's
 * own seats, cards and board. Seats the spot cannot take (say, a limped pot) keep the spot's own.
 */
export function spotForHand(nodeId, hand = {}) {
  // The nearest depth the solver packs cover.
  const stack = Number(hand.effectiveStackBB) || 100;
  const depth = [40, 100, 200].reduce((a, b) => (Math.abs(b - stack) < Math.abs(a - stack) ? b : a));
  const base = buildSpotFromGraphNode(nodeId, depth);
  const cards = BOARD_CARDS[base.street] ?? 0;
  if (hand.heroCards?.length !== 2 || (hand.board?.length ?? 0) < cards) return null;
  const own = { heroCards: hand.heroCards, board: cards ? hand.board.slice(0, cards) : [] };
  try {
    return updateSpot(base, { ...own, players: Math.max(2, Math.min(9, hand.players || 6)), heroPosition: hand.heroPosition, opponentPosition: hand.opponentPosition });
  } catch {
    try { return updateSpot(base, own); } catch { return null; }
  }
}

const AGG = (id) => !['fold', 'check', 'call'].includes(id);

/** The strategy's action that stands for what the hero did; a raise takes the strategy's main size. */
function chosenAction(actions, bucket) {
  const live = actions.filter((a) => !a.offTree);
  if (bucket === 'fold') return live.find((a) => a.id === 'fold') ?? live.find((a) => a.id === 'check');
  if (bucket === 'passive') return live.find((a) => a.id === 'call') ?? live.find((a) => a.id === 'check');
  const raises = live.filter((a) => AGG(a.id));
  const sized = raises.filter((a) => a.id !== 'all-in');
  return [...(sized.length ? sized : raises)].sort((a, b) => b.frequency - a.frequency)[0];
}

/**
 * Grades every decision an uploaded hand records against the same strategy engine the trainer
 * uses. `spotFor(nodeId, hand)` builds the spot and `solve(spot)` returns the strategy; `tone`
 * is `actionTone` from strategy.js. Preflop grades come from the solver packs where they cover
 * the spot; postflop grades are the engine's estimates.
 * @returns {{ key: string, ts: number|null, decisions: {nodeId, score, loss, pot, estimate}[] }}
 */
export function gradeHand(hand, { spotFor, solve, tone }) {
  const decisions = [];
  for (const { nodeId, bucket } of handDecisions(hand)) {
    let spot = null;
    try { spot = spotFor(nodeId, hand); } catch { spot = null; }
    const result = spot && solve(spot);
    if (result?.solverMeta?.gradeWarning) continue;
    const action = result?.actions?.length ? chosenAction(result.actions, bucket) : null;
    if (!action) continue;
    const { loss, tone: grade } = tone(action, result.actions);
    // Without EV to compare, the grade stands in, as for trainer decisions.
    const score = action.evModel ? (grade === 'good' ? 100 : grade === 'mixed' ? 50 : 0) : decisionScore(loss, spot.pot);
    decisions.push({ nodeId, score: Math.round(score * 10) / 10, loss: Math.round((loss || 0) * 100) / 100, pot: spot.pot, estimate: !result.exact && spot.street !== 'preflop' });
  }
  return { key: handKey(hand), ts: hand.ts ?? null, decisions };
}

export const TREND_WINDOW = { app: 20, uploaded: 50 };

/**
 * A stock-style series of closeness to GTO over the player's last `last` decisions (in app) or
 * hands (uploaded). Each point is the average score of the decisions in the window that ends
 * there: the previous 20 graded trainer decisions, or every graded decision in the previous 50
 * uploaded hands. Also the big blinds lost per 100 decisions or hands over the range shown.
 * @param {object} sources  `{ imported, simulated, drills }`.
 * @param {{ source?: 'app'|'uploaded', last?: number, grades?: Map<string, object> }} options
 *   `grades` holds `gradeHand()` results for uploaded hands, by `handKey`.
 */
export function gtoTrend(sources = {}, { source = 'app', last = 100, grades = new Map() } = {}) {
  const { uploaded, drills } = playSources(sources);
  const window = TREND_WINDOW[source] ?? 20;
  const unit = source === 'app' ? 'decisions' : 'hands';
  // One row per decision (in app) or per graded hand (uploaded): its scores and its loss.
  const rows = source === 'app'
    ? [...drills].sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0)).map((d) => ({ scores: [drillScore(d)], loss: Math.abs(Number(d.evLoss) || 0), ts: d.ts ?? null }))
    : [...uploaded].sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0)).map((h) => grades.get(handKey(h)))
      .filter(Boolean).map((g) => ({ scores: g.decisions.map((d) => d.score), loss: g.decisions.reduce((t, d) => t + d.loss, 0), ts: g.ts }));
  const total = rows.length;
  const span = Number.isFinite(last) && last > 0 ? Math.min(last, total) : total;
  const from = total - span;
  const points = [];
  const minRows = source === 'app' ? 5 : 15;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < total; i += 1) {
    for (const v of rows[i].scores) { sum += v; count += 1; }
    if (i >= window) for (const v of rows[i - window].scores) { sum -= v; count -= 1; }
    if (i >= from && i + 1 >= Math.min(window, minRows) && count > 0) points.push({ i: i + 1, value: sum / count, ts: rows[i].ts });
  }
  const shown = rows.slice(from);
  const lost = shown.reduce((t, r) => t + r.loss, 0);
  const values = points.map((p) => p.value);
  const current = values.length ? values.at(-1) : null;
  const start = values.length ? values[0] : null;
  return {
    source, unit, window, points, total, span,
    graded: total,
    current, start,
    change: values.length > 1 ? current - start : null,
    high: values.length ? Math.max(...values) : null,
    low: values.length ? Math.min(...values) : null,
    lostPer100: shown.length ? (lost / shown.length) * 100 : null,
    enough: points.length >= 2,
  };
}

/** The curriculum spots the Coach may teach while it works on the player's leaks. */
export function leakLessonNodes(leaks = []) {
  return [...new Set(leaks.flatMap((leak) => leak.nodeIds))];
}

