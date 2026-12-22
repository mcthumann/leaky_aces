// What the review shows for the river hand on the promo page (A♠8♣ facing 7.15 BB): exact sizes, the
// solver's own frequencies and what each EV is measured against.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { linkedFullHand } from '../src/fifty-postflop.js';
import { solveWith, wasmRunner } from '../src/real-solver.js';
import { actionTone, calculateStrategy, raiseVerdict } from '../src/strategy.js';
import { analysisVerdict, gradeReason, reviewRows } from '../src/verdict.js';
import { actionMixTable } from '../src/ui.js';

const spot = linkedFullHand('as8c').linkedSpot;
const wasm = readFileSync(new URL('../solver/rangelab_solver.wasm', import.meta.url));
const run = wasmRunner((await WebAssembly.instantiate(wasm, {})).instance);
const record = solveWith(run, spot, { curve: true });
const provider = () => record;
const text = (html) => html.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

function raised(size) {
  const v = raiseVerdict(spot, size, provider);
  const result = { ...v.evaluated, ...v.evaluated.actionLevel, sizedActions: v.evaluated.actions, sizingGuide: v.guide };
  return { spot, result, action: v.action, best: v.best, tone: v.tone, loss: v.loss, sizeGraded: true };
}

test('a 35.75 BB raise shows that wager, its own value and its own frequency', () => {
  const f = raised(35.75);
  const mine = reviewRows(f).rows.filter((r) => r.mine);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].label, 'Raise to 35.75 BB');
  assert.equal(mine[0].ev, 0.84);
  assert.ok(mine[0].frequency > 10 && mine[0].frequency < 25);
  const html = text(analysisVerdict(f));
  assert.match(html, /You raised to 35\.75 BB/);
  assert.match(html, /EV vs fold \(BB\)/);
  assert.doesNotMatch(html, /Raise · 100%/, 'a combined frequency is never shown as one wager');
  assert.match(html, /across sizes/);
});

test('a size outside the solve keeps its row, as an estimate with no frequency', () => {
  const f = raised(30);
  const mine = reviewRows(f).rows.find((r) => r.mine);
  assert.equal(mine.frequency, null);
  assert.equal(mine.evModel, true);
  assert.match(text(analysisVerdict(f)), /Raise to 30 BB You — ≈\+0\.\d\d/);
  assert.match(text(analysisVerdict(f)), /Right play, too small/);
});

test('the profitable call is graded by its cost, and the words never say "Bet" facing a bet', () => {
  const result = calculateStrategy(spot, provider);
  const action = result.actions.find((a) => a.id === 'call');
  const f = { ...actionTone(action, result.actions), spot, result, action };
  assert.equal(f.tone, 'miss');
  const html = text(analysisVerdict(f));
  assert.match(html, /Poor choice −0\.56 BB/);
  assert.match(html, /Calling makes money \(\+0\.47 BB\)\. Going all-in earns 0\.56 BB more/);
  assert.doesNotMatch(html, /\bBet because\b/);
  assert.match(gradeReason(f), /solver still mixes it in 12\.4%/);
});

test('the column names what the EV is measured against, and unsolved rows show no price', () => {
  const actions = [{ id: 'check', label: 'Check', frequency: 60, ev: 0 }, { id: 'all-in', label: 'All-in', frequency: 40, ev: 3, offTree: true }];
  assert.match(actionMixTable({ actions, evBaseline: 'check' }), /EV vs check \(BB\)/);
  const plain = text(actionMixTable({ actions }));
  assert.match(plain, /EV \(BB\)/);
  assert.match(plain, /Outside solve/);
  assert.doesNotMatch(plain, /3\.00/);
});
