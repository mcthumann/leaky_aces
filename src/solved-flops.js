// Pre-solved heads-up flops: TexasSolver solves of every BTN vs BB flop and of 200 flops each for
// CO vs BB, SB vs BB and the big blind's 3-bet pot against the button, published by
// github.com/RazHadas/rangelab (MIT) and converted by tools/solved-flops/build.mjs. The preflop
// ranges behind them come from the same GTOpen 6-max 100bb solve as the app's preflop charts.
//
// One file per set of board ranks, fetched when a hand could reach one of its flops. Once a flop
// is loaded:
// - balanced opponents play the flop from the solve (villainActionMix in simulation.js), so the
//   range replay (range-recap.js) rebuilds their flop range from solved frequencies, and the
//   player's own perceived range is read the same way;
// - the hero's flop decision is graded against the solve (solvedFlopRecord, a solver provider).
// Anything outside the solved tree (other seats or lines, multiway pots, a flop lead by the
// preflop caller, overbets, unloaded data) returns null and the app's own models take over.
import { legalActions } from './game.js';
import { RANKS } from './ranges.js';

export const SOLVED_FLOPS_URL = './data/solved-flops/';
const CACHE_SIZE = 96; // flops kept in memory (a file holds every spot's flops for one set of board ranks)
// The app's two bet buttons (33% and 75% of the pot) stand for the solve's small and large bet
// (about 36% and 73%). A bet between them blends the two lines; up to 1.5x pot counts as large.
const SMALL = 0.33;
const LARGE = 0.75;
const MAX_BET = 1.5;
const POT_TOLERANCE = 0.25;
const STACK_TOLERANCE = 0.2;

let loader = null;
let onLoad = null;
let index = null;
let indexLoad = null;
const boardKeys = new Map(); // spot -> Map(normalized board -> solved board)
const flops = new Map(); // `${spot}/${board}` -> data, most recent last
const pending = new Map();

const SUIT_ORDER = 'shdc';
const PERMS = (() => {
  const out = [];
  const walk = (prefix, rest) => {
    if (!rest.length) { out.push(Object.fromEntries([...SUIT_ORDER].map((s, i) => [s, prefix[i]]))); return; }
    rest.forEach((s, i) => walk([...prefix, s], [...rest.slice(0, i), ...rest.slice(i + 1)]));
  };
  walk([], [...SUIT_ORDER]);
  return out;
})();
const cardOrder = (c) => RANKS.indexOf(c[0]) * 4 + SUIT_ORDER.indexOf(c[1]);
const normalize = (cards) => [...cards].sort((a, b) => cardOrder(a) - cardOrder(b)).join('');
const comboKey = (a, b) => (cardOrder(a) < cardOrder(b) ? a + b : b + a);
const round2 = (n) => Math.round(n * 100) / 100;

/**
 * `load(path)` resolves a parsed JSON object for a path under data/solved-flops/ ('index.json',
 * 'flops/953.json'). `loaded` is called after each file arrives.
 */
export function configureSolvedFlops({ load = null, loaded = null } = {}) {
  loader = load;
  onLoad = loaded;
  index = null;
  indexLoad = null;
  boardKeys.clear();
  flops.clear();
  pending.clear();
}

/** Browser loader: fetch a JSON file under `base`. */
export function fetchSolvedFlopFile(base = SOLVED_FLOPS_URL) {
  return async (path) => {
    const response = await fetch(new URL(path, new URL(base, globalThis.location?.href)));
    if (!response.ok) throw new Error(`Solved flop unavailable: ${path}`);
    return response.json();
  };
}

function setIndex(value) {
  index = value;
  boardKeys.clear();
  for (const [id, spot] of Object.entries(value?.spots ?? {})) {
    boardKeys.set(id, new Map(spot.boards.map((b) => [normalize(b.match(/../g)), b])));
  }
}

function loadIndex() {
  if (index) return Promise.resolve(index);
  if (!loader) return Promise.resolve(null);
  indexLoad ??= Promise.resolve(loader('index.json')).then((value) => { setIndex(value); return index; })
    .catch(() => { indexLoad = null; return null; });
  return indexLoad;
}

/** Test hook: install an index and flops directly. */
export function installSolvedFlops(indexValue, flopList = []) {
  setIndex(indexValue);
  for (const f of flopList) remember(`${f.spot}/${f.b}`, f);
}

