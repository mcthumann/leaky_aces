#!/usr/bin/env node
// Builds src/daily-ranges.js: both players' ranges at each Daily turn and river puzzle (and each
// 50/50 drill line that no puzzle shares), from a full solve of the hand from the flop along its line (solver/examples/
// line_ranges.rs, b-inary/postflop-solver, AGPL-3.0-or-later). Lines that share a flop, seats,
// pot and stack share one solve. Usage:
//   (cd solver && cargo build --release --features native --example line_ranges)
//   node tools/daily-ranges/build.mjs solver/target/release/examples/line_ranges [OUT.js] [ids...]
// With ids, only the solves holding those lines run, and every other range is kept from OUT.js.
// Each solve needs up to about 8 GB of memory and 5 to 20 minutes on four cores.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { DECK } from '../../src/game.js';
import { rangeString } from '../../src/real-solver.js';
import { DAILY_PUZZLE_BANK, buildDailySpot, decodeComboRange, lineHand } from '../../src/daily-puzzles.js';
import { DAILY_RANGES, DAILY_RANGE_TABLE } from '../../src/daily-ranges.js';
import { FIFTY_LINES, fiftyBase } from '../../src/fifty-postflop.js';

const TARGET_PCT = 0.5;
// The flop pack's tree, so the flop play matches the flop puzzles. Each line's own bets are added.
const TREE = { flop: ['33%, 75%', '65%'], turn: ['60%', '65%'], river: ['75%', '65%'] };
const POSTFLOP_ORDER = ['SB', 'BB', 'UTG', 'HJ', 'CO', 'BTN'];
const chips = (bb) => Math.round(bb * 100);
const [engine, out = 'src/daily-ranges.js', ...only] = process.argv.slice(2);
if (!engine) {
  console.error('usage: node tools/daily-ranges/build.mjs LINE_RANGES_BINARY [OUT.js]');
  process.exit(1);
}

// The postflop part of a puzzle's hand as solver actions, with street totals in chips.
function solverLine(hand) {
  const actions = [];
  let committed = {};
  let street = 'preflop';
  let finalStart = 0;
  for (const e of hand.log) {
    if (e.type === 'deal') { street = e.street; committed = {}; finalStart = actions.length; continue; }
    if (street === 'preflop' || !e.position) continue;
    const before = committed[e.position] ?? 0;
    committed[e.position] = Math.round((before + e.amount) * 100) / 100;
    if (e.type === 'check' || e.type === 'call') actions.push({ a: e.type });
    else if (e.type === 'bet' || e.type === 'raise') actions.push({ a: e.type, to: chips(committed[e.position]) });
    else throw new Error(`Unexpected ${e.type} in a Daily line`);
  }
  return { actions, finalStart };
}

const lines = [
  ...DAILY_PUZZLE_BANK.filter((p) => p.line).map((p) => ({ id: p.id, spot: buildDailySpot(p), line: p.line })),
  ...Object.entries(FIFTY_LINES).filter(([, d]) => d.ranges && !DAILY_PUZZLE_BANK.some((p) => p.id === d.ranges))
    .map(([drill, d]) => ({ id: d.ranges, spot: fiftyBase(drill), line: d.line })),
];
const groups = new Map();
for (const { id, spot, line } of lines) {
  if (spot.street !== 'turn' && spot.street !== 'river') continue;
  const hand = lineHand(spot, line);
  const flopDeal = hand.log.find((e) => e.type === 'deal' && e.street === 'flop');
  const hero = hand.seats.find((s) => s.isHero);
  const preflopIn = hand.log.filter((e) => e.street === 'preflop' && e.position === hero.position)
    .reduce((sum, e) => sum + e.amount, hero.position === 'BB' ? 1 : hero.position === 'SB' ? 0.5 : 0);
  const heroOOP = POSTFLOP_ORDER.indexOf(spot.heroPosition) < POSTFLOP_ORDER.indexOf(spot.opponentPosition);
  const oop = heroOOP ? spot.heroPosition : spot.opponentPosition;
  const ip = heroOOP ? spot.opponentPosition : spot.heroPosition;
  const ranges = [oop, ip].map((position) => rangeString('balanced', position, {}, spot.players));
  const { actions, finalStart } = solverLine(hand);
  const flop = spot.board.slice(0, 3).join('');
  const key = JSON.stringify([flop, oop, ip, flopDeal.pot, spot.stackDepth - preflopIn]);
  if (!groups.has(key)) {
    groups.set(key, { request: {
      flop, ranges, pot: chips(flopDeal.pot), stack: chips(spot.stackDepth - preflopIn),
      sizes: [TREE.flop, TREE.turn, TREE.river], lines: [], max_iter: 1000, target_pct: TARGET_PCT,
    }, puzzles: [] });
  }
  const group = groups.get(key);
  group.request.lines.push({ board: spot.board.join(''), actions, marks: [finalStart, actions.length] });
  group.puzzles.push({ id, heroPlayer: heroOOP ? 0 : 1 });
}

