// Rebuild the small turn/river drill library with the bundled b-inary DCFR solver.
// Run from the repo root with node tools/build-fifty-postflop.mjs.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { updateSpot } from '../src/game.js';
import { buildSolveRequest, comboRangeString, solveWith, wasmRunner, rangeString } from '../src/real-solver.js';
import { fiftyBase } from '../src/fifty-postflop.js';

const wasm = await readFile('solver/rangelab_solver.wasm');
const run = wasmRunner((await WebAssembly.instantiate(wasm, {})).instance);
const library = {
  engine: 'b-inary/postflop-solver DCFR',
  wasmSha256: createHash('sha256').update(wasm).digest('hex'),
  stackDepth: 100, players: 6, rakeRate: 0, spots: [],
};
for (const id of ['river-bluff-catch', 'river-thin-value', 'turn-overcard-barrel', 'turn-draw-probe']) {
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
  const { hero_hand, ...tree } = request;
  library.spots.push({ id, tree, hands });
  console.log(id, Object.keys(hands).length);
}
await writeFile('data/solver-packs/fifty-postflop.json', JSON.stringify(library) + '\n');
