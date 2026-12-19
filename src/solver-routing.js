import { legalActions } from './game.js';

export const REVIEW_EXPLOITABILITY_TARGET = 0.25;

export function validSolverActions(actions) {
  if (!Array.isArray(actions) || !actions.length) return false;
  const ids = new Set();
  let total = 0;
  for (const action of actions) {
    if (!action || typeof action.id !== 'string' || ids.has(action.id)
      || !Number.isFinite(action.frequency) || action.frequency < 0 || action.frequency > 100
      || !Number.isFinite(action.ev)) return false;
    ids.add(action.id);
    total += action.frequency;
  }
  return Math.abs(total - 100) < 0.001;
}

export function matchesSolverActions(record, legal) {
  if (!validSolverActions(record?.actions) || record.actions.length !== legal.length) return false;
  return legal.every(({ id, size }) => record.actions.some((a) => a.id === id && (a.size === undefined || a.size === size)));
}

/**
 * How far below the best EV an action can sit and still count as part of an equal-EV mix:
 * 0.05 BB, or 1% of the pot in bigger pots. At equilibrium every action a hand mixes has the
 * same EV, so a wider gap means the frequency and the EV disagree (a finite solve, or a branch
 * the opponent rarely reaches, leaves the strategy behind its own EVs).
 */
export function indifferenceBand(pot) {
  return Math.max(0.05, 0.01 * (Number.isFinite(pot) ? pot : 0));
}

/**
 * Frequencies that follow the EVs shown beside them (weird-spots audit, fix 5). Graded actions more
 * than `indifferenceBand(pot)` below the best EV are dropped to 0%; the rest keep their solved
 * proportions. If the solve put (almost) nothing on the actions within the band, the best-EV action
 * takes it all. Off-tree rows and separate EV models keep their frequencies. Returns the same array
 * when nothing moves by more than 0.05 percentage points; otherwise new rows, with the solved
 * frequency kept as `solvedFrequency` on every row that changed.
 */
export function coherentFrequencies(actions, pot) {
  if (!Array.isArray(actions)) return actions;
  const graded = actions.filter((a) => !a.offTree && !a.evModel && Number.isFinite(a.ev) && Number.isFinite(a.frequency));
  if (graded.length < 2) return actions;
  const best = Math.max(...graded.map((a) => a.ev));
  const floor = best - indifferenceBand(pot) - 1e-9;
  const inBand = new Set(graded.filter((a) => a.ev >= floor));
  const fixedTotal = actions.filter((a) => !graded.includes(a)).reduce((sum, a) => sum + (a.frequency || 0), 0);
  const room = Math.max(0, 100 - fixedTotal);
  const bandTotal = [...inBand].reduce((sum, a) => sum + a.frequency, 0);
  const top = graded.reduce((m, a) => (a.ev > m.ev || (a.ev === m.ev && a.frequency > m.frequency) ? a : m));
  const target = actions.map((a) => {
    if (!graded.includes(a)) return a.frequency;
    if (!inBand.has(a)) return 0;
    if (bandTotal < 0.5) return a === top ? room : 0;
    return (a.frequency / bandTotal) * room;
  });
  // Tenths that add up to exactly the room the graded rows had.
  const tenths = target.map((t) => Math.floor(t * 10 + 1e-9));
  const want = Math.round(target.reduce((sum, t) => sum + t, 0) * 10);
  let rem = want - tenths.reduce((sum, t) => sum + t, 0);
  const order = target.map((t, i) => ({ i, frac: t * 10 - tenths[i] })).sort((x, y) => y.frac - x.frac);
  for (let k = 0; rem > 0 && k < order.length; k += 1, rem -= 1) tenths[order[k].i] += 1;
  const next = tenths.map((t) => t / 10);
  if (actions.every((a, i) => Math.abs(a.frequency - next[i]) <= 0.05)) return actions;
  return actions.map((a, i) => (Math.abs(a.frequency - next[i]) <= 0.05 ? a
    : { ...a, frequency: next[i], solvedFrequency: a.solvedFrequency ?? a.frequency }));
}