function remember(key, data) {
  flops.delete(key);
  flops.set(key, data);
  while (flops.size > CACHE_SIZE) flops.delete(flops.keys().next().value);
}

function cached(key) {
  const data = flops.get(key);
  if (data) remember(key, data);
  return data ?? null;
}

/** The solved board and suit relabelling for these three cards, or null. */
function mapBoard(spotId, board) {
  const keys = boardKeys.get(spotId);
  if (!keys || board?.length !== 3) return null;
  for (const perm of PERMS) {
    const solved = keys.get(normalize(board.map((c) => c[0] + perm[c[1]])));
    if (solved) return { board: solved, perm };
  }
  return null;
}

// Flops are stored one file per set of distinct board ranks: every solved A-K-7 flop of every spot
// in flops/AK7.json, every K-K-7 and K-7-7 flop in flops/K7.json.
const rankKey = (board) => [...new Set(board.match(/../g).map((c) => c[0]))]
  .sort((a, b) => RANKS.indexOf(a) - RANKS.indexOf(b)).join('');

function requestFlop(spotId, board) {
  const key = `${spotId}/${board}`;
  if (flops.has(key)) return Promise.resolve(flops.get(key));
  if (!loader) return Promise.resolve(null);
  const file = `flops/${rankKey(board)}.json`;
  if (!pending.has(file)) {
    pending.set(file, Promise.resolve(loader(file))
      .then((data) => {
        if (!Array.isArray(data?.flops)) throw new Error('Unexpected flop file');
        for (const f of data.flops) if (f?.spot && f?.b && f?.n && f?.H) remember(`${f.spot}/${f.b}`, f);
        try { onLoad?.(); } catch { /* the app's redraw is best effort */ }
      })
      .catch(() => {})
      .finally(() => pending.delete(file)));
  }
  return pending.get(file).then(() => flops.get(key) ?? null);
}

// ---------- which solved spot a hand is in ----------

const ACTIONS = new Set(['bet', 'raise', 'call', 'check', 'fold']);

/** The solved spot id for the two seats left in a hand after preflop, or null. */
function spotOfHand(hand) {
  if (!index || (hand.players ?? 6) < 6) return null;
  const pre = hand.log.filter((e) => e.street === 'preflop' && ACTIONS.has(e.type));
  const live = hand.seats.filter((s) => !s.folded).map((s) => s.position);
  if (live.length !== 2) return null;
  const raisers = pre.filter((e) => e.type === 'raise' || e.type === 'bet').map((e) => e.position);
  const firstRaise = pre.findIndex((e) => e.type === 'raise' || e.type === 'bet');
  if (firstRaise < 0 || pre.slice(0, firstRaise).some((e) => e.type !== 'fold')) return null; // limped pot
  // Only the two seats left may have put chips in voluntarily.
  if (pre.some((e) => (e.type === 'call' || e.type === 'raise') && !live.includes(e.position))) return null;
  for (const [id, spot] of Object.entries(index.spots)) {
    if (!live.includes(spot.ip) || !live.includes(spot.oop)) continue;
    const want = spot.threeBet ? [spot.opener, spot.opener === spot.ip ? spot.oop : spot.ip] : [spot.opener];
    if (raisers.join() === want.join()) return id;
  }
  return null;
}

function flopDeal(hand) {
  return hand.log.find((e) => e.street === 'flop' && e.type === 'deal');
}

/** Flop data and board mapping for the hand if its spot is solved and the flop file is loaded. */
function handFlop(hand) {
  if (hand.street !== 'flop' || hand.board?.length !== 3) return null;
  const spotId = spotOfHand(hand);
  if (!spotId) return null;
  const spot = index.spots[spotId];
  const deal = flopDeal(hand);
  if (!deal || Math.abs(deal.pot - spot.pot) > spot.pot * POT_TOLERANCE) return null;
  const pair = hand.seats.filter((s) => !s.folded);
  const stackAtFlop = Math.min(...pair.map((s) => s.stack + s.committed));
  if (Math.abs(stackAtFlop - spot.stack) > spot.stack * STACK_TOLERANCE) return null;
  const mapped = mapBoard(spotId, hand.board);
  if (!mapped) return null;
  const data = cached(`${spotId}/${mapped.board}`);
  return data ? { spotId, spot, data, ...mapped } : null;
}

