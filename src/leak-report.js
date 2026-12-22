/**
 * @module leak-report
 * The "My game" tab's numbers: how much the player has played, their few high-level leaks in plain
 * words, and how close to GTO their recent play has been.
 *
 * Pure code over records the app already keeps (imported hands, trainer hands, graded trainer
 * decisions) and the Coach profile (`coach-profile.js`). No number here is invented: each leak
 * names its sample, and each chart point is a rate over real decisions or hands.
 */
import { buildPersonalGraph, buildSpotFromGraphNode, classifyHandToGraphEvents } from './knowledge-graph.js';
import { updateSpot } from './game.js';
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

// Imported cash hands are judged one decision at a time. A player's overall VPIP,
// aggression factor or showdown rate cannot establish a mistake on any particular street.
const REVIEW = {
  opening: ['Which hands can you open?', 'Compare the same hand from early and late position. Count the players still to act.'],
  blinds: ['When is your big blind worth defending?', 'Check the price to call, then see how the opener’s position changes your decision.'],
  'three-bet': ['Call or 3-bet against an open?', 'Compare the opener’s range with the hands that will continue against a raise.'],
  'vs-three-bet': ['What should you continue against a 3-bet?', 'Check the extra chips you owe and who will act last after the flop.'],
  'flop-betting': ['Which flops should you bet?', 'Look for worse hands that call and better hands that fold.'],
  'flop-defense': ['Can you continue against this flop bet?', 'Compare the price with your draws and the hands you already beat.'],
  turn: ['Is this turn worth a second bet?', 'Check which flop calls improved and which can fold to another bet.'],
};

/** Misses at one spot before My game calls it a leak instead of a spot to review. */
const SOLID_MISSES = 10;
const DID = { fold: 'folds', passive: 'calls or checks', agg: 'bets or raises' };

/** What most of the misses at a spot were, or '' when they split. */
function missLean(misses) {
  const n = new Map();
  for (const { did } of misses) if (DID[did]) n.set(did, (n.get(did) ?? 0) + 1);
  const [did, count] = [...n].sort((a, b) => b[1] - a[1])[0] ?? [];
  return misses.length >= 3 && count * 3 >= misses.length * 2 ? DID[did] : '';
}

export function uploadedReviews(uploaded, grades) {
  const groups = new Map();
  for (const hand of uploaded) {
    for (const d of grades.get(handKey(hand))?.decisions ?? []) {
      const theme = THEME_OF.get(d.nodeId);
      if (!theme || !REVIEW[theme.id]) continue;
      const group = groups.get(d.nodeId) ?? { theme, n: 0, misses: [], estimates: 0 };
      group.n++;
      if (d.estimate) group.estimates++;
      if (d.miss) group.misses.push({ key: handKey(hand), score: d.score, did: d.did });
      groups.set(d.nodeId, group);
    }
  }
  const ranked = [...groups].map(([nodeId, { theme, n, misses, estimates }]) => {
    const [headline, why] = REVIEW[theme.id];
    const lean = missLean(misses);
    const detail = misses.length ? `${misses.length} of ${n} ${n === 1 ? 'decision' : 'decisions'} worth reviewing${lean ? `, mostly ${lean}` : ''}`
      : `${n} ${n === 1 ? 'decision' : 'decisions'} · No clear misses`;
    return {
      id: theme.id, nodeIds: [nodeId], title: theme.title, headline, why,
      evidence: `${detail} · ${estimates ? estimates + (estimates === 1 ? ' estimate' : ' estimates') : 'Solver matched'}`,
      // Mostly estimates, or only a handful of misses: a place to look first, not a diagnosis.
      tentative: estimates * 2 > n || misses.length < SOLID_MISSES,
      reviewKeys: misses.sort((a, b) => a.score - b.score).map((m) => m.key),
      score: misses.reduce((total, m) => total + 1 + (100 - m.score) / 100, 0),
      practice: !misses.length, n,
    };
  }).sort((a, b) => b.score - a.score || b.n - a.n);
  // One topic per theme, or a single practice suggestion when no pattern stands out.
  return ranked.filter((r, i) => !i || (r.score && ranked.findIndex((v) => v.id === r.id) === i));
}

