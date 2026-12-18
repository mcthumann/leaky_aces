// Rebuild the small turn/river drill library with the bundled b-inary DCFR solver.
// Run from the repo root with node tools/build-fifty-postflop.mjs [ids...] (all drills by default).
// With ids, only those spots are solved and the others are kept from the current pack. OUT= sets
// the output file, so several ids can be solved in parallel and merged. PICTURES=1 only adds each
// spot's picture (both ranges at the hero's node, for the written reasons) to the current pack.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { updateSpot } from '../src/game.js';
import { buildSolveRequest, comboRangeString, solveWith, wasmRunner, rangeString } from '../src/real-solver.js';
import { fiftyBase, FIFTY_LINES } from '../src/fifty-postflop.js';

const wasm = await readFile('solver/rangelab_solver.wasm');
const run = wasmRunner((await WebAssembly.instantiate(wasm, {})).instance);
const library = {
  engine: 'b-inary/postflop-solver DCFR',
  wasmSha256: createHash('sha256').update(wasm).digest('hex'),
  stackDepth: 100, players: 6, rakeRate: 0, spots: [],
};
const PACK = 'data/solver-packs/fifty-postflop.json';
const LATE = ['river-bluff-catch', 'river-thin-value', 'turn-overcard-barrel', 'turn-draw-probe',
  ...Object.keys(FIFTY_LINES).filter((id) => FIFTY_LINES[id].daily || FIFTY_LINES[id].history)];
/** Both ranges at the hero's node, once per spot (the same for every hero hand). */
function pictureOf(tree, hand) {
  const response = run({ ...tree, hero_hand: hand, picture: true });
  return response.ok ? { actions: response.actions, ...response.picture } : null;
}
if (process.env.PICTURES) {
  const pack = JSON.parse(await readFile(PACK, 'utf8'));
  for (const spot of pack.spots) {
    spot.picture = pictureOf(spot.tree, Object.keys(spot.hands)[0]);
    console.log(spot.id, spot.picture?.hero.hands.length, spot.picture?.villain.hands.length);
  }
  pack.wasmSha256 = library.wasmSha256;
  await writeFile(process.env.OUT || PACK, JSON.stringify(pack) + '\n');
  process.exit(0);
}
const only = process.argv.slice(2);
const kept = only.length ? JSON.parse(await readFile(PACK, 'utf8')).spots.filter((s) => !only.includes(s.id)) : [];
library.spots.push(...kept);
for (const id of only.length ? only : LATE) {
  // The spot as the 50/50 tab deals it: reached by its line, with that line's solved ranges.
  const base = fiftyBase(id);
  const range = base.heroRangeCombos
    ? comboRangeString(base.heroRangeCombos)
    : rangeString(base.heroRange, base.heroPosition, base.heroRangeWeights, base.players);
  const hands = {};
  const cards = base.street === 'turn'
    ? ['As','Kh','Qs','Jh','Ts','9s','8h','7c','6s','5h','4d','3s','2h']
    // A river solve is quick, so try every hand. Only those in the line's range are kept.
    : [...'AKQJT98765432'].flatMap((rank) => [...'shdc'].map((suit) => rank + suit));
  let request;
  for (const [i, a] of cards.entries()) for (const b of cards.slice(i + 1)) {
    if (base.board.includes(a) || base.board.includes(b)) continue;
    const state = updateSpot(base, { heroCards: [a, b] });
    const built = buildSolveRequest(state);
    // Only hands the line's range holds (the solver adds a hand it lacks at a small weight).
    if (built.request.ranges[built.request.hero_player] !== range) continue;
    request = built.request;
    const result = solveWith(run, state);
    if (!result.solverMeta?.converged || result.solverMeta.projectedWagers) continue;
    const { iterations, exploitabilityPct } = result.solverMeta;
    hands[a + b] = { iterations, exploitabilityPct, actions: result.actions };
  }
  const { hero_hand, picture, ...tree } = request;
  library.spots.push({ id, tree, hands, picture: pictureOf(tree, Object.keys(hands)[0]) });
  console.log(id, Object.keys(hands).length);
}
library.spots.sort((a, b) => LATE.indexOf(a.id) - LATE.indexOf(b.id));
await writeFile(process.env.OUT || PACK, JSON.stringify(library) + '\n');
