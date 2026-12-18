// Converts the pre-solved flops of RazHadas/rangelab (MIT; TexasSolver output) into the files
// src/solved-flops.js reads: data/solved-flops/index.json, and one JSON file per set of distinct
// board ranks (flops/AK7.json holds every solved A-K-7 flop of every spot, flops/K7.json every
// K-K-7 and K-7-7 flop: { flops: [...] }), which keeps the file count under 400 (the Leaky Aces
// link holds at most 512 files) and a hand's download to one file.
//
//   git clone --depth 1 https://github.com/RazHadas/rangelab.git /tmp/razhadas-rangelab
//   node tools/solved-flops/build.mjs /tmp/razhadas-rangelab [commit]
//
// Strategies are kept as solved (whole percents per combo). EVs are stored as each action's loss
// against the hand's best action, in steps of 0.05 BB.
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const [source, commit = 'unknown'] = process.argv.slice(2);
if (!source) {
  console.error('Usage: node tools/solved-flops/build.mjs <path to a RazHadas/rangelab checkout> [commit]');
  process.exit(1);
}
const out = new URL('../../data/solved-flops/', import.meta.url);
const EV_STEP = 5; // centi-BB per stored step (0.05 BB)

// Each solved spot: the seats, who opened, and whether the big blind 3-bet. ip/oop as in the data.
const SPOTS = {
  BTN_BB: { ip: 'BTN', oop: 'BB', opener: 'BTN', threeBet: false },
  CO_BB: { ip: 'CO', oop: 'BB', opener: 'CO', threeBet: false },
  SB_BB: { ip: 'BB', oop: 'SB', opener: 'SB', threeBet: false },
  BTN_BB_3B: { ip: 'BTN', oop: 'BB', opener: 'BTN', threeBet: true },
};

const action = (a) => a.replace(/ (\d+(?:\.\d+)?)$/, (_, n) => ` ${+n}`);
const path = (p) => p.split('/').filter(Boolean).map(action).join('/');

// Per hand, a node stores its strategy as one character per action except the last (the last is
// what is left of 100%), and its EV losses as one character per action: 0 when the solver wrote
// none, else 1 + the loss in 0.05 BB steps. Character = code point 0x20 + value. Plain JSON, since
// the app's hosting serves .json but not .gz; servers usually compress it on the way.
const chars = (values) => values.map((v) => String.fromCodePoint(0x20 + v)).join('');
function compact(raw) {
  const n = {};
  for (const [key, node] of Object.entries(raw.n)) {
    const k = node.a.length;
    const rec = { a: node.a.map(action), p: node.p, h: node.h, s: chars(node.s.filter((_, i) => i % k !== k - 1)) };
    if (node.e) rec.e = chars(node.e.map((x) => (x < 0 ? 0 : 1 + Math.min(20000, Math.round(x / EV_STEP)))));
    n[path(key)] = rec;
  }
  return { b: raw.b, spot: raw.spot, pot: raw.pot, stack: raw.stack, x: Number(raw.exploit), H: raw.H, n };
}

await rm(out, { recursive: true, force: true });
const index = {
  source: 'https://github.com/RazHadas/rangelab (app/post)',
  sourceCommit: commit,
  license: 'MIT (c) 2026 Raz Hadas',
  engine: 'TexasSolver (https://github.com/bupticybee/TexasSolver), run offline by the source project',
  preflop: 'GTOpen 6-max 100bb preflop solve',
  evStepBB: EV_STEP / 100,
  spots: {},
};
// The board's distinct ranks, high to low: K-7-2 -> 'K72'; K-K-7 and K-7-7 share 'K7'; K-K-K is 'K'.
const rankKey = (board) => [...new Set(board.match(/../g).map((c) => c[0]))].sort((a, b) => 'AKQJT98765432'.indexOf(a) - 'AKQJT98765432'.indexOf(b)).join('');
const groups = new Map();
for (const [id, meta] of Object.entries(SPOTS)) {
  const dir = join(source, 'app', 'post', id);
  const boards = (await readdir(dir)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
  let pot;
  let stack;
  for (const board of boards) {
    const raw = JSON.parse(await readFile(join(dir, `${board}.json`), 'utf8'));
    if (raw.spot !== id || raw.b !== board) throw new Error(`${id}/${board}: unexpected contents`);
    pot ??= raw.pot;
    stack ??= raw.stack;
    if (raw.pot !== pot || raw.stack !== stack) throw new Error(`${id}/${board}: pot or stack differs from the spot`);
    const key = rankKey(board);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(compact(raw));
  }
  index.spots[id] = { ...meta, pot, stack, boards };
}
await mkdir(new URL('flops/', out), { recursive: true });
let bytes = 0;
for (const [key, flops] of groups) {
  const json = Buffer.from(JSON.stringify({ flops }));
  await writeFile(new URL(`flops/${key}.json`, out), json);
  bytes += json.length;
}
await writeFile(new URL('index.json', out), `${JSON.stringify(index)}\n`);
await copyFile(join(source, 'LICENSE'), new URL('LICENSE.txt', out));
const count = Object.values(index.spots).reduce((n, spot) => n + spot.boards.length, 0);
console.log(`Wrote ${count} flops in ${groups.size} files (${(bytes / 1e6).toFixed(1)} MB) and index.json to data/solved-flops/.`);
