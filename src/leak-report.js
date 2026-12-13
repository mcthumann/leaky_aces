/**
 * @module leak-report
 * The "My game" tab's numbers: how much the player has played, their few high-level leaks in plain
 * words, and how close to GTO their recent play has been.
 *
 * Pure code over records the app already keeps (imported hands, trainer hands, graded trainer
 * decisions) and the Coach profile (`coach-profile.js`). No number here is invented: each leak
 * names its sample, and each chart point is a rate over real decisions or hands.
 */
import { GRAPH_NODES, buildPersonalGraph, classifyHandToGraphEvents } from './knowledge-graph.js';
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
const inStrategy = (drill) => drill.grade === 'strong' || Number(drill.actionFreq) >= 25;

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
// Closeness to GTO over time
// ---------------------------------------------------------------------------------------------

/** The strategy's action mix at a spot, folded into raise/bet, call/check and fold. */
function baseline(nodeId) {
  const node = GRAPH_NODES.find((n) => n.id === nodeId);
  if (!node) return null;
  const mix = { agg: 0, passive: 0, fold: 0 };
  for (const item of node.typicalMix ?? []) {
    if (item.tone === 'fold') mix.fold += item.pct;
    else if (item.tone === 'call' || item.tone === 'check') mix.passive += item.pct;
    else mix.agg += item.pct;
  }
  const total = mix.agg + mix.passive + mix.fold || 1;
  return { agg: mix.agg / total, passive: mix.passive / total, fold: mix.fold / total };
}

/**
 * How close a run of hands played to the strategy's frequencies: for each spot seen at least
 * three times, 100 minus the share of actions that would have to change to match the solver's
 * mix, averaged over spots by how often each came up. Null when no spot has enough hands.
 */
function frequencyCloseness(events) {
  const byNode = new Map();
  for (const ev of events) {
    const counts = byNode.get(ev.nodeId) ?? { agg: 0, passive: 0, fold: 0, n: 0 };
    counts[ev.bucket] += 1;
    counts.n += 1;
    byNode.set(ev.nodeId, counts);
  }
  let total = 0;
  let weight = 0;
  for (const [nodeId, counts] of byNode) {
    const gto = baseline(nodeId);
    if (!gto || counts.n < 3) continue;
    const distance = (Math.abs(counts.agg / counts.n - gto.agg) + Math.abs(counts.passive / counts.n - gto.passive) + Math.abs(counts.fold / counts.n - gto.fold)) / 2;
    total += (1 - distance) * counts.n;
    weight += counts.n;
  }
  return weight ? (total / weight) * 100 : null;
}

export const TREND_WINDOW = { app: 20, uploaded: 50 };

/**
 * A stock-style series of closeness to GTO over the player's last `last` decisions or hands.
 * - `app`: graded trainer decisions; each point is the share of the previous 20 decisions that
 *   the solver also plays (the Coach's "in the strategy").
 * - `uploaded`: imported hands; each point is `frequencyCloseness` over the previous 50 hands.
 * @returns {{ source, unit, window, points: {i, value, ts}[], total, current, start, change, high, low, enough }}
 */
export function gtoTrend(sources = {}, { source = 'app', last = 100 } = {}) {
  const { uploaded, drills } = playSources(sources);
  const window = TREND_WINDOW[source] ?? 20;
  const unit = source === 'app' ? 'decisions' : 'hands';
  const ordered = source === 'app'
    ? [...drills].sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0))
    : [...uploaded].sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0));
  const total = ordered.length;
  const span = Number.isFinite(last) && last > 0 ? Math.min(last, total) : total;
  const from = total - span;
  const points = [];
  if (source === 'app') {
    const ok = ordered.map((d) => (inStrategy(d) ? 1 : 0));
    let sum = 0;
    for (let i = 0; i < total; i += 1) {
      sum += ok[i];
      if (i >= window) sum -= ok[i - window];
      const size = Math.min(i + 1, window);
      if (i >= from && size >= Math.min(window, 5)) points.push({ i: i + 1, value: (sum / size) * 100, ts: ordered[i].ts ?? null });
    }
  } else {
    const events = ordered.map((hand) => classifyHandToGraphEvents(hand));
    for (let i = Math.max(from, 0); i < total; i += 1) {
      const slice = events.slice(Math.max(0, i - window + 1), i + 1).flat();
      if (i + 1 < Math.min(window, 15)) continue;
      const value = frequencyCloseness(slice);
      if (value != null) points.push({ i: i + 1, value, ts: ordered[i].ts ?? null });
    }
  }
  const values = points.map((p) => p.value);
  const current = values.length ? values.at(-1) : null;
  const start = values.length ? values[0] : null;
  return {
    source, unit, window, points, total, span,
    current, start,
    change: values.length > 1 ? current - start : null,
    high: values.length ? Math.max(...values) : null,
    low: values.length ? Math.min(...values) : null,
    enough: points.length >= 2,
  };
}

/** The curriculum spots the Coach may teach while it works on the player's leaks. */
export function leakLessonNodes(leaks = []) {
  return [...new Set(leaks.flatMap((leak) => leak.nodeIds))];
}