/** Trainer recommendations use the curriculum as a rough frequency reference. */
export function highLevelLeaks(profile, sources = {}) {
  const { app, drills } = playSources(sources);
  const graph = buildPersonalGraph(drills, app);
  const themes = new Map();
  const theme = (t) => themes.get(t.id) ?? themes.set(t.id, { theme: t, score: 0, nodes: [], nodeBucket: {}, votes: {}, evidence: [] }).get(t.id);

  for (const leak of profile?.leaks ?? []) {
    if (!leak.reasons.some((r) => ['trainer', 'mistakes', 'hands'].includes(r.source))) continue;
    const t = THEME_OF.get(leak.nodeId);
    if (!t) continue;
    const entry = theme(t);
    entry.score += leak.score;
    entry.nodes.push(leak.nodeId);
    const gap = mixGap(graph.nodeStats[leak.nodeId]);
    const stat = graph.nodeStats[leak.nodeId];
    const node = profile.nodes?.find((n) => n.id === leak.nodeId);
    if (gap && stat?.status === 'leak' && node?.drills?.accuracy < 65 && node.drills.n >= 4) {
      entry.votes[gap.bucket] = (entry.votes[gap.bucket] ?? 0) + gap.gap;
      entry.nodeBucket[leak.nodeId] = gap.bucket;
    }
    if (node?.drills?.n >= 4 && node.drills.accuracy < 65) {
      entry.evidence.push({ weight: node.drills.n, bucket: entry.nodeBucket[leak.nodeId], text: `${node.drills.accuracy}% of ${node.drills.n} trainer decisions matched the strategy.` });
    }
  }
  return [...themes.values()]
    .filter((entry) => entry.evidence.length || entry.nodes.some((id) => profile.examples?.mistakesByNode?.get(id)?.length))
    .map((entry) => {
      const bucket = Object.entries(entry.votes).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      const [headline, why] = bucket ? entry.theme.too[bucket]
        : [`Review your ${lower(entry.theme.title)} decisions.`, 'Mistakes here repeat in many hands, so they add up fast.'];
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

// Only score supported cash decisions recorded at the time of action. Legacy uploads
// can still inform frequency summaries, but need a fresh import for decision scores.
export function handDecisions(hand = {}) {
  if (hand.tournament || !Array.isArray(hand.decisions)) return [];
  return classifyHandToGraphEvents(hand);
}

const BOARD_CARDS = { preflop: 0, flop: 3, turn: 4, river: 5 };

// Share the replay between Coach and grading. Reject invalid seats or cards rather
// than accepting the editor's automatic replacements. Ranges and bet sizes are modeled.
export function spotForHand(nodeId, hand = {}) {
  const decision = handDecisions(hand).find((event) => event.nodeId === nodeId)?.decision;
  if (!decision) return null;
  const { stackDepth, effectiveStack, pot, toCall, heroCommitted, opponentPosition } = decision;
  const { players, heroPosition, heroCards } = hand;
  if (!(stackDepth >= 1 && stackDepth <= 1000 && effectiveStack > toCall && effectiveStack <= stackDepth
    && pot >= 0.5 && pot <= 2000 && toCall >= 0 && toCall <= pot)) return null;
  const base = buildSpotFromGraphNode(nodeId);
  const board = (hand.board ?? []).slice(0, BOARD_CARDS[base.street]);
  if (heroCards?.length !== 2 || board.length !== BOARD_CARDS[base.street]) return null;
  const spot = updateSpot(base, { heroCards, board, players, heroPosition, opponentPosition, stackDepth, effectiveStack, pot, toCall });
  if (spot.players !== players || spot.heroPosition !== heroPosition || spot.opponentPosition !== opponentPosition
    || spot.heroCards.join() !== heroCards.join() || spot.board.join() !== board.join()) return null;
  const title = `${heroPosition} · ${THEME_OF.get(nodeId).title}`;
  const description = decision.kind === 'open' ? `Folded to ${heroPosition}`
    : `${heroPosition} vs ${opponentPosition} · ${spot.street} · Pot ${pot} BB`;
  return { ...spot, title, shortLabel: title, description, importedDecision: true, decisionKind: decision.kind, heroCommitted, activePositions: [heroPosition, opponentPosition] };
}

const AGG = (id) => !['fold', 'check', 'call'].includes(id);

/** The strategy's action that stands for what the hero did; a raise takes the strategy's main size. */
function chosenAction(actions, bucket) {
  const live = actions.filter((a) => !a.offTree);
  if (bucket === 'fold') return live.find((a) => a.id === 'fold');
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
 * @returns {{ key: string, ts: number|null, decisions: {nodeId, did, score, loss, pot, estimate}[] }}
 */
export function gradeHand(hand, { spotFor, solve, tone }) {
  const decisions = [];
  for (const { nodeId, bucket, decision } of handDecisions(hand)) {
    let spot = null;
    try { spot = spotFor(nodeId, hand); } catch { spot = null; }
    const result = spot && solve(spot);
    if (result?.solverMeta?.gradeWarning) continue;
    const action = decision.jam ? result?.actions?.find((a) => a.id === 'all-in' && !a.offTree)
      : result?.actions?.length ? chosenAction(result.actions, bucket) : null;
    if (!action) continue;
    const { loss, tone: grade } = tone(action, result.actions);
    // Without EV to compare, the grade stands in, as for trainer decisions.
    const score = action.evModel ? (grade === 'good' ? 100 : grade === 'mixed' ? 50 : 0) : decisionScore(loss, spot.pot);
    decisions.push({ nodeId, did: bucket, miss: grade === 'miss', score: Math.round(score * 10) / 10, loss: Math.round((loss || 0) * 100) / 100, pot: spot.pot, estimate: !result.exact || Boolean(result.solverMeta?.estimatedTree) });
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
      .filter((g) => g?.decisions?.length).map((g) => ({ estimates: g.decisions.filter((d) => d.estimate).length, scores: g.decisions.map((d) => d.score), loss: g.decisions.reduce((t, d) => t + d.loss, 0), ts: g.ts }));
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
    scored: shown.reduce((n, r) => n + r.scores.length, 0),
    estimates: shown.reduce((n, r) => n + (r.estimates ?? 0), 0),
    current, start,
    change: values.length > 1 ? current - start : null,
    high: values.length ? Math.max(...values) : null,
    low: values.length ? Math.min(...values) : null,
    lostPer100: shown.length ? (lost / shown.length) * 100 : null,
    enough: points.length > 0,
  };
}

/** The curriculum spots the Coach may teach while it works on the player's leaks. */
export function leakLessonNodes(leaks = []) {
  return [...new Set(leaks.flatMap((leak) => leak.nodeIds))];
}