const wagerOf = (a) => (/^(BET|RAISE) /.test(a) ? +a.split(' ')[1] : null);
const join = (path, a) => (path ? `${path}/${a}` : a);

/** Walk the flop actions so far through the solved tree: [[path, weight]] or null. */
function solvedPaths(data, entries, oopFirst) {
  let paths = [['', 1]];
  const rootMissing = !data.n[''];
  for (const entry of entries) {
    const next = [];
    for (const [path, w] of paths) {
      const node = path === '' && rootMissing ? { a: ['CHECK'] } : data.n[path];
      if (!node) continue;
      if (path === '' && entry.position !== oopFirst) return null;
      if (entry.type === 'check') { if (node.a.includes('CHECK')) next.push([join(path, 'CHECK'), w]); continue; }
      if (entry.type === 'call' || entry.type === 'fold') return [];
      if (entry.type === 'raise') {
        const raise = node.a.find((a) => a.startsWith('RAISE '));
        if (raise) next.push([join(path, raise), w]);
        continue;
      }
      // a bet: blend the solve's bet sizes by where it falls between the app's 33% and 75%
      const bets = node.a.filter((a) => a.startsWith('BET ')).sort((x, y) => wagerOf(x) - wagerOf(y));
      const before = entry.pot - entry.amount;
      const f = before > 0 ? entry.amount / before : Infinity;
      if (!bets.length || !(f <= MAX_BET)) continue;
      if (bets.length === 1) { next.push([join(path, bets[0]), w]); continue; }
      // the app's own sizes round to cents, so within 2% of the pot counts as that size
      const near = (x) => Math.abs(f - x) <= 0.02;
      const t = near(SMALL) ? 0 : near(LARGE) ? 1 : Math.max(0, Math.min(1, (f - SMALL) / (LARGE - SMALL)));
      if (t < 1) next.push([join(path, bets[0]), w * (1 - t)]);
      if (t > 0) next.push([join(path, bets.at(-1)), w * t]);
    }
    if (!next.length) return null;
    paths = next;
  }
  return paths;
}

/**
 * A reference to the solved decision `seat` faces now in a live simulator hand, or null. Plain
 * JSON (spot, board, suit map, paths) so decision records can be stored; the flop data rides along
 * as a hidden property so a range replay later in the hand reads the same numbers.
 */
export function solvedFlopRef(hand, seat) {
  try {
    const flop = handFlop(hand);
    if (!flop) return null;
    const side = seat.position === flop.spot.ip ? 0 : seat.position === flop.spot.oop ? 1 : -1;
    if (side < 0) return null;
    const entries = hand.log.filter((e) => e.street === 'flop' && ACTIONS.has(e.type));
    const paths = solvedPaths(flop.data, entries, flop.spot.oop);
    if (!paths?.length) return null;
    // The preflop caller never leads in these solves: its first flop action is always a check.
    const forced = paths.length === 1 && paths[0][0] === '' && !flop.data.n[''];
    const live = forced ? (side === 1 ? paths : []) : paths.filter(([p]) => flop.data.n[p]?.p === side);
    const total = live.reduce((s, [, w]) => s + w, 0);
    if (!(total > 0)) return null;
    const ref = {
      spot: flop.spotId, board: flop.board, cards: [...hand.board], perm: flop.perm, side,
      paths: live.map(([p, w]) => [p, w / total]),
      ...(forced ? { forcedCheck: true } : {}),
    };
    Object.defineProperty(ref, 'data', { value: flop.data, enumerable: false });
    return ref;
  } catch {
    return null;
  }
}

function refData(ref) {
  return ref?.data ?? (ref ? cached(`${ref.spot}/${ref.board}`) : null);
}

// Stored per hand (tools/solved-flops/build.mjs): strategy percents as characters (code point
// 0x20 + value), all but the last action, which is what is left of 100; EV losses as characters,
// 0 for none, else 1 + the loss in steps.
function decodeStrategy(s, i, k) {
  const f = [];
  for (let j = 0; j < k - 1; j += 1) f.push(s.charCodeAt(i * (k - 1) + j) - 0x20);
  f.push(Math.max(0, 100 - f.reduce((sum, x) => sum + x, 0)));
  return f;
}
function decodeLoss(e, i, k) {
  const out = [];
  for (let j = 0; j < k; j += 1) out.push(e.charCodeAt(i * k + j) - 0x21);
  return out;
}