const COMBOS = DECK.flatMap((a, i) => DECK.slice(i + 1).map((b) => [a, b]));
const table = [];
const encode = (hands) => {
  const weight = (a, b) => hands[a + b] ?? hands[b + a] ?? 0;
  const top = Math.max(...COMBOS.map(([a, b]) => weight(a, b)));
  const code = COMBOS.map(([a, b]) => Math.round((weight(a, b) / top) * 1295).toString(36).padStart(2, '0')).join('');
  if (!table.includes(code)) table.push(code);
  return table.indexOf(code);
};
const ranges = {};
const solves = [];
const kept = (index) => encode(Object.fromEntries(Object.entries(decodeComboRange(DAILY_RANGE_TABLE[index]))));
for (const [key, { request, puzzles }] of groups) {
  if (only.length && !puzzles.some((p) => only.includes(p.id))) {
    for (const { id } of puzzles) {
      const old = DAILY_RANGES[id];
      if (old) ranges[id] = { hero: kept(old.hero), villainStart: kept(old.villainStart), villain: kept(old.villain) };
    }
    continue;
  }
  console.error(`${key}: ${puzzles.map((p) => p.id).join(', ')}`);
  const result = JSON.parse(execFileSync(engine, { input: JSON.stringify(request), maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'inherit'] }).toString());
  console.error(`  ${result.exploitabilityPct}% of pot after ${result.iterations} iterations, ${result.seconds}s`);
  solves.push({ flop: request.flop, exploitabilityPct: result.exploitabilityPct, iterations: result.iterations });
  puzzles.forEach(({ id, heroPlayer }, i) => {
    const [start, end] = result.lines[i];
    ranges[id] = {
      hero: encode(end.ranges[heroPlayer]),
      villainStart: encode(start.ranges[1 - heroPlayer]),
      villain: encode(end.ranges[1 - heroPlayer]),
    };
  });
}

const sorted = Object.fromEntries(lines.filter((l) => ranges[l.id]).map((l) => [l.id, ranges[l.id]]));
writeFileSync(out, `// Generated by tools/daily-ranges/build.mjs. Do not edit by hand.
// Ranges at each Daily turn and river puzzle, solved from the flop along the puzzle's line with
// b-inary/postflop-solver (DCFR, flop tree ${JSON.stringify(TREE)}, target ${TARGET_PCT}% of the pot).
// Each range is 1326 combos in DECK order, two base-36 digits each (0 to 1295), scaled to a top of 1.
// Last solves: ${solves.map((s) => `${s.flop} ${s.exploitabilityPct}%`).join(', ')}.
export const DAILY_RANGES = ${JSON.stringify(sorted, null, 1)};
export const DAILY_RANGE_TABLE = ${JSON.stringify(table, null, 1)};
`);
console.error(`wrote ${out}: ${Object.keys(sorted).length} puzzles, ${table.length} ranges`);