/** Confidence describes the benchmark for this decision and its configured inputs. */
export function solverConfidence(result) {
  const meta = result.solverMeta;
  if (result.notEvaluated || meta?.unreached) return { bars: 1, reason: 'Not evaluated: no EV was computed for this decision, so it is shown for study only.' };
  if (meta?.headsUpOnly) return { bars: 1, reason: 'Heads-up approximation of a multiway pot: the other players still in the hand are not priced, so it is not graded.' };
  if (result.exploitActive) return { bars: 1, reason: 'Action values were adjusted using an opponent tendency model.' };
  if (result.solverOrigin === 'illustrative' || /illustrative/i.test(result.source ?? '')) {
    return { bars: 1, reason: 'Example strategy with made-up frequencies and EVs.' };
  }
  if (!result.exact) {
    if (meta?.rangeCheckOnly) return { bars: 1, reason: 'This check-only reference uses sampled ranges and estimated continuations.' };
    if (meta?.algorithm === 'GTO-169-Chart') return { bars: 1, reason: 'Frequencies and EVs come from an authored preflop chart.' };
    return { bars: 1, reason: 'This postflop model samples ranges and estimates future betting.' };
  }
  if (result.solverOrigin !== 'verified') {
    return { bars: 2, reason: 'The reference matches this decision. Solver provenance and convergence are unverified.' };
  }
  if (meta?.modeledContinuation && meta.callers?.length) {
    return { bars: 2, reason: 'A GTOpen preflop solve matches this multiway decision. Pots that reach the flop with three or more players are valued at showdown equity, with no postflop betting.' };
  }
  if (meta?.modeledContinuation) {
    return { bars: 2, reason: 'A GTOpen preflop solve matches this decision. Pots that reach the flop are valued by the GTOpen equity-realization model, not a full postflop solve.' };
  }
  if (meta?.projectedWagers) return { bars: 2, reason: 'The solver combined neighboring wager sizes for display.' };
  if (meta?.modeledRanges) return { bars: 2, reason: 'The solver used ranges estimated from the hand’s betting line.' };
  if (meta?.estimatedTree || result.actions?.some((action) => action.offTree || action.evModel || !Number.isFinite(action.size))) {
    return { bars: 2, reason: 'Part of the displayed action tree relies on an estimate or an incomplete match.' };
  }
  const exploitability = meta?.exploitabilityPct;
  if (!Number.isFinite(exploitability) || exploitability < 0) {
    return { bars: 2, reason: 'The solver matched this decision. Convergence data is unavailable.' };
  }
  if (exploitability > REVIEW_EXPLOITABILITY_TARGET) {
    return { bars: 2, reason: `The solve reached ${exploitability}% pot exploitability above the ${REVIEW_EXPLOITABILITY_TARGET}% review target.` };
  }
  if (meta.converged === false) return { bars: 2, reason: `The solve did not reach the ${REVIEW_EXPLOITABILITY_TARGET}% pot exploitability target.` };
  return { bars: 3, reason: `Matching solved tree at ${exploitability}% pot exploitability for the configured ranges and sizes.` };
}

/**
 * Adapters offer synchronous lookup and may prepare a result asynchronously. Registration order
 * breaks ties. Adapters with a lower ceiling cannot displace an already stronger reference.
 */
export function createSolverRouter(adapters) {
  const ordered = adapters.filter(Boolean);

  function bestReference(state) {
    const legal = legalActions(state);
    if (!legal.length) return null;
    let best = null;
    for (const [index, adapter] of ordered.entries()) {
      let record;
      try { record = adapter.lookup(state); } catch { continue; }
      if (!matchesSolverActions(record, legal)) continue;
      const bars = solverConfidence({ ...record, exact: true }).bars;
      if (!best || bars > best.bars) best = { record, index, bars };
      if (bars === 3) break;
    }
    return best;
  }

  const provider = (state) => bestReference(state)?.record ?? null;

  function available(state) {
    const best = bestReference(state);
    return ordered.filter((adapter, index) => {
      if (!adapter.solve) return false;
      try {
        if (!['idle', 'solving'].includes(adapter.status(state).state)) return false;
      } catch { return false; }
      const ceiling = adapter.ceiling ?? 3;
      return !best || ceiling > best.bars || (ceiling === best.bars && index < best.index);
    });
  }

  async function prepare(state, { timeoutMs = Infinity } = {}) {
    const start = Date.now();
    for (const adapter of available(state)) {
      const remaining = timeoutMs - (Date.now() - start);
      if (remaining <= 0) break;
      let timer;
      try {
        const job = adapter.solve(state, { timeoutMs: remaining });
        if (Number.isFinite(remaining)) {
          await Promise.race([job, new Promise((resolve) => { timer = setTimeout(resolve, remaining); })]);
        } else await job;
      } catch { continue; }
      finally { clearTimeout(timer); }
      if (bestReference(state)?.bars === 3) break;
    }
    return provider(state);
  }

  return { provider, prepare, canPrepare: (state) => available(state).length > 0 };
}