const handMaps = new WeakMap();
function handIndex(data, h) {
  if (!handMaps.has(data)) handMaps.set(data, []);
  const maps = handMaps.get(data);
  if (!maps[h]) {
    const list = data.H[h];
    const m = new Map();
    for (let i = 0; i * 4 < list.length; i += 1) m.set(comboKey(list.slice(i * 4, i * 4 + 2), list.slice(i * 4 + 2, i * 4 + 4)), i);
    maps[h] = m;
  }
  return maps[h];
}

/** Per path: { node, path, w, f: [percent per action], loss: [BB per action] | null } for a hand. */
function handRows(ref, cards) {
  const data = refData(ref);
  if (!data || cards?.length !== 2) return null;
  const [a, b] = cards.map((c) => c[0] + ref.perm[c[1]]);
  const step = index?.evStepBB ?? 0.05;
  const rows = [];
  for (const [path, w] of ref.paths) {
    const node = data.n[path];
    if (!node || node.p !== ref.side) return null;
    const i = handIndex(data, node.h).get(comboKey(a, b));
    if (i === undefined) return null; // not in the solved range: the app's own model decides
    const k = node.a.length;
    const f = decodeStrategy(node.s, i, k);
    const e = node.e ? decodeLoss(node.e, i, k) : null;
    rows.push({ node, path, w, f, loss: e && e.every((x) => x >= 0) ? e.map((x) => x * step) : null });
  }
  return rows.length ? rows : null;
}

/**
 * The solved flop policy for a hand as the simulator's action mix: [{ type, to?, weight }], or
 * null to fall back. Bets use the app's 33% and 75% sizes; raises keep the solve's raise-to
 * multiple of the bet faced. `table` is { pot, currentBet, stackTotal } at the decision.
 */
export function solvedFlopMix(ref, cards, { pot, currentBet, stackTotal }) {
  if (ref?.forcedCheck) return refData(ref) ? [{ type: 'check', weight: 1 }] : null;
  const rows = handRows(ref, cards);
  if (!rows) return null;
  const sizeTo = (to) => (to >= stackTotal * 0.4 ? stackTotal : round2(to));
  const out = [];
  const add = (type, to, weight) => {
    if (!(weight > 0)) return;
    const same = out.find((x) => x.type === type && x.to === to);
    if (same) same.weight += weight;
    else out.push(to === undefined ? { type, weight } : { type, to, weight });
  };
  for (const { node, path, w, f } of rows) {
    const sum = f.reduce((s, x) => s + x, 0);
    if (!(sum > 0)) return null;
    const bets = node.a.filter((a) => a.startsWith('BET ')).sort((x, y) => wagerOf(x) - wagerOf(y));
    const faced = wagerOf(path.split('/').at(-1) ?? '');
    node.a.forEach((a, j) => {
      const weight = (w * f[j]) / sum;
      if (a === 'CHECK') add('check', undefined, weight);
      else if (a === 'CALL') add('call', undefined, weight);
      else if (a === 'FOLD') add('fold', undefined, weight);
      else if (a.startsWith('BET ')) add('raise', sizeTo(pot * (bets.length > 1 && a === bets[0] ? SMALL : bets.length > 1 ? LARGE : wagerOf(a) / pot)), weight);
      else if (a.startsWith('RAISE ') && faced) add('raise', sizeTo(currentBet * (wagerOf(a) / faced)), weight);
      else add('fold', undefined, weight);
    });
  }
  return out;
}

// ---------- the hero's decision: a solver provider ----------

function rounded(values) {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (!(total > 0)) return null;
  const tenths = values.map((value) => Math.round((value / total) * 1000));
  tenths[tenths.indexOf(Math.max(...tenths))] += 1000 - tenths.reduce((sum, value) => sum + value, 0);
  return tenths.map((value) => value / 10);
}

const sameCards = (a, b) => a?.length === b?.length && a.every((c) => b.includes(c));

/**
 * A solver record for the hero's flop decision in a live hand (state.solvedFlop from toSpot),
 * in the router's shape: one entry per legal action with frequency and EV. EVs are relative to
 * checking (or folding when facing a bet). An all-in the solve never used is marked off-tree.
 */
export function solvedFlopRecord(state, legal = legalActions(state)) {
  const ref = state?.solvedFlop;
  if (!ref || ref.forcedCheck || state.street !== 'flop' || !sameCards(ref.cards, state.board)) return null;
  const rows = handRows(ref, state.heroCards);
  if (!rows || rows.some((r) => !r.loss)) return null;
  const facing = (state.toCall ?? 0) > 0;
  const kinds = { CHECK: 'check', CALL: 'call', FOLD: 'fold' };
  // frequencies and EVs per app action id, blended over the paths
  const freq = {};
  const ev = {};
  for (const { node, w, f, loss } of rows) {
    if (facing !== node.a.includes('FOLD')) return null;
    const sum = f.reduce((s, x) => s + x, 0);
    if (!(sum > 0)) return null;
    const bets = node.a.filter((a) => a.startsWith('BET ')).sort((x, y) => wagerOf(x) - wagerOf(y));
    const base = loss[node.a.indexOf(facing ? 'FOLD' : 'CHECK')];
    node.a.forEach((a, j) => {
      const id = kinds[a] ?? (a.startsWith('RAISE ') ? 'raise' : a === bets[0] ? 'bet-small' : 'bet-large');
      freq[id] = (freq[id] ?? 0) + (w * f[j]) / sum;
      ev[id] = (ev[id] ?? 0) + w * (base - loss[j]);
    });
  }
  const ids = legal.map((a) => a.id);
  if (Object.entries(freq).some(([id, x]) => x > 0.0005 && !ids.includes(id))) return null;
  if (ids.some((id) => id !== 'all-in' && ev[id] === undefined)) return null;
  const frequencies = rounded(legal.map((a) => freq[a.id] ?? 0));
  if (!frequencies) return null;
  const worst = Math.min(...Object.values(ev));
  const data = refData(ref);
  return {
    actions: legal.map((a, i) => (a.id in ev
      ? { id: a.id, size: a.size, frequency: frequencies[i], ev: round2(ev[a.id]) }
      : { id: a.id, size: a.size, frequency: frequencies[i], ev: round2(worst), offTree: true })),
    evBaseline: facing ? 'fold' : 'check',
    source: 'Flop solve · TexasSolver',
    solverOrigin: 'verified',
    solverMeta: {
      algorithm: 'CFR flop solve, precomputed',
      engine: 'TexasSolver, solved by github.com/RazHadas/rangelab (MIT)',
      exploitabilityPct: Math.round((data?.x ?? NaN) * 100) / 100,
      street: 'flop',
      tree: { flop: ['33%, 75%', 'raises'], spot: ref.spot },
      ...(rows.length > 1 ? { projectedWagers: true } : {}),
    },
  };
}

// ---------- loading ----------

/**
 * Starts loading the flop this hand will deal (the top three cards of its deck) for each solved
 * spot the hero's seat can be in. Call it once when a hand is dealt; nothing waits on it.
 */
export function prefetchSolvedFlops(hand) {
  return solvedFlopsFor(hand);
}

/** Like prefetchSolvedFlops, resolving once the files arrive or `timeoutMs` passes. */
export function solvedFlopsFor(hand, timeoutMs = Infinity) {
  if (!loader) return Promise.resolve(false);
  const board = hand.board?.length >= 3 ? hand.board.slice(0, 3) : hand.deck?.slice(-3);
  if (board?.length !== 3) return Promise.resolve(false);
  const job = loadIndex().then((idx) => {
    if (!idx) return false;
    const jobs = [];
    for (const [id, spot] of Object.entries(idx.spots)) {
      if (hand.heroPosition !== spot.ip && hand.heroPosition !== spot.oop) continue;
      const mapped = mapBoard(id, board);
      if (mapped) jobs.push(requestFlop(id, mapped.board));
    }
    return Promise.all(jobs).then((list) => list.some(Boolean));
  });
  if (!Number.isFinite(timeoutMs)) return job;
  return Promise.race([job, new Promise((resolve) => setTimeout(() => resolve(false), timeoutMs))]);
}

/** True when every flop file the hand's current or coming flop needs is already in memory. */
export function solvedFlopsLoaded(hand) {
  if (!index) return false;
  const board = hand.board?.length >= 3 ? hand.board.slice(0, 3) : hand.deck?.slice(-3);
  const spotId = spotOfHand(hand);
  if (!spotId) return true; // not a solved spot: nothing to wait for
  const mapped = mapBoard(spotId, board);
  return !mapped || flops.has(`${spotId}/${mapped.board}`);
}
